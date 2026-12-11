import { mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Database } from "./database";
import { LibsqlDatabase } from "./libsql";
import { sqliteSchema, type Schema } from "./migrations";
import { PostgresDatabase } from "./postgres";
import { postgresSchema } from "./postgres-migrations";

export type OpenedDatabase = { db: Database; schema: Schema; kind: "sqlite" | "postgres" };

export function isPostgresUrl(url: string) {
  return /^postgres(ql)?:\/\//i.test(url);
}

/**
 * Picks the storage adapter from the connection string:
 * `postgres://…` or `postgresql://…` (Supabase) → Postgres; `file:…` or `libsql://…` → SQLite.
 */
export function openDatabase(url: string, options: { caCertPath?: string } = {}): OpenedDatabase {
  if (isPostgresUrl(url)) {
    const caCert = options.caCertPath ? readFileSync(options.caCertPath, "utf8") : undefined;
    return { db: new PostgresDatabase({ url, caCert }), schema: postgresSchema, kind: "postgres" };
  }
  if (url.startsWith("file:")) mkdirSync(dirname(url.slice(5)), { recursive: true });
  return { db: new LibsqlDatabase({ url }), schema: sqliteSchema, kind: "sqlite" };
}

/** Hides the password in a connection string, for logs and messages. */
export function describeUrl(url: string) {
  if (url.startsWith("file:")) return url;
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.username ? parsed.username + "@" : ""}${parsed.host}${parsed.pathname}`;
  } catch {
    return "(invalid connection string)";
  }
}
