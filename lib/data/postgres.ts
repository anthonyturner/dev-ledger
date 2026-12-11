import pg from "pg";
import type { Database, RunResult, SqlValue, Tx } from "./database";

export type PostgresConfig = {
  /** postgres://user:password@host:5432/postgres — for Supabase, the Session pooler string. */
  url: string;
  /** Pool size. A single desktop app needs very few connections. */
  max?: number;
  /** PEM text of the server's CA (Supabase: Database Settings → SSL Configuration). Enables full verification. */
  caCert?: string;
};

/**
 * TLS for the connection. Local servers (tests, development) use none. Remote servers always use TLS:
 * verified against caCert when given (like sslmode=verify-full), otherwise encrypted but unverified
 * (like sslmode=require). A connection string that names its own sslmode is left to node-postgres.
 */
export function sslOptions(url: string, caCert?: string): pg.ConnectionConfig["ssl"] {
  const parsed = new URL(url);
  if (parsed.searchParams.has("sslmode")) return undefined;
  if (["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname)) return false;
  return caCert ? { ca: caCert, rejectUnauthorized: true } : { rejectUnauthorized: false };
}

/** All ledger writes, from any device, take this lock so they run one at a time, like SQLite. */
const WRITE_LOCK = 0x64_6c_65_64; // "dled"

/**
 * The ledger's SQL uses SQLite-style `?` placeholders. Postgres wants `$1, $2, …`.
 * Question marks inside quoted strings or identifiers are left alone.
 */
export function toPostgresParams(sql: string): string {
  let out = "";
  let n = 0;
  let quote: string | null = null;
  for (const char of sql) {
    if (quote) {
      if (char === quote) quote = null;
      out += char;
    } else if (char === "'" || char === '"') {
      quote = char;
      out += char;
    } else if (char === "?") {
      out += "$" + ++n;
    } else {
      out += char;
    }
  }
  return out;
}

// COUNT and SUM return bigint/numeric, which node-postgres hands back as strings. Ledger amounts are
// whole cents well inside Number.MAX_SAFE_INTEGER, so read them as numbers like SQLite does.
const types = {
  getTypeParser(oid: number, format?: "text" | "binary") {
    if (oid === pg.types.builtins.INT8 || oid === pg.types.builtins.NUMERIC) return (value: string) => Number(value);
    return pg.types.getTypeParser(oid, format);
  },
} as pg.CustomTypesConfig;

class PostgresTx implements Tx {
  constructor(private readonly client: pg.PoolClient) {}

  private query(sql: string, args: SqlValue[]) {
    // Without values node-postgres uses the simple protocol, which allows multi-statement scripts (migrations).
    return args.length ? this.client.query(toPostgresParams(sql), args) : this.client.query(sql);
  }
  async get<T>(sql: string, args: SqlValue[] = []) {
    return (await this.query(sql, args)).rows[0] as T | undefined;
  }
  async all<T>(sql: string, args: SqlValue[] = []) {
    return (await this.query(sql, args)).rows as T[];
  }
  async run(sql: string, args: SqlValue[] = []): Promise<RunResult> {
    const result = await this.query(sql, args);
    const first = Array.isArray(result) ? undefined : (result.rows[0] as { id?: unknown } | undefined);
    return { changes: Array.isArray(result) ? 0 : (result.rowCount ?? 0), lastInsertRowid: Number(first?.id ?? 0) };
  }
}

/**
 * Postgres adapter for the `Database` port, used for Supabase. Writes are serialized across every
 * connected app with a transaction-scoped advisory lock; reads use a repeatable-read snapshot.
 */
export class PostgresDatabase implements Database {
  private readonly pool: pg.Pool;

  constructor(config: PostgresConfig) {
    this.pool = new pg.Pool({
      connectionString: config.url,
      ssl: sslOptions(config.url, config.caCert),
      max: config.max ?? 4,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      application_name: "dev-ledger",
      types,
    });
    // An idle connection dropped by the server must not crash the app; the pool replaces it.
    this.pool.on("error", (error) => console.error("Postgres connection error:", error.message));
  }

  write<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.transaction("BEGIN ISOLATION LEVEL READ COMMITTED", async (client) => {
      await client.query("SELECT pg_advisory_xact_lock($1)", [WRITE_LOCK]);
      return fn(new PostgresTx(client));
    });
  }

  read<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.transaction("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY", (client) => fn(new PostgresTx(client)));
  }

  async exec(sql: string) {
    await this.pool.query(sql);
  }

  /** Moves each identity sequence past the highest id, after rows were inserted with explicit ids (restore). */
  async syncIdSequences(tx: Tx, tables: readonly string[]) {
    for (const table of tables) {
      const has = await tx.get<{ seq: string | null }>("SELECT pg_get_serial_sequence(?, 'id') AS seq", [table]);
      if (has?.seq) await tx.run(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE((SELECT MAX(id) FROM ${table}), 0) + 1, false)`);
    }
  }

  close() {
    void this.pool.end();
  }

  private async transaction<T>(begin: string, fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query(begin);
      const result = await fn(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
