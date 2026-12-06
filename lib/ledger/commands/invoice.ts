import type { Command } from "../command";
import type { Invoice, Profile, Work } from "../../domain/model";
import { LedgerError } from "../../domain/errors";
import { assertPeriod, sum } from "../../domain/billing";
import { integer, isoDate } from "../../domain/validate";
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
    const invoice = await tx.run(
      "INSERT INTO invoices(client_id, client_name, client_email, seller_name, seller_email, start, end, due, total) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [client.id, client.name, client.email, profile.name, profile.email, start, end, due, sum(items.map((item) => item.amount))],
    );
    for (const item of items) {
      const attached = await tx.run("UPDATE work SET invoice_id = ? WHERE id = ? AND invoice_id IS NULL", [invoice.lastInsertRowid, item.id]);
      if (!attached.changes) throw new LedgerError("Some of this work was billed by another change. Try again.");
    }
  },
};

export const issueInvoice: Command = {
  type: "issue",
  async execute(tx, input) {
    const result = await tx.run("UPDATE invoices SET issued = ? WHERE id = ? AND issued IS NULL", [isoDate(input.date, "issue date"), integer(input.id, "invoice")]);
    if (!result.changes) throw new LedgerError("Only draft invoices can be issued.");
  },
};

export const discardDraft: Command = {
  type: "discard",
  async execute(tx, input) {
    const id = integer(input.id, "invoice");
    const invoice = await tx.get<Pick<Invoice, "issued">>("SELECT issued FROM invoices WHERE id = ?", [id]);
    if (!invoice || invoice.issued) throw new LedgerError("Only draft invoices can be discarded.");
    await tx.run("UPDATE work SET invoice_id = NULL WHERE invoice_id = ?", [id]);
    await tx.run("DELETE FROM invoices WHERE id = ?", [id]);
  },
};
