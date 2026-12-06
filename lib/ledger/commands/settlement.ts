import type { Command } from "../command";
import type { Invoice } from "../../domain/model";
import { kinds } from "../../domain/model";
import { LedgerError } from "../../domain/errors";
import { assertFitsBalance } from "../../domain/billing";
import { integer, isoDate, text } from "../../domain/validate";

export const recordSettlement: Command = {
  type: "settlement",
  async execute(tx, input) {
    const id = integer(input.id, "invoice");
    const invoice = await tx.get<Invoice>(
      "SELECT *, COALESCE((SELECT SUM(amount) FROM settlements WHERE invoice_id = invoices.id), 0) AS settled FROM invoices WHERE id = ?",
      [id],
    );
    if (!invoice?.issued) throw new LedgerError("Issue the invoice before recording a payment or credit.");
    const kind = text(input.kind, "Payment or credit type");
    if (!Object.hasOwn(kinds, kind)) throw new LedgerError("Choose a payment or credit type.");
    const amount = integer(input.amount, "amount");
    assertFitsBalance(amount, invoice.total, invoice.settled);
    await tx.run("INSERT INTO settlements(invoice_id, date, kind, amount, note) VALUES (?, ?, ?, ?, ?)", [
      id, isoDate(input.date, "payment date"), kind, amount, text(input.note, "Note", kind !== "payment"),
    ]);
  },
};
