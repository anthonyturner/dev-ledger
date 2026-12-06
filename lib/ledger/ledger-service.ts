import type { Database } from "../data/database";
import type { State } from "../domain/model";
import { LedgerError } from "../domain/errors";
import type { Command, Input } from "./command";
import { loadState } from "./queries";
import { saveClient } from "./commands/client";
import { createDraft, discardDraft, issueInvoice, voidInvoice } from "./commands/invoice";
import { updateProfile } from "./commands/profile";
import { addRent, markRentPaid, reverseRent } from "./commands/rent";
import { recordSettlement, reverseSettlement } from "./commands/settlement";
import { saveWork } from "./commands/work";
import { addJobType, removeJobType } from "./commands/job-type";

export const defaultCommands: Command[] = [
  updateProfile, saveClient, saveWork, createDraft, issueInvoice, discardDraft, voidInvoice, recordSettlement, reverseSettlement, addRent, markRentPaid, reverseRent, addJobType, removeJobType,
];

/** Application service: routes an action to its command and returns the new state. Open to new commands without edits here. */
export class LedgerService {
  private readonly commands: ReadonlyMap<string, Command>;

  constructor(
    private readonly db: Database,
    commands: Command[] = defaultCommands,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.commands = new Map(commands.map((command) => [command.type, command]));
  }

  readState(): Promise<State> {
    return this.db.read(loadState);
  }

  async execute(input: Input): Promise<State> {
    const command = typeof input.type === "string" ? this.commands.get(input.type) : undefined;
    if (!command) throw new LedgerError("Unknown action.");
    try {
      return await this.db.write(async (tx) => {
        await command.execute(tx, input);
        const { type, ...detail } = input;
        await tx.run("INSERT INTO audit_log(at, action, detail) VALUES (?, ?, ?)", [this.now().toISOString(), String(type), JSON.stringify(detail)]);
        return loadState(tx);
      });
    } catch (error) {
      throw translateConstraint(error);
    }
  }
}

/** Database guard triggers raise plain-language messages; surface them as LedgerErrors. */
const RAISED = [
  "The amount exceeds the invoice balance.",
  "This work is already on an invoice.",
  "This invoice is void.",
  "Payments and credits cannot be edited. Reverse them instead.",
  "Reversals are permanent.",
  "The history is append-only.",
  "Issued invoices cannot be changed. Void it instead.",
  "Issued invoices cannot be deleted. Void it instead.",
  "Rent entries cannot be edited. Reverse them instead.",
];

function translateConstraint(error: unknown): unknown {
  if (error instanceof LedgerError || !(error instanceof Error)) return error;
  const message = RAISED.find((item) => error.message.includes(item));
  return message ? new LedgerError(message) : error;
}
