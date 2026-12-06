import type { Command } from "../command";
import { LedgerError } from "../../domain/errors";
import { integer, isoDate, text } from "../../domain/validate";
import { requireClient } from "../guards";

export const addRent: Command = {
  type: "rent",
  async execute(tx, input) {
    const client = await requireClient(tx, input.client);
    await tx.run("INSERT INTO rent(client_id, date, amount, note, paid) VALUES (?, ?, ?, ?, ?)", [
      client.id, isoDate(input.date, "rent date"), integer(input.amount, "rent amount"), text(input.note, "Note", false), input.paid === true ? 1 : 0,
    ]);
  },
};

export const markRentPaid: Command = {
  type: "rent-paid",
  async execute(tx, input) {
    const result = await tx.run("UPDATE rent SET paid = 1, date = ? WHERE id = ? AND paid = 0", [isoDate(input.date, "payment date"), integer(input.id, "rent entry")]);
    if (!result.changes) throw new LedgerError("Only planned rent payments can be marked paid.");
  },
};
