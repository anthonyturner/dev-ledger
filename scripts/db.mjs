#!/usr/bin/env node
// Dev Ledger database tools. Reads DATABASE_URL from the environment or .env.local.
//   node --env-file=.env.local scripts/db.mjs check            schema version, foreign keys, row counts
//   node --env-file=.env.local scripts/db.mjs backup [dir] [--keep N]   writes dev-ledger-<timestamp>.json (default ./backups),
//                                                               then keeps only the newest N backups in that folder
//   node --env-file=.env.local scripts/db.mjs restore <file>    restores into an EMPTY database at the same schema
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tsImport } from "tsx/esm/api";

const args = process.argv.slice(2);
const keepAt = args.indexOf("--keep");
const keep = keepAt >= 0 ? Number(args.splice(keepAt, 2)[1]) : undefined;
if (keep !== undefined && !(Number.isInteger(keep) && keep >= 1)) throw new Error("--keep must be a whole number of at least 1");
const [command, arg] = args;
const url = process.env.DATABASE_URL || "file:" + resolve("data", "dev-ledger.db");
const { LibsqlDatabase } = await tsImport("../lib/data/libsql.ts", import.meta.url);
const { migrate } = await tsImport("../lib/data/migrations.ts", import.meta.url);
const { exportSnapshot, restoreSnapshot, TABLES } = await tsImport("../lib/backup/snapshot.ts", import.meta.url);
const db = new LibsqlDatabase({ url });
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
    if (keep) {
      const old = readdirSync(dir).filter((name) => /^dev-ledger-.*\.json$/.test(name)).sort().reverse().slice(keep);
      for (const name of old) rmSync(join(dir, name));
      if (old.length) console.log(`Removed ${old.length} older backup(s); kept the newest ${keep}.`);
    }
  } else if (command === "restore") {
    if (!arg) throw new Error("Usage: db.mjs restore <backup.json>");
    await migrate(db);
    await restoreSnapshot(db, JSON.parse(readFileSync(arg, "utf8")));
    console.log(`Restored ${arg} into ${where}`);
  } else {
    console.log("Usage: node --env-file=.env.local scripts/db.mjs check | backup [dir] [--keep N] | restore <file>");
    process.exitCode = 1;
  }
} finally {
  db.close();
}
