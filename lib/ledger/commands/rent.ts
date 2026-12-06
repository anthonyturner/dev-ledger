import type { Command } from "../command";
import type { Rent } from "../../domain/model";
import { LedgerError } from "../../domain/errors";
import { integer, isoDate, text } from "../../domain/validate";
import { requireClient } from "../guards";

const rentKinds = ["opening", "charge", "payment"] as const;

/** Adds an opening balance, a rent charge, or a planned or paid payment. Rent credits are recorded on invoices instead. */
export const addRent: Command = {
  type: "rent",
  async execute(tx, input) {
    const client = await requireClient(tx, input.client);
    const kind = input.kind === undefined ? "payment" : input.kind;
    if (!rentKinds.includes(kind as (typeof rentKinds)[number])) throw new LedgerError("Choose an opening balance, a charge, or a payment.");
    if (kind === "opening" && (await tx.get("SELECT id FROM rent WHERE client_id = ? AND kind = 'opening' AND reversed IS NULL", [client.id]))) {
      throw new LedgerError("There is already an opening balance. Reverse it to enter a new one.");
    }
    const paid = kind !== "payment" || input.paid === true ? 1 : 0;
    await tx.run("INSERT INTO rent(client_id, date, amount, note, paid, kind) VALUES (?, ?, ?, ?, ?, ?)", [
      client.id, isoDate(input.date, "date"), integer(input.amount, "amount"), text(input.note, "Note", false), paid, kind as string,
    ]);
  },
};

export const markRentPaid: Command = {
  type: "rent-paid",
  async execute(tx, input) {
    const result = await tx.run(
      "UPDATE rent SET paid = 1, date = ? WHERE id = ? AND paid = 0 AND kind = 'payment' AND reversed IS NULL",
      [isoDate(input.date, "payment date"), integer(input.id, "rent entry")],
    );
    if (!result.changes) throw new LedgerError("Only planned rent payments can be marked paid.");
  },
};

/** Cancels a rent entry with a dated reason; the entry stays on the schedule, struck through. */
export const reverseRent: Command = {
  type: "rent-reverse",
  async execute(tx, input) {
    const entry = await tx.get<Rent>("SELECT * FROM rent WHERE id = ?", [integer(input.id, "rent entry")]);
    if (!entry) throw new LedgerError("Choose an existing rent entry.");
    if (entry.reversed) throw new LedgerError("This rent entry is already reversed.");
    const date = isoDate(input.date, "reversal date");
    if (date < entry.date && entry.paid) throw new LedgerError("A reversal cannot be dated before the entry it reverses.");
    await tx.run("UPDATE rent SET reversed = ?, reverse_reason = ? WHERE id = ? AND reversed IS NULL", [date, text(input.reason, "Reason"), entry.id]);
  },
};
