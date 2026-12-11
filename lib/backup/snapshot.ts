import type { Database, SqlValue, Tx } from "../data/database";

/** Tables in restore order (parents before children). */
export const TABLES = ["profile", "clients", "invoices", "work", "settlements", "reversals", "rent", "job_types", "audit_log"] as const;
export type TableName = (typeof TABLES)[number];
export type Snapshot = { format: "dev-ledger-backup"; version: 1; schema: number; createdAt: string; tables: Record<TableName, Record<string, SqlValue>[]> };

export async function exportSnapshot(db: Database, now = new Date()): Promise<Snapshot> {
  return db.read(async (tx) => {
    const schema = (await tx.get<{ id: number }>("SELECT MAX(id) AS id FROM schema_migrations"))?.id ?? 0;
    const tables = {} as Snapshot["tables"];
    for (const table of TABLES) tables[table] = await tx.all<Record<string, SqlValue>>(`SELECT * FROM ${table} ORDER BY id`);
    return { format: "dev-ledger-backup", version: 1, schema, createdAt: now.toISOString(), tables };
  });
}

async function insertRow(tx: Tx, table: TableName, row: Record<string, SqlValue>) {
  const columns = Object.keys(row);
  for (const column of columns) if (!/^[a-z_]+$/.test(column)) throw new Error(`Unexpected column in backup: ${column}`);
  await tx.run(`INSERT INTO ${table} (${columns.map((column) => `"${column}"`).join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`, columns.map((column) => row[column]));
}

/**
 * Restores a snapshot into a freshly migrated, empty database in one transaction.
 * Voids are applied after their invoice's settlements and reversals, so the guard triggers stay on throughout.
 */
export async function restoreSnapshot(db: Database, snapshot: Snapshot): Promise<void> {
  if (snapshot.format !== "dev-ledger-backup" || snapshot.version !== 1) throw new Error("Not a Dev Ledger backup.");
  await db.write(async (tx) => {
    const schema = (await tx.get<{ id: number }>("SELECT MAX(id) AS id FROM schema_migrations"))?.id ?? 0;
    if (schema !== snapshot.schema) throw new Error(`Backup schema ${snapshot.schema} does not match database schema ${schema}. Restore into a database at the same version.`);
    for (const table of TABLES.filter((name) => name !== "profile")) {
      const count = (await tx.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))?.n ?? 0;
      if (count) throw new Error(`Refusing to restore: table ${table} is not empty.`);
    }
    for (const row of snapshot.tables.profile) await tx.run("UPDATE profile SET name = ?, email = ? WHERE id = 1", [row.name, row.email]);
    const voids = snapshot.tables.invoices.filter((row) => row.voided !== null);
    for (const table of TABLES.filter((name) => name !== "profile")) {
      for (const row of snapshot.tables[table]) {
        await insertRow(tx, table, table === "invoices" ? { ...row, voided: null, void_reason: null, void_lines: null } : row);
      }
    }
    await db.syncIdSequences?.(tx, TABLES);
    for (const row of voids) {
      await tx.run("UPDATE invoices SET voided = ?, void_reason = ?, void_lines = ? WHERE id = ?", [row.voided, row.void_reason, row.void_lines, row.id]);
    }
  });
}
