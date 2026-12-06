#!/usr/bin/env node
// Dev Ledger database tools. Reads DATABASE_URL / DATABASE_AUTH_TOKEN from the environment (or .env.local via --env-file).
//   node --env-file=.env.local scripts/db.mjs check            schema version, foreign keys, row counts
//   node --env-file=.env.local scripts/db.mjs backup [dir]      writes dev-ledger-<timestamp>.json (default ./backups)
//   node --env-file=.env.local scripts/db.mjs restore <file>    restores into an EMPTY database at the same schema
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tsImport } from "tsx/esm/api";

const [command, arg] = process.argv.slice(2);
const url = process.env.DATABASE_URL || "file:" + resolve("data", "dev-ledger.db");
const { LibsqlDatabase } = await tsImport("../lib/data/libsql.ts", import.meta.url);
const { migrate } = await tsImport("../lib/data/migrations.ts", import.meta.url);
const { exportSnapshot, restoreSnapshot, TABLES } = await tsImport("../lib/backup/snapshot.ts", import.meta.url);
const db = new LibsqlDatabase({ url, authToken: process.env.DATABASE_AUTH_TOKEN || undefined });
const where = url.startsWith("file:") ? url : url.replace(/\?.*$/, "");

try {
  if (command === "check") {
    await migrate(db);
    const info = await db.read(async (tx) => ({
      schema: (await tx.get("SELECT MAX(id) AS id FROM schema_migrations")).id,
      foreignKeys: (await tx.get("PRAGMA foreign_keys")).foreign_keys,
      counts: Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, (await tx.get(`SELECT COUNT(*) AS n FROM ${t}`)).n]))),
    }));
    console.log(JSON.stringify({ database: where, ...info }, null, 2));
  } else if (command === "backup") {
    const snapshot = await exportSnapshot(db);
    const dir = resolve(arg || "backups");
    mkdirSync(dir, { recursive: true });
    const file = join(dir, "dev-ledger-" + snapshot.createdAt.replace(/[:.]/g, "-") + ".json");
    writeFileSync(file, JSON.stringify(snapshot, null, 2), { mode: 0o600 });
    console.log(`Backed up ${where} to ${file}`);
  } else if (command === "restore") {
    if (!arg) throw new Error("Usage: db.mjs restore <backup.json>");
    await migrate(db);
    await restoreSnapshot(db, JSON.parse(readFileSync(arg, "utf8")));
    console.log(`Restored ${arg} into ${where}`);
  } else {
    console.log("Usage: node --env-file=.env.local scripts/db.mjs check | backup [dir] | restore <file>");
    process.exitCode = 1;
  }
} finally {
  db.close();
}
