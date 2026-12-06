import type { Database } from "../data/database";
import type { State } from "../domain/model";
import { LedgerError } from "../domain/errors";
import type { Command, Input } from "./command";
import { loadState } from "./queries";
import { saveClient } from "./commands/client";
import { createDraft, discardDraft, issueInvoice } from "./commands/invoice";
import { updateProfile } from "./commands/profile";
import { addRent, markRentPaid } from "./commands/rent";
import { recordSettlement } from "./commands/settlement";
import { saveWork } from "./commands/work";

export const defaultCommands: Command[] = [
  updateProfile, saveClient, saveWork, createDraft, issueInvoice, discardDraft, recordSettlement, addRent, markRentPaid,
];

/** Application service: routes an action to its command and returns the new state. Open to new commands without edits here. */
export class LedgerService {
  private readonly commands: ReadonlyMap<string, Command>;

  constructor(private readonly db: Database, commands: Command[] = defaultCommands) {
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
        return loadState(tx);
      });
    } catch (error) {
      throw translateConstraint(error);
    }
  }
}

/** Database guard triggers raise plain-language messages; surface them as LedgerErrors. */
function translateConstraint(error: unknown): unknown {
  if (error instanceof LedgerError || !(error instanceof Error)) return error;
  const match = /(The amount exceeds the invoice balance\.|This work is already on an invoice\.)/.exec(error.message);
  return match ? new LedgerError(match[1]) : error;
}
