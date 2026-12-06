import type { Tx } from "../data/database";
import type { AuditEntry, Client, Invoice, Profile, Rent, Settlement, State, Work } from "../domain/model";

/** Sum of payments and credits on an invoice that have not been reversed. The one source of truth for "settled". */
export const SETTLED_SQL = `COALESCE((SELECT SUM(s.amount) FROM settlements s WHERE s.invoice_id = invoices.id
  AND NOT EXISTS (SELECT 1 FROM reversals r WHERE r.settlement_id = s.id)), 0)`;

export const INVOICE_SELECT = `SELECT *, ${SETTLED_SQL} AS settled FROM invoices`;

export function findInvoice(tx: Tx, id: number) {
  return tx.get<Invoice>(`${INVOICE_SELECT} WHERE id = ?`, [id]);
}

export async function loadState(tx: Tx): Promise<State> {
  return {
    clients: await tx.all<Client>("SELECT * FROM clients ORDER BY name, id"),
    work: await tx.all<Work>("SELECT * FROM work ORDER BY date DESC, id DESC"),
    invoices: await tx.all<Invoice>(`${INVOICE_SELECT} ORDER BY id DESC`),
    settlements: await tx.all<Settlement>(
      "SELECT s.*, r.date AS reversed_date, r.reason AS reversed_reason FROM settlements s LEFT JOIN reversals r ON r.settlement_id = s.id ORDER BY s.date, s.id",
    ),
    rent: await tx.all<Rent>("SELECT * FROM rent ORDER BY date, id"),
    profile: (await tx.get<Profile>("SELECT name, email FROM profile WHERE id = 1")) ?? { name: "", email: "" },
    audit: await tx.all<AuditEntry>("SELECT * FROM audit_log ORDER BY id DESC LIMIT 100"),
  };
}
