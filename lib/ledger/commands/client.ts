import type { Command } from "../command";
import { LedgerError } from "../../domain/errors";
import { integer, text } from "../../domain/validate";

export const saveClient: Command = {
  type: "client",
  async execute(tx, input) {
    const args = [text(input.name, "Client name"), text(input.email, "Client email", false), integer(input.rate, "hourly rate", 0)];
    if (input.id) {
      const result = await tx.run("UPDATE clients SET name = ?, email = ?, rate = ? WHERE id = ?", [...args, integer(input.id, "client")]);
      if (!result.changes) throw new LedgerError("Choose an existing client.");
    } else {
      await tx.run("INSERT INTO clients(name, email, rate) VALUES (?, ?, ?)", args);
    }
  },
};
