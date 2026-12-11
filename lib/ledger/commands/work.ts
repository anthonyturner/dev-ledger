import type { Command } from "../command";
import { LedgerError } from "../../domain/errors";
import { hourlyAmount } from "../../domain/billing";
import { integer, isoDate, text } from "../../domain/validate";
import { requireClient } from "../guards";
import { isBuiltIn, jobTypeName } from "../../domain/job-types";

export const saveWork: Command = {
  type: "work",
  async execute(tx, input) {
    const client = await requireClient(tx, input.client);
    const minutes = input.fixed ? 0 : integer(input.minutes, "number of minutes", 1, 1440);
    const rate = input.fixed ? 0 : integer(input.rate, "hourly rate");
    const amount = input.fixed ? integer(input.amount, "fixed amount") : hourlyAmount(minutes, rate);
    if (amount < 1) throw new LedgerError("The line amount must be at least one cent.");
    const jobType = jobTypeName(input.jobType);
    const description = text(input.description, "Description", !jobType);
    // A job type typed in the form that isn't saved yet becomes one of your custom types.
    if (jobType && !isBuiltIn(jobType)) await tx.run("INSERT INTO job_types(name) VALUES (?) ON CONFLICT DO NOTHING", [jobType]);
    const args = [client.id, isoDate(input.date, "work date"), jobType, description, minutes, rate, amount];
    if (input.id) {
      const result = await tx.run(
        "UPDATE work SET client_id = ?, date = ?, job_type = ?, description = ?, minutes = ?, rate = ?, amount = ? WHERE id = ? AND invoice_id IS NULL",
        [...args, integer(input.id, "work entry")],
      );
      if (!result.changes) throw new LedgerError("Only unbilled work can be edited.");
    } else {
      await tx.run("INSERT INTO work(client_id, date, job_type, description, minutes, rate, amount) VALUES (?, ?, ?, ?, ?, ?, ?)", args);
    }
  },
};
