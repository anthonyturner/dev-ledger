import type { Database } from "./database";

export type Migration = { id: number; name: string; sql: string };

/** Append-only. Never edit a migration that has shipped; add a new one. */
export const migrations: Migration[] = [
  {
    id: 1,
    name: "initial schema",
    sql: `
      CREATE TABLE IF NOT EXISTS clients (
        id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, rate INTEGER NOT NULL CHECK (rate >= 0)
      );
      CREATE TABLE IF NOT EXISTS profile (id INTEGER PRIMARY KEY CHECK (id = 1), name TEXT NOT NULL, email TEXT NOT NULL);
      INSERT OR IGNORE INTO profile VALUES (1, '', '');
      CREATE TABLE IF NOT EXISTS invoices (
        id INTEGER PRIMARY KEY AUTOINCREMENT, client_id INTEGER NOT NULL REFERENCES clients(id),
        client_name TEXT NOT NULL, client_email TEXT NOT NULL, seller_name TEXT NOT NULL, seller_email TEXT NOT NULL,
        start TEXT NOT NULL, end TEXT NOT NULL, due TEXT NOT NULL, issued TEXT, total INTEGER NOT NULL CHECK (total > 0)
      );
      CREATE TABLE IF NOT EXISTS work (
        id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id), date TEXT NOT NULL,
        description TEXT NOT NULL, minutes INTEGER NOT NULL, rate INTEGER NOT NULL, amount INTEGER NOT NULL CHECK (amount > 0),
        invoice_id INTEGER REFERENCES invoices(id)
      );
      CREATE TABLE IF NOT EXISTS settlements (
        id INTEGER PRIMARY KEY, invoice_id INTEGER NOT NULL REFERENCES invoices(id), date TEXT NOT NULL,
        kind TEXT NOT NULL, amount INTEGER NOT NULL CHECK (amount > 0), note TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS rent (
        id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id),
        date TEXT NOT NULL, amount INTEGER NOT NULL CHECK (amount > 0), note TEXT NOT NULL, paid INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS work_unbilled ON work(client_id, date) WHERE invoice_id IS NULL;
      CREATE INDEX IF NOT EXISTS settlements_invoice ON settlements(invoice_id);
    `,
  },
  {
    id: 2,
    name: "database-level guards against double counting",
    sql: `
      -- A payment or credit can never take an invoice below zero, even if application checks are bypassed.
      CREATE TRIGGER IF NOT EXISTS settlements_no_overpay BEFORE INSERT ON settlements
      WHEN NEW.amount > (SELECT total FROM invoices WHERE id = NEW.invoice_id)
        - COALESCE((SELECT SUM(amount) FROM settlements WHERE invoice_id = NEW.invoice_id), 0)
      BEGIN SELECT RAISE(ABORT, 'The amount exceeds the invoice balance.'); END;
      -- Billed work can only be released by clearing invoice_id, never moved straight to another invoice.
      CREATE TRIGGER IF NOT EXISTS work_no_rebill BEFORE UPDATE OF invoice_id ON work
      WHEN OLD.invoice_id IS NOT NULL AND NEW.invoice_id IS NOT NULL
      BEGIN SELECT RAISE(ABORT, 'This work is already on an invoice.'); END;
    `,
  },
];

export async function migrate(db: Database, list: Migration[] = migrations): Promise<number[]> {
  await db.exec("PRAGMA foreign_keys = ON; CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);");
  const applied: number[] = [];
  for (const migration of [...list].sort((a, b) => a.id - b.id)) {
    const done = await db.write(async (tx) => {
      if (await tx.get("SELECT id FROM schema_migrations WHERE id = ?", [migration.id])) return false;
      for (const statement of splitStatements(migration.sql)) await tx.run(statement);
      await tx.run("INSERT INTO schema_migrations(id, name, applied_at) VALUES (?, ?, ?)", [migration.id, migration.name, new Date().toISOString()]);
      return true;
    });
    if (done) applied.push(migration.id);
  }
  return applied;
}

/** Splits a script into statements, keeping CREATE TRIGGER … END blocks whole. */
export function splitStatements(sql: string): string[] {
  const withoutComments = sql.replace(/--[^\n]*/g, "");
  const statements: string[] = [];
  let current = "";
  for (const part of withoutComments.split(";")) {
    current += part;
    const open = /\bBEGIN\b/i.test(current) && !/\bEND\s*$/i.test(current.trim());
    if (open && /CREATE\s+TRIGGER/i.test(current)) { current += ";"; continue; }
    if (current.trim()) statements.push(current.trim());
    current = "";
  }
  return statements;
}
