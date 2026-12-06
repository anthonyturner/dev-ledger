import "server-only";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { LibsqlDatabase } from "../data/libsql";
import { migrate } from "../data/migrations";
import { LedgerService } from "../ledger/ledger-service";

let ready: Promise<LedgerService> | undefined;

/** SQLite file location: DATABASE_URL (file:…); defaults to data/dev-ledger.db in the app folder. */
export function databaseConfig() {
  const url = process.env.DATABASE_URL || "file:" + resolve("data", "dev-ledger.db");
  if (url.startsWith("file:")) mkdirSync(dirname(url.slice(5)), { recursive: true });
  return { url };
}

export function getLedger(): Promise<LedgerService> {
  ready ??= (async () => {
    const db = new LibsqlDatabase(databaseConfig());
    await migrate(db);
    return new LedgerService(db);
  })();
  ready.catch(() => { ready = undefined; });
  return ready;
}
