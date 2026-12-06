export type PeriodMode = "Day" | "Week" | "Month";

const iso = (date: Date) => date.toISOString().slice(0, 10);

/** Calendar day, Monday-to-Sunday week, or calendar month containing the anchor date (YYYY-MM-DD). */
export function periodRange(mode: PeriodMode, anchor: string): [string, string] {
  const date = new Date(anchor + "T00:00:00Z");
  if (mode === "Day") return [anchor, anchor];
  if (mode === "Week") {
    const start = new Date(date);
    start.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    const end = new Date(start);
    end.setUTCDate(start.getUTCDate() + 6);
    return [iso(start), iso(end)];
  }
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
  const end = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
  return [iso(start), iso(end)];
}
