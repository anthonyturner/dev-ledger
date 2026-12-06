import type { Work } from "./model";

export type WorkReportFilter = { client: number | null; from: string; through: string };
export type JobTypeTotal = { name: string; minutes: number; amount: number; entries: number };
export type WorkReport = {
  lines: Work[];
  totals: { minutes: number; amount: number; billed: number; unbilled: number; entries: number };
  byJobType: JobTypeTotal[];
};

export const NO_JOB_TYPE = "No job type";

/** Work entries for one client (or all) within a date range, oldest first, with totals and a job type breakdown. */
export function workReport(work: readonly Work[], filter: WorkReportFilter): WorkReport {
  const lines = work
    .filter((item) => (filter.client === null || item.client_id === filter.client) && item.date >= filter.from && item.date <= filter.through)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  const sum = (items: readonly Work[], pick: (item: Work) => number) => items.reduce((total, item) => total + pick(item), 0);
  const groups = new Map<string, Work[]>();
  for (const line of lines) {
    const name = line.job_type || NO_JOB_TYPE;
    groups.set(name, [...(groups.get(name) ?? []), line]);
  }
  const byJobType = [...groups].map(([name, items]) => ({ name, minutes: sum(items, (i) => i.minutes), amount: sum(items, (i) => i.amount), entries: items.length }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  return {
    lines,
    totals: {
      minutes: sum(lines, (i) => i.minutes),
      amount: sum(lines, (i) => i.amount),
      billed: sum(lines.filter((i) => i.invoice_id !== null), (i) => i.amount),
      unbilled: sum(lines.filter((i) => i.invoice_id === null), (i) => i.amount),
      entries: lines.length,
    },
    byJobType,
  };
}

export const formatHours = (minutes: number) => (minutes / 60).toFixed(2);
