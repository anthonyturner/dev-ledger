import { describe, expect, it } from "vitest";
import { assertFitsBalance, assertPeriod, hourlyAmount, sum } from "../lib/domain/billing";
import { periodRange } from "../lib/domain/period";
import { isoDate } from "../lib/domain/validate";
import { status, type Invoice } from "../lib/domain/model";
import { splitStatements } from "../lib/data/migrations";

describe("billing", () => {
  it("prices 20 hours at $24 as $480", () => {
    expect(sum([300, 300, 300, 300].map((minutes) => hourlyAmount(minutes, 2400)))).toBe(48000);
  });
  it("rounds partial-minute amounts to the nearest cent", () => {
    expect(hourlyAmount(1, 2500)).toBe(42);
  });
  it("accepts a payment equal to the balance and rejects one cent more", () => {
    expect(() => assertFitsBalance(18000, 48000, 30000)).not.toThrow();
    expect(() => assertFitsBalance(18100, 48000, 30000)).toThrow("exceeds the invoice balance");
  });
  it("requires start <= end <= due", () => {
    expect(() => assertPeriod("2026-11-01", "2026-11-30", "2026-12-14")).not.toThrow();
    expect(() => assertPeriod("2026-11-30", "2026-11-01", "2026-12-14")).toThrow();
    expect(() => assertPeriod("2026-11-01", "2026-11-30", "2026-11-29")).toThrow();
  });
});

describe("periodRange", () => {
  it("day", () => expect(periodRange("Day", "2026-12-09")).toEqual(["2026-12-09", "2026-12-09"]));
  it("week runs Monday to Sunday", () => {
    expect(periodRange("Week", "2026-12-06")).toEqual(["2026-11-30", "2026-12-06"]);
    expect(periodRange("Week", "2026-12-07")).toEqual(["2026-12-07", "2026-12-13"]);
  });
  it("month, including February in a non-leap year", () => {
    expect(periodRange("Month", "2026-11-15")).toEqual(["2026-11-01", "2026-11-30"]);
    expect(periodRange("Month", "2027-02-10")).toEqual(["2027-02-01", "2027-02-28"]);
  });
});

describe("validation and status", () => {
  it("rejects impossible dates", () => {
    expect(() => isoDate("2026-02-30", "date")).toThrow();
    expect(isoDate("2028-02-29", "date")).toBe("2028-02-29");
  });
  it("derives invoice status", () => {
    const base = { issued: "2026-12-02", due: "2026-12-14", total: 48000, settled: 30000 } as Invoice;
    expect(status({ ...base, issued: null }, "2026-12-06")).toBe("Draft");
    expect(status(base, "2026-12-06")).toBe("Partially paid");
    expect(status(base, "2026-12-15")).toBe("Overdue");
    expect(status({ ...base, settled: 48000 }, "2026-12-15")).toBe("Paid");
  });
});

describe("splitStatements", () => {
  it("keeps trigger bodies whole", () => {
    const parts = splitStatements("CREATE TABLE a(x); -- note\nCREATE TRIGGER t BEFORE INSERT ON a BEGIN SELECT RAISE(ABORT, 'no.'); END; CREATE INDEX i ON a(x);");
    expect(parts).toHaveLength(3);
    expect(parts[1]).toMatch(/^CREATE TRIGGER[\s\S]*END$/);
  });
});
