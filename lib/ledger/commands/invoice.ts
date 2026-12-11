import type { Command } from "../command";
import type { Profile, Work } from "../../domain/model";
import { formatNumber } from "../../domain/model";
import { LedgerError } from "../../domain/errors";
import { assertPeriod, sum } from "../../domain/billing";
import { integer, isoDate, text } from "../../domain/validate";
import { findInvoice } from "../queries";
import { requireClient } from "../guards";

export const createDraft: Command = {
  type: "invoice",
  async execute(tx, input) {
    const client = await requireClient(tx, input.client);
    const start = isoDate(input.start, "start date");
    const end = isoDate(input.end, "end date");
    const due = isoDate(input.due, "due date");
    assertPeriod(start, end, due);
    const profile = await tx.get<Profile>("SELECT name, email FROM profile WHERE id = 1");
    if (!profile?.name) throw new LedgerError("Set your billing name in Settings first.");
    const items = await tx.all<Work>("SELECT * FROM work WHERE client_id = ? AND date BETWEEN ? AND ? AND invoice_id IS NULL", [client.id, start, end]);
    if (!items.length) throw new LedgerError("There is no unbilled work for this client in that period.");
    const invoice = await tx.get<{ id: number }>(
      'INSERT INTO invoices(client_id, client_name, client_email, seller_name, seller_email, start, "end", due, total) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
      [client.id, client.name, client.email, profile.name, profile.email, start, end, due, sum(items.map((item) => item.amount))],
    );
    if (!invoice) throw new Error("The invoice was not created.");
    for (const item of items) {
      const attached = await tx.run("UPDATE work SET invoice_id = ? WHERE id = ? AND invoice_id IS NULL", [invoice.id, item.id]);
      if (!attached.changes) throw new LedgerError("Some of this work was billed by another change. Try again.");
    }
  },
};

export const issueInvoice: Command = {
  type: "issue",
  async execute(tx, input) {
    const invoice = await findInvoice(tx, integer(input.id, "invoice"));
    if (!invoice || invoice.issued) throw new LedgerError("Only draft invoices can be issued.");
    const issued = isoDate(input.date, "issue date");
    if (issued < invoice.start) throw new LedgerError("The issue date cannot be before the billing period starts.");
    const year = issued.slice(0, 4);
    const last = await tx.get<{ seq: number | null }>(
      "SELECT MAX(CAST(substr(number, 9) AS INTEGER)) AS seq FROM invoices WHERE number LIKE ?",
      ["DL-" + year + "-%"],
    );
    await tx.run("UPDATE invoices SET issued = ?, number = ? WHERE id = ? AND issued IS NULL", [issued, formatNumber(year, (last?.seq ?? 0) + 1), invoice.id]);
  },
};

/**
 * Voids an issued invoice with a dated reason. Its line items are kept on the invoice as a
 * snapshot and the work is released so it can be billed correctly on a new invoice.
 */
export const voidInvoice: Command = {
  type: "void",
  async execute(tx, input) {
    const invoice = await findInvoice(tx, integer(input.id, "invoice"));
    if (!invoice?.issued) throw new LedgerError("Only issued invoices can be voided. Discard a draft instead.");
    if (invoice.voided) throw new LedgerError("This invoice is already void.");
    if (invoice.settled > 0) throw new LedgerError("Reverse this invoice's payments and credits before voiding it.");
    const date = isoDate(input.date, "void date");
    if (date < invoice.issued) throw new LedgerError("The void date cannot be before the issue date.");
    const reason = text(input.reason, "Reason");
    const lines = await tx.all<Work>("SELECT * FROM work WHERE invoice_id = ? ORDER BY date, id", [invoice.id]);
    await tx.run("UPDATE invoices SET voided = ?, void_reason = ?, void_lines = ? WHERE id = ? AND voided IS NULL", [date, reason, JSON.stringify(lines), invoice.id]);
    await tx.run("UPDATE work SET invoice_id = NULL WHERE invoice_id = ?", [invoice.id]);
  },
};

export const discardDraft: Command = {
  type: "discard",
  async execute(tx, input) {
    const id = integer(input.id, "invoice");
    const invoice = await findInvoice(tx, id);
    if (!invoice || invoice.issued) throw new LedgerError("Only draft invoices can be discarded.");
    await tx.run("UPDATE work SET invoice_id = NULL WHERE invoice_id = ?", [id]);
    await tx.run("DELETE FROM invoices WHERE id = ?", [id]);
  },
};
