import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LibsqlDatabase } from "../lib/data/libsql";
import type { LedgerService } from "../lib/ledger/ledger-service";
import type { State } from "../lib/domain/model";
import { buildSchedule, statementOf, totals, type RentSource } from "../lib/domain/rent";
import { issuedNovemberInvoice, makeLedger } from "./helpers";

const source = (patch: Partial<RentSource>): RentSource => ({
  key: "k", client_id: 1, date: "2026-12-01", kind: "charge", amount: 100, note: "", state: "paid",
  rent_id: 1, settlement_id: null, invoice_id: null, invoice_number: null, reversed_reason: null, ...patch,
});

describe("buildSchedule", () => {
  it("runs actual and projected balances, opening first on a shared date", () => {
    const lines = buildSchedule([
      source({ key: "b", kind: "charge", amount: 100000 }),
      source({ key: "a", kind: "opening", amount: 5000 }),
      source({ key: "c", kind: "payment", amount: 40000, date: "2026-12-11", state: "planned" }),
      source({ key: "d", kind: "credit", amount: 20000, date: "2026-12-06" }),
      source({ key: "e", kind: "payment", amount: 40000, date: "2026-12-06" }),
      source({ key: "f", kind: "payment", amount: 99900, date: "2026-12-07", state: "reversed" }),
    ]);
    expect(lines.map((l) => l.key)).toEqual(["a", "b", "d", "e", "f", "c"]);
    expect(lines.map((l) => l.balance)).toEqual([5000, 105000, 85000, 45000, 45000, 45000]);
    expect(lines.at(-1)!.projected).toBe(5000);
    expect(totals(lines)).toEqual({ opening: 5000, charges: 100000, paid: 40000, credits: 20000, planned: 40000, balance: 45000, projected: 5000 });
  });
  it("is empty-safe", () => {
    expect(totals([])).toMatchObject({ balance: 0, projected: 0 });
  });
});

describe("statementOf", () => {
  it("gives the date range, totals, and upcoming and overdue planned payments", () => {
    const lines = buildSchedule([
      source({ key: "a", kind: "opening", amount: 80000, date: "2026-11-01" }),
      source({ key: "b", kind: "payment", amount: 10000, date: "2026-12-01", state: "planned" }),
      source({ key: "c", kind: "payment", amount: 40000, date: "2026-12-06", state: "planned" }),
      source({ key: "d", kind: "payment", amount: 40000, date: "2026-12-11", state: "planned" }),
    ]);
    const statement = statementOf(lines, "2026-12-06");
    expect(statement.range).toEqual({ from: "2026-11-01", through: "2026-12-11" });
    expect(statement.upcoming.map((l) => l.key)).toEqual(["c", "d"]);
    expect(statement.overdue.map((l) => l.key)).toEqual(["b"]);
    expect(statement.totals).toMatchObject({ balance: 80000, planned: 90000, projected: -10000 });
  });
  it("handles an empty schedule", () => {
    expect(statementOf([], "2026-12-06")).toMatchObject({ range: null, upcoming: [], overdue: [] });
  });
});

let ledger: LedgerService;
let db: LibsqlDatabase;
let dispose: () => void;
beforeEach(async () => ({ ledger, db, dispose } = await makeLedger()));
afterEach(() => dispose());

const scheduleFor = (state: State, client: number) => state.rentSchedule.filter((line) => line.client_id === client);

describe("rent schedule with linked invoice credits", () => {
  it("shows the $200 invoice rent credit once, linked, and computes balance and projection", async () => {
    const { client, id } = await issuedNovemberInvoice(ledger);
    await ledger.execute({ type: "rent", kind: "opening", client, date: "2026-12-01", amount: 5000, note: "Opening" });
    await ledger.execute({ type: "rent", kind: "charge", client, date: "2026-12-01", amount: 100000, note: "December rent (sample)" });
    await ledger.execute({ type: "settlement", id, date: "2026-12-06", kind: "rent", amount: 20000, note: "Rent credit, Dec 2026" });
    await ledger.execute({ type: "rent", client, date: "2026-12-06", amount: 40000, note: "Paid now", paid: true });
    const state = await ledger.execute({ type: "rent", client, date: "2026-12-11", amount: 40000, note: "Friday", paid: false });
    const lines = scheduleFor(state, client);
    const credit = lines.find((l) => l.kind === "credit")!;
    expect(credit).toMatchObject({ amount: 20000, invoice_id: id, invoice_number: "DL-2026-001", state: "paid" });
    expect(lines.filter((l) => l.kind === "credit")).toHaveLength(1);
    expect(state.rent.some((r) => (r.kind as string) === "credit")).toBe(false);
    const t = totals(lines);
    expect(t.balance).toBe(5000 + 100000 - 20000 - 40000);
    expect(t.projected).toBe(5000 + 100000 - 20000 - 80000);
    // Invoice side is unchanged: $480 total, $200 credited, $280 outstanding
    expect(state.invoices[0].total - state.invoices[0].settled).toBe(28000);
  });

  it("reversing the credit on the invoice removes it from the rent balance too", async () => {
    const { client, id } = await issuedNovemberInvoice(ledger);
    await ledger.execute({ type: "rent", kind: "charge", client, date: "2026-12-01", amount: 100000, note: "" });
    const s = (await ledger.execute({ type: "settlement", id, date: "2026-12-06", kind: "rent", amount: 20000, note: "Rent credit" })).settlements[0].id;
    const state = await ledger.execute({ type: "reverse", id: s, date: "2026-12-07", reason: "Not agreed yet" });
    const lines = scheduleFor(state, client);
    expect(lines.find((l) => l.kind === "credit")).toMatchObject({ state: "reversed", reversed_reason: "Not agreed yet" });
    expect(totals(lines).balance).toBe(100000);
  });
});

describe("rent entries", () => {
  it("allows one active opening balance, replaceable by reversing it", async () => {
    const { client } = await issuedNovemberInvoice(ledger);
    const open = (await ledger.execute({ type: "rent", kind: "opening", client, date: "2026-12-01", amount: 5000, note: "" })).rent[0].id;
    await expect(ledger.execute({ type: "rent", kind: "opening", client, date: "2026-12-01", amount: 6000, note: "" })).rejects.toThrow("already an opening balance");
    await ledger.execute({ type: "rent-reverse", id: open, date: "2026-12-06", reason: "Wrong amount" });
    const state = await ledger.execute({ type: "rent", kind: "opening", client, date: "2026-12-01", amount: 6000, note: "" });
    expect(totals(scheduleFor(state, client)).opening).toBe(6000);
  });

  it("corrects a paid payment by reversing it and entering the right one", async () => {
    const { client } = await issuedNovemberInvoice(ledger);
    const wrong = (await ledger.execute({ type: "rent", client, date: "2026-12-06", amount: 4000, note: "Typo", paid: true })).rent[0].id;
    await expect(ledger.execute({ type: "rent-reverse", id: wrong, date: "2026-12-05", reason: "x" })).rejects.toThrow("before the entry");
    await ledger.execute({ type: "rent-reverse", id: wrong, date: "2026-12-06", reason: "Typo: should be $400" });
    await expect(ledger.execute({ type: "rent-reverse", id: wrong, date: "2026-12-06", reason: "x" })).rejects.toThrow("already reversed");
    await expect(ledger.execute({ type: "rent-paid", id: wrong, date: "2026-12-06" })).rejects.toThrow();
    const state = await ledger.execute({ type: "rent", client, date: "2026-12-06", amount: 40000, note: "", paid: true });
    expect(totals(scheduleFor(state, client)).paid).toBe(40000);
  });

  it("a planned payment can be cancelled before its date, and marked paid otherwise", async () => {
    const { client } = await issuedNovemberInvoice(ledger);
    let state = await ledger.execute({ type: "rent", client, date: "2026-12-11", amount: 40000, note: "Friday", paid: false });
    const planned = state.rent[0].id;
    state = await ledger.execute({ type: "rent-paid", id: planned, date: "2026-12-10" });
    expect(state.rent[0]).toMatchObject({ paid: 1, date: "2026-12-10" });
    const other = (await ledger.execute({ type: "rent", client, date: "2026-12-18", amount: 40000, note: "", paid: false })).rent.find((r) => !r.paid)!.id;
    state = await ledger.execute({ type: "rent-reverse", id: other, date: "2026-12-06", reason: "Not needed" });
    expect(totals(scheduleFor(state, client)).planned).toBe(0);
  });

  it("rejects unknown kinds and direct edits or deletes", async () => {
    const { client } = await issuedNovemberInvoice(ledger);
    await expect(ledger.execute({ type: "rent", kind: "credit", client, date: "2026-12-01", amount: 1, note: "" })).rejects.toThrow("Choose an opening");
    const id = (await ledger.execute({ type: "rent", kind: "charge", client, date: "2026-12-01", amount: 1000, note: "" })).rent[0].id;
    await expect(db.write((tx) => tx.run("UPDATE rent SET amount = 1 WHERE id = ?", [id]))).rejects.toThrow("Reverse them instead");
    await expect(db.write((tx) => tx.run("DELETE FROM rent WHERE id = ?", [id]))).rejects.toThrow("Reverse them instead");
  });
});
