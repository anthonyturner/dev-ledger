import type { Command } from "../command";
import { LedgerError } from "../../domain/errors";
import { isBuiltIn, jobTypeName } from "../../domain/job-types";
import { integer } from "../../domain/validate";

/** Adds a custom job type to the work log's list. */
export const addJobType: Command = {
  type: "job-type",
  async execute(tx, input) {
    const name = jobTypeName(input.name, true);
    if (isBuiltIn(name)) throw new LedgerError(`"${name}" is already a built-in job type.`);
    const result = await tx.run("INSERT INTO job_types(name) VALUES (?) ON CONFLICT DO NOTHING", [name]);
    if (!result.changes) throw new LedgerError(`You already have a job type called "${name}".`);
  },
};

/** Removes a custom job type from the list. Work already logged keeps its job type. */
export const removeJobType: Command = {
  type: "job-type-remove",
  async execute(tx, input) {
    const result = await tx.run("DELETE FROM job_types WHERE id = ?", [integer(input.id, "job type")]);
    if (!result.changes) throw new LedgerError("That job type no longer exists.");
  },
};
