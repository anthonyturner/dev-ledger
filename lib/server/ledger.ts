import "server-only";
import { resolve } from "node:path";
import { openDatabase } from "../data/open";
import { migrate } from "../data/migrations";
import { LedgerService } from "../ledger/ledger-service";

let ready: Promise<LedgerService> | undefined;

/**
 * Where the records live: DATABASE_URL, either a SQLite file (file:…) or a Postgres/Supabase
 * connection string (postgres://…). Defaults to data/dev-ledger.db in the app folder.
 */
export function databaseUrl() {
  return process.env.DATABASE_URL || "file:" + resolve("data", "dev-ledger.db");
}

export function getLedger(): Promise<LedgerService> {
  ready ??= (async () => {
    const { db, schema } = openDatabase(databaseUrl(), { caCertPath: process.env.DATABASE_CA_CERT || undefined });
    try {
      await migrate(db, schema);
    } catch (error) {
      db.close();
      throw error;
    }
    return new LedgerService(db);
  })();
  ready.catch(() => { ready = undefined; });
  return ready;
}
