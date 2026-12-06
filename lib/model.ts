export type Client = { id: number; name: string; email: string; rate: number };
export type Work = { id: number; client_id: number; date: string; description: string; minutes: number; rate: number; amount: number; invoice_id: number | null };
export type Invoice = { id: number; client_id: number; client_name: string; client_email: string; seller_name: string; seller_email: string; start: string; end: string; due: string; issued: string | null; total: number; settled: number };
export type Settlement = { id: number; invoice_id: number; date: string; kind: string; amount: number; note: string };
export type Rent = { id: number; client_id: number; date: string; amount: number; note: string; paid: number };
export type Profile = { name: string; email: string };
export type State = { clients: Client[]; work: Work[]; invoices: Invoice[]; settlements: Settlement[]; rent: Rent[]; profile: Profile };
export const number = (id: number) => "INV-" + String(id).padStart(4, "0");
export const money = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
export const kinds: Record<string, string> = { payment: "Payment received", rent: "Rent credit", vehicle: "Vehicle credit", other: "Other credit" };
export const status = (invoice: Invoice, today: string) => {
  if (!invoice.issued) return "Draft";
  if (invoice.total === invoice.settled) return "Paid";
  if (invoice.due < today) return "Overdue";
  return invoice.settled ? "Partially paid" : "Unpaid";
};

