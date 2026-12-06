import { describe, expect, it } from "vitest";
import type { Work } from "../lib/domain/model";
import { NO_JOB_TYPE, workReport } from "../lib/domain/work-report";

const w = (patch: Partial<Work>): Work => ({ id: 1, client_id: 1, date: "2026-12-01", job_type: "", description: "x", minutes: 60, rate: 2400, amount: 2400, invoice_id: null, ...patch });

describe("workReport", () => {
  const work = [
    w({ id: 4, date: "2026-12-03", job_type: "Database work", minutes: 120, amount: 4800, invoice_id: 9 }),
    w({ id: 1, date: "2026-12-01", job_type: "Front-end development", minutes: 180, amount: 7200 }),
    w({ id: 2, date: "2026-12-01", job_type: "", minutes: 30, amount: 1200 }),
    w({ id: 3, date: "2026-12-02", client_id: 2, job_type: "Database work", minutes: 60, amount: 2400 }),
    w({ id: 5, date: "2026-11-30", minutes: 60, amount: 2400 }),
    w({ id: 6, date: "2026-12-05", job_type: "Front-end development", minutes: 0, rate: 0, amount: 5000 }),
  ];

  it("filters by client and inclusive date range, oldest first", () => {
    const report = workReport(work, { client: 1, from: "2026-12-01", through: "2026-12-05" });
    expect(report.lines.map((l) => l.id)).toEqual([1, 2, 4, 6]);
    expect(report.totals).toEqual({ minutes: 330, amount: 18200, billed: 4800, unbilled: 13400, entries: 4 });
  });

  it("breaks totals down by job type, largest first", () => {
    const report = workReport(work, { client: null, from: "2026-12-01", through: "2026-12-31" });
    expect(report.byJobType).toEqual([
      { name: "Front-end development", minutes: 180, amount: 12200, entries: 2 },
      { name: "Database work", minutes: 180, amount: 7200, entries: 2 },
      { name: NO_JOB_TYPE, minutes: 30, amount: 1200, entries: 1 },
    ]);
  });
});
