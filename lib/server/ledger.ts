import "server-only";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { LibsqlDatabase } from "../data/libsql";
import { migrate } from "../data/migrations";
import { LedgerService } from "../ledger/ledger-service";

let ready: Promise<LedgerService> | undefined;

/** Database location: DATABASE_URL (libsql://… for Turso, or file:…); defaults to a local file. */
export function databaseConfig() {
  const url = process.env.DATABASE_URL || "file:" + resolve("data", "dev-ledger.db");
  if (url.startsWith("file:")) mkdirSync(dirname(url.slice(5)), { recursive: true });
  return { url, authToken: process.env.DATABASE_AUTH_TOKEN || undefined };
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
