/**
 * Rent schedule: money Anthony owes for rent, kept apart from invoice income.
 *
 * Sources, each stored once:
 * - rent rows: an opening balance, charges (rent due), and payments (planned or paid)
 * - rent credits recorded on an invoice (settlements of kind "rent"); shown here, never re-entered
 *
 * Signed effect on what is owed: opening and charges add; paid payments and active credits subtract.
 * Planned payments only affect the projected balance. Reversed entries affect nothing.
 */
export type RentKind = "opening" | "charge" | "payment" | "credit";
export type RentState = "paid" | "planned" | "reversed";

export type RentSource = {
  key: string;
  client_id: number;
  date: string;
  kind: RentKind;
  amount: number;
  note: string;
  state: RentState;
  rent_id: number | null;
  settlement_id: number | null;
  invoice_id: number | null;
  invoice_number: string | null;
  reversed_reason: string | null;
};

export type RentLine = RentSource & { effect: number; balance: number; projected: number };

export type RentTotals = { opening: number; charges: number; paid: number; credits: number; planned: number; balance: number; projected: number };

const order: Record<RentKind, number> = { opening: 0, charge: 1, credit: 2, payment: 3 };

export function effectOf(line: Pick<RentSource, "kind" | "amount" | "state">): { actual: number; projected: number } {
  if (line.state === "reversed") return { actual: 0, projected: 0 };
  const sign = line.kind === "opening" || line.kind === "charge" ? 1 : -1;
  const amount = sign * line.amount;
  return line.state === "planned" ? { actual: 0, projected: amount } : { actual: amount, projected: amount };
}

/** Orders entries by date (opening first on a day) and adds running actual and projected balances. */
export function buildSchedule(sources: readonly RentSource[]): RentLine[] {
  const sorted = [...sources].sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind] || a.key.localeCompare(b.key));
  let balance = 0;
  let projected = 0;
  return sorted.map((line) => {
    const effect = effectOf(line);
    balance += effect.actual;
    projected += effect.projected;
    return { ...line, effect: effect.actual, balance, projected };
  });
}

export function totals(lines: readonly RentLine[]): RentTotals {
  const active = lines.filter((line) => line.state !== "reversed");
  const add = (predicate: (line: RentLine) => boolean) => active.filter(predicate).reduce((sum, line) => sum + line.amount, 0);
  const last = lines.at(-1);
  return {
    opening: add((line) => line.kind === "opening"),
    charges: add((line) => line.kind === "charge"),
    paid: add((line) => line.kind === "payment" && line.state === "paid"),
    credits: add((line) => line.kind === "credit"),
    planned: add((line) => line.kind === "payment" && line.state === "planned"),
    balance: last?.balance ?? 0,
    projected: last?.projected ?? 0,
  };
}
