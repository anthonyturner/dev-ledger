import type { JobType } from "./job-types";
import type { RentLine } from "./rent";

export type Client = { id: number; name: string; email: string; rate: number };
export type Work = { id: number; client_id: number; date: string; job_type: string; description: string; minutes: number; rate: number; amount: number; invoice_id: number | null };
export type Invoice = { id: number; client_id: number; client_name: string; client_email: string; seller_name: string; seller_email: string; start: string; end: string; due: string; issued: string | null; total: number; settled: number;
  number: string | null; voided: string | null; void_reason: string | null; void_lines?: string | null };
export type Settlement = { id: number; invoice_id: number; date: string; kind: string; amount: number; note: string; reversed_date: string | null; reversed_reason: string | null };
export type AuditEntry = { id: number; at: string; action: string; detail: string };
export type Rent = { id: number; client_id: number; date: string; amount: number; note: string; paid: number; kind: "opening" | "charge" | "payment"; reversed: string | null; reverse_reason: string | null };
export type Profile = { name: string; email: string };
export type State = { clients: Client[]; work: Work[]; invoices: Invoice[]; settlements: Settlement[]; rent: Rent[]; rentSchedule: RentLine[]; jobTypes: JobType[]; profile: Profile; audit: AuditEntry[] };

/** Numbers are assigned when an invoice is issued, so discarded drafts leave no gaps. */
export const invoiceLabel = (invoice: Pick<Invoice, "id" | "number">) => invoice.number ?? "Draft " + invoice.id;
export const formatNumber = (year: string, sequence: number) => "DL-" + year + "-" + String(sequence).padStart(3, "0");
export const money = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
export const kinds: Record<string, string> = { payment: "Payment received", rent: "Rent credit", vehicle: "Vehicle credit", other: "Other credit" };

export const status = (invoice: Invoice, today: string) => {
  if (invoice.voided) return "Void";
  if (!invoice.issued) return "Draft";
  if (invoice.total === invoice.settled) return "Paid";
  if (invoice.due < today) return "Overdue";
  return invoice.settled ? "Partially paid" : "Unpaid";
};

/** Balance still owed on an invoice; void invoices owe nothing. */
export const balanceOf = (invoice: Invoice) => (invoice.voided ? 0 : invoice.total - invoice.settled);
