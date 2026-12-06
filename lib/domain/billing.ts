import { LedgerError } from "./errors";

/** Amount in cents for time worked at an hourly rate in cents, rounded to the nearest cent. */
export function hourlyAmount(minutes: number, rateCents: number): number {
  return Math.round((minutes * rateCents) / 60);
}

export function sum(amounts: readonly number[]): number {
  return amounts.reduce((total, amount) => total + amount, 0);
}

/** Throws when a payment or credit would take the invoice below zero. */
export function assertFitsBalance(amount: number, total: number, settled: number): void {
  if (amount > total - settled) throw new LedgerError("The amount exceeds the invoice balance.");
}

/** Checks that a billing period starts before it ends and is due no earlier than its end. */
export function assertPeriod(start: string, end: string, due: string): void {
  if (start > end || end > due) throw new LedgerError("The dates must run from period start to period end to the due date.");
}
