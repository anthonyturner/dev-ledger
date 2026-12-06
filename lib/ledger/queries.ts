import type { Tx } from "../data/database";
import type { JobType } from "../domain/job-types";
import type { AuditEntry, Client, Invoice, Profile, Rent, Settlement, State, Work } from "../domain/model";
import { buildSchedule, type RentSource } from "../domain/rent";

/** Sum of payments and credits on an invoice that have not been reversed. The one source of truth for "settled". */
export const SETTLED_SQL = `COALESCE((SELECT SUM(s.amount) FROM settlements s WHERE s.invoice_id = invoices.id
  AND NOT EXISTS (SELECT 1 FROM reversals r WHERE r.settlement_id = s.id)), 0)`;

export const INVOICE_SELECT = `SELECT *, ${SETTLED_SQL} AS settled FROM invoices`;

export function findInvoice(tx: Tx, id: number) {
  return tx.get<Invoice>(`${INVOICE_SELECT} WHERE id = ?`, [id]);
}

type RentCredit = { id: number; client_id: number; date: string; amount: number; note: string; invoice_id: number; number: string | null; reversed: string | null; reversed_reason: string | null };

/** Rent rows plus rent credits recorded on invoices, as one schedule. Credits are read from settlements, never copied. */
export async function loadRentSchedule(tx: Tx, rent: Rent[]) {
  const credits = await tx.all<RentCredit>(`SELECT s.id, i.client_id, s.date, s.amount, s.note, i.id AS invoice_id, i.number,
      r.date AS reversed, r.reason AS reversed_reason
    FROM settlements s JOIN invoices i ON i.id = s.invoice_id LEFT JOIN reversals r ON r.settlement_id = s.id
    WHERE s.kind = 'rent'`);
  const sources: RentSource[] = [
    ...rent.map((row): RentSource => ({
      key: "r" + String(row.id).padStart(9, "0"), client_id: row.client_id, date: row.date, kind: row.kind, amount: row.amount, note: row.note,
      state: row.reversed ? "reversed" : row.kind === "payment" && !row.paid ? "planned" : "paid",
      rent_id: row.id, settlement_id: null, invoice_id: null, invoice_number: null, reversed_reason: row.reverse_reason,
    })),
    ...credits.map((row): RentSource => ({
      key: "s" + String(row.id).padStart(9, "0"), client_id: row.client_id, date: row.date, kind: "credit", amount: row.amount, note: row.note,
      state: row.reversed ? "reversed" : "paid", rent_id: null, settlement_id: row.id, invoice_id: row.invoice_id, invoice_number: row.number,
      reversed_reason: row.reversed_reason,
    })),
  ];
  const clients = [...new Set(sources.map((source) => source.client_id))];
  return clients.flatMap((client) => buildSchedule(sources.filter((source) => source.client_id === client)));
}

export async function loadState(tx: Tx): Promise<State> {
  const rent = await tx.all<Rent>("SELECT * FROM rent ORDER BY date, id");
  return {
    clients: await tx.all<Client>("SELECT * FROM clients ORDER BY name, id"),
    work: await tx.all<Work>("SELECT * FROM work ORDER BY date DESC, id DESC"),
    invoices: await tx.all<Invoice>(`${INVOICE_SELECT} ORDER BY id DESC`),
    settlements: await tx.all<Settlement>(
      "SELECT s.*, r.date AS reversed_date, r.reason AS reversed_reason FROM settlements s LEFT JOIN reversals r ON r.settlement_id = s.id ORDER BY s.date, s.id",
    ),
    rent,
    rentSchedule: await loadRentSchedule(tx, rent),
    jobTypes: await tx.all<JobType>("SELECT id, name FROM job_types ORDER BY name COLLATE NOCASE, id"),
    profile: (await tx.get<Profile>("SELECT name, email FROM profile WHERE id = 1")) ?? { name: "", email: "" },
    audit: await tx.all<AuditEntry>("SELECT * FROM audit_log ORDER BY id DESC LIMIT 100"),
  };
}
