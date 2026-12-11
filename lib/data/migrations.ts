import type { Database } from "./database";

export type Migration = { id: number; name: string; sql: string };

/**
 * Everything one SQL dialect needs to bring a database up to date. Each storage adapter
 * ships its own schema; the migration ids are shared, so a backup taken from one
 * dialect restores into the other at the same version.
 */
export type Schema = {
  /** Runs once per connection before migrating: creates schema_migrations. */
  bootstrap: string;
  /** Append-only. Never edit a migration that has shipped; add a new one with the same id in every dialect. */
  migrations: Migration[];
  /** Splits one migration into statements that can each be run with Tx.run. */
  split(sql: string): string[];
};

/** SQLite migrations. Append-only. Never edit a migration that has shipped; add a new one. */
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
  {
    id: 3,
    name: "corrections: void, reversals, audit log, numbers at issue",
    sql: `
      ALTER TABLE invoices ADD COLUMN number TEXT;
      ALTER TABLE invoices ADD COLUMN voided TEXT;
      ALTER TABLE invoices ADD COLUMN void_reason TEXT;
      ALTER TABLE invoices ADD COLUMN void_lines TEXT;
      UPDATE invoices SET number = 'DL-' || substr(issued, 1, 4) || '-' || printf('%03d', id) WHERE issued IS NOT NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS invoices_number ON invoices(number) WHERE number IS NOT NULL;
      CREATE TABLE IF NOT EXISTS reversals (
        id INTEGER PRIMARY KEY, settlement_id INTEGER NOT NULL UNIQUE REFERENCES settlements(id),
        date TEXT NOT NULL, reason TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY, at TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL);
      -- Only payments and credits that have not been reversed count toward the balance.
      DROP TRIGGER IF EXISTS settlements_no_overpay;
      CREATE TRIGGER settlements_no_overpay BEFORE INSERT ON settlements
      WHEN NEW.amount > (SELECT total FROM invoices WHERE id = NEW.invoice_id)
        - COALESCE((SELECT SUM(s.amount) FROM settlements s WHERE s.invoice_id = NEW.invoice_id
            AND NOT EXISTS (SELECT 1 FROM reversals r WHERE r.settlement_id = s.id)), 0)
      BEGIN SELECT RAISE(ABORT, 'The amount exceeds the invoice balance.'); END;
      CREATE TRIGGER IF NOT EXISTS settlements_not_on_void BEFORE INSERT ON settlements
      WHEN (SELECT voided FROM invoices WHERE id = NEW.invoice_id) IS NOT NULL
      BEGIN SELECT RAISE(ABORT, 'This invoice is void.'); END;
      -- Recorded money is never edited or deleted; corrections are reversals.
      CREATE TRIGGER IF NOT EXISTS settlements_immutable_update BEFORE UPDATE ON settlements
      BEGIN SELECT RAISE(ABORT, 'Payments and credits cannot be edited. Reverse them instead.'); END;
      CREATE TRIGGER IF NOT EXISTS settlements_immutable_delete BEFORE DELETE ON settlements
      BEGIN SELECT RAISE(ABORT, 'Payments and credits cannot be edited. Reverse them instead.'); END;
      CREATE TRIGGER IF NOT EXISTS reversals_immutable_update BEFORE UPDATE ON reversals
      BEGIN SELECT RAISE(ABORT, 'Reversals are permanent.'); END;
      CREATE TRIGGER IF NOT EXISTS reversals_immutable_delete BEFORE DELETE ON reversals
      BEGIN SELECT RAISE(ABORT, 'Reversals are permanent.'); END;
      CREATE TRIGGER IF NOT EXISTS audit_log_append_only_update BEFORE UPDATE ON audit_log
      BEGIN SELECT RAISE(ABORT, 'The history is append-only.'); END;
      CREATE TRIGGER IF NOT EXISTS audit_log_append_only_delete BEFORE DELETE ON audit_log
      BEGIN SELECT RAISE(ABORT, 'The history is append-only.'); END;
      -- Issued invoices keep their totals, dates and number; only voiding may change them afterwards.
      CREATE TRIGGER IF NOT EXISTS invoices_issued_locked BEFORE UPDATE ON invoices
      WHEN OLD.issued IS NOT NULL AND (NEW.total IS NOT OLD.total OR NEW.number IS NOT OLD.number OR NEW.issued IS NOT OLD.issued
        OR NEW.start IS NOT OLD.start OR NEW.end IS NOT OLD.end OR NEW.client_id IS NOT OLD.client_id OR OLD.voided IS NOT NULL)
      BEGIN SELECT RAISE(ABORT, 'Issued invoices cannot be changed. Void it instead.'); END;
      CREATE TRIGGER IF NOT EXISTS invoices_issued_no_delete BEFORE DELETE ON invoices
      WHEN OLD.issued IS NOT NULL
      BEGIN SELECT RAISE(ABORT, 'Issued invoices cannot be deleted. Void it instead.'); END;
    `,
  },
  {
    id: 4,
    name: "rent schedule: opening balance, charges, reversals",
    sql: `
      ALTER TABLE rent ADD COLUMN kind TEXT NOT NULL DEFAULT 'payment' CHECK (kind IN ('opening', 'charge', 'payment'));
      ALTER TABLE rent ADD COLUMN reversed TEXT;
      ALTER TABLE rent ADD COLUMN reverse_reason TEXT;
      CREATE UNIQUE INDEX IF NOT EXISTS rent_one_opening ON rent(client_id) WHERE kind = 'opening' AND reversed IS NULL;
      -- Rent entries change only by marking a planned payment paid, or by a one-time reversal.
      CREATE TRIGGER IF NOT EXISTS rent_update_rules BEFORE UPDATE ON rent
      WHEN NOT (
        (OLD.paid = 0 AND NEW.paid = 1 AND OLD.kind = 'payment' AND OLD.reversed IS NULL AND NEW.reversed IS NULL
          AND NEW.kind = OLD.kind AND NEW.amount = OLD.amount AND NEW.client_id = OLD.client_id AND NEW.note = OLD.note)
        OR (OLD.reversed IS NULL AND NEW.reversed IS NOT NULL AND NEW.paid = OLD.paid AND NEW.date = OLD.date
          AND NEW.amount = OLD.amount AND NEW.kind = OLD.kind AND NEW.client_id = OLD.client_id AND NEW.note = OLD.note)
      )
      BEGIN SELECT RAISE(ABORT, 'Rent entries cannot be edited. Reverse them instead.'); END;
      CREATE TRIGGER IF NOT EXISTS rent_no_delete BEFORE DELETE ON rent
      BEGIN SELECT RAISE(ABORT, 'Rent entries cannot be edited. Reverse them instead.'); END;
    `,
  },
  {
    id: 5,
    name: "job types for work entries",
    sql: `
      CREATE TABLE IF NOT EXISTS job_types (id INTEGER PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (length(name) BETWEEN 1 AND 80));
      -- The name is copied onto each work entry, so removing a custom type never changes past work or invoices.
      ALTER TABLE work ADD COLUMN job_type TEXT NOT NULL DEFAULT '';
    `,
  },
];

export const sqliteSchema: Schema = {
  bootstrap: "PRAGMA foreign_keys = ON; CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);",
  migrations,
  split: splitStatements,
};

/** Applies every pending migration of the schema, each in its own write transaction. Returns the ids applied. */
export async function migrate(db: Database, schema: Schema = sqliteSchema): Promise<number[]> {
  await db.exec(schema.bootstrap);
  const applied: number[] = [];
  for (const migration of [...schema.migrations].sort((a, b) => a.id - b.id)) {
    const done = await db.write(async (tx) => {
      if (await tx.get("SELECT id FROM schema_migrations WHERE id = ?", [migration.id])) return false;
      for (const statement of schema.split(migration.sql)) await tx.run(statement);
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
