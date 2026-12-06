import type { Command } from "../command";
import type { Settlement } from "../../domain/model";
import { kinds } from "../../domain/model";
import { LedgerError } from "../../domain/errors";
import { assertFitsBalance } from "../../domain/billing";
import { integer, isoDate, text } from "../../domain/validate";
import { findInvoice } from "../queries";

export const recordSettlement: Command = {
  type: "settlement",
  async execute(tx, input) {
    const id = integer(input.id, "invoice");
    const invoice = await findInvoice(tx, id);
    if (!invoice?.issued) throw new LedgerError("Issue the invoice before recording a payment or credit.");
    if (invoice.voided) throw new LedgerError("This invoice is void.");
    const kind = text(input.kind, "Payment or credit type");
    if (!Object.hasOwn(kinds, kind)) throw new LedgerError("Choose a payment or credit type.");
    const amount = integer(input.amount, "amount");
    assertFitsBalance(amount, invoice.total, invoice.settled);
    const date = isoDate(input.date, "payment date");
    if (date < invoice.issued) throw new LedgerError("A payment or credit cannot be dated before the invoice was issued.");
    await tx.run("INSERT INTO settlements(invoice_id, date, kind, amount, note) VALUES (?, ?, ?, ?, ?)", [
      id, date, kind, amount, text(input.note, "Note", kind !== "payment"),
    ]);
  },
};

/** Cancels a recorded payment or credit by adding a dated reversal with a reason. The original stays visible. */
export const reverseSettlement: Command = {
  type: "reverse",
  async execute(tx, input) {
    const settlement = await tx.get<Settlement & { reversal: number | null }>(
      "SELECT s.*, (SELECT id FROM reversals WHERE settlement_id = s.id) AS reversal FROM settlements s WHERE s.id = ?",
      [integer(input.id, "payment or credit")],
    );
    if (!settlement) throw new LedgerError("Choose an existing payment or credit.");
    if (settlement.reversal) throw new LedgerError("This entry is already reversed.");
    const date = isoDate(input.date, "reversal date");
    if (date < settlement.date) throw new LedgerError("A reversal cannot be dated before the entry it reverses.");
    await tx.run("INSERT INTO reversals(settlement_id, date, reason) VALUES (?, ?, ?)", [settlement.id, date, text(input.reason, "Reason")]);
  },
};
