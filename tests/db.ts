import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import type { Database } from "../lib/data/database";
import { LibsqlDatabase } from "../lib/data/libsql";
import { migrate } from "../lib/data/migrations";
import { PostgresDatabase } from "../lib/data/postgres";
import { postgresSchema } from "../lib/data/postgres-migrations";

/**
 * A freshly migrated, throwaway database. SQLite by default; set TEST_POSTGRES_URL to a server
 * you can create databases on (e.g. postgres://postgres:postgres@127.0.0.1:5432/postgres)
 * to run the same tests against Postgres.
 */
export async function makeDatabase(): Promise<{ db: Database; dispose: () => Promise<void> }> {
  const admin = process.env.TEST_POSTGRES_URL;
  if (!admin) {
    const dir = mkdtempSync(join(tmpdir(), "dev-ledger-"));
    const db = new LibsqlDatabase({ url: "file:" + join(dir, "test.db") });
    await migrate(db);
    return { db, dispose: async () => { db.close(); rmSync(dir, { recursive: true, force: true }); } };
  }
  const name = "dev_ledger_test_" + process.pid + "_" + Math.random().toString(36).slice(2, 10);
  const server = new pg.Client({ connectionString: admin });
  await server.connect();
  await server.query(`CREATE DATABASE ${name}`);
  const url = new URL(admin);
  url.pathname = "/" + name;
  const db = new PostgresDatabase({ url: url.toString(), max: 2 });
  await migrate(db, postgresSchema);
  return {
    db,
    dispose: async () => {
      db.close();
      await server.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await server.end();
    },
  };
}
