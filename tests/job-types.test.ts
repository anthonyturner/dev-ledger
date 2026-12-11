import { afterEach, describe, expect, it } from "vitest";
import { exportSnapshot, restoreSnapshot } from "../lib/backup/snapshot";
import { isBuiltIn, workLabel } from "../lib/domain/job-types";
import { makeLedger } from "./helpers";

let dispose: () => Promise<void> = async () => {};
afterEach(() => dispose());

async function setup() {
  const made = await makeLedger();
  dispose = made.dispose;
  const client = (await made.ledger.execute({ type: "client", name: "Sample Client", email: "", rate: 2400 })).clients[0].id;
  return { ...made, client };
}
const work = (client: number, extra: Record<string, unknown>) => ({ type: "work", client, date: "2026-12-01", minutes: 60, rate: 2400, ...extra });

describe("job types", () => {
  it("labels work by job type and description", () => {
    expect(workLabel({ job_type: "Database work", description: "Indexes" })).toBe("Database work: Indexes");
    expect(workLabel({ job_type: "Database work", description: "" })).toBe("Database work");
    expect(workLabel({ job_type: "", description: "Site work" })).toBe("Site work");
    expect(workLabel({ description: "Old voided line" })).toBe("Old voided line");
    expect(isBuiltIn(" front-END development ")).toBe(true);
  });

  it("logs work with a built-in job type and no description", async () => {
    const { ledger, client } = await setup();
    const state = await ledger.execute(work(client, { jobType: "Front-end development", description: "" }));
    expect(state.work[0]).toMatchObject({ job_type: "Front-end development", description: "" });
    expect(state.jobTypes).toEqual([]);
  });

  it("still needs a description when there is no job type", async () => {
    const { ledger, client } = await setup();
    await expect(ledger.execute(work(client, { description: " " }))).rejects.toThrow("Description");
  });

  it("saves a new job type typed while logging work", async () => {
    const { ledger, client } = await setup();
    await ledger.execute(work(client, { jobType: "  Mobile   app ", description: "Login screen" }));
    const state = await ledger.execute(work(client, { jobType: "mobile app", description: "" }));
    expect(state.jobTypes.map((item) => item.name)).toEqual(["Mobile app"]);
  });

  it("adds and removes custom job types without changing logged work", async () => {
    const { ledger, client } = await setup();
    let state = await ledger.execute({ type: "job-type", name: "Accessibility" });
    await expect(ledger.execute({ type: "job-type", name: "accessibility" })).rejects.toThrow("already have");
    await expect(ledger.execute({ type: "job-type", name: "Bug fixes" })).rejects.toThrow("built-in");
    await expect(ledger.execute({ type: "job-type", name: "" })).rejects.toThrow("name");
    await ledger.execute(work(client, { jobType: "Accessibility", description: "" }));
    state = await ledger.execute({ type: "job-type-remove", id: state.jobTypes[0].id });
    expect(state.jobTypes).toEqual([]);
    expect(state.work[0].job_type).toBe("Accessibility");
  });

  it("shows the job type on invoice lines and keeps it in backups", async () => {
    const { db, ledger, client } = await setup();
    await ledger.execute({ type: "job-type", name: "Accessibility" });
    await ledger.execute(work(client, { jobType: "Authentication & security", description: "Login" }));
    const snapshot = await exportSnapshot(db, new Date("2026-12-06T12:00:00Z"));
    expect(snapshot.tables.job_types).toHaveLength(1);
    const target = await makeLedger();
    try {
      await restoreSnapshot(target.db, snapshot);
      const restored = await target.ledger.readState();
      expect(restored.jobTypes.map((item) => item.name)).toEqual(["Accessibility"]);
      expect(workLabel(restored.work[0])).toBe("Authentication & security: Login");
    } finally { await target.dispose(); }
  });
});
