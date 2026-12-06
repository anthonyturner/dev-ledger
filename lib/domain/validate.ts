import { LedgerError } from "./errors";

export function text(value: unknown, label: string, required = true): string {
  const result = typeof value === "string" ? value.trim() : "";
  if ((required && !result) || result.length > 500) {
    throw new LedgerError(label + " must be " + (required ? "1 to 500" : "at most 500") + " characters.");
  }
  return result;
}

export function integer(value: unknown, label: string, min = 1, max = 100_000_000): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new LedgerError("Enter a valid " + label + ".");
  }
  return value;
}

export function isoDate(value: unknown, label: string): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new LedgerError("Enter a valid " + label + ".");
  const parsed = new Date(value + "T00:00:00Z");
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== value) throw new LedgerError("Enter a valid " + label + ".");
  return value;
}
