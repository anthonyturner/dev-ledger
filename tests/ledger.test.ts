import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LibsqlDatabase } from "../lib/data/libsql";
import { migrate } from "../lib/data/migrations";
import { LedgerService } from "../lib/ledger/ledger-service";
import type { State } from "../lib/domain/model";

let dir: string;
let db: LibsqlDatabase;
let ledger: LedgerService;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "dev-ledger-"));
  db = new LibsqlDatabase({ url: "file:" + join(dir, "test.db") });
  await migrate(db);
  ledger = new LedgerService(db);
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const nov = (client: number) => ({ type: "invoice", client, start: "2026-11-01", end: "2026-11-30", due: "2026-12-14" });

async function setup(): Promise<{ client: number; state: State }> {
  await ledger.execute({ type: "profile", name: "Sample Developer", email: "dev@example.test" });
  const state = await ledger.execute({ type: "client", name: "Sample Client", email: "billing@example.test", rate: 2400 });
  const client = state.clients[0].id;
  for (const date of ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"]) {
    await ledger.execute({ type: "work", client, date, description: "Site work " + date, minutes: 300, rate: 2400 });
  }
  await ledger.execute({ type: "work", client, date: "2026-10-31", description: "Oct boundary", minutes: 60, rate: 2400 });
  return { client, state: await ledger.execute({ type: "work", client, date: "2026-12-01", description: "Dec boundary", minutes: 60, rate: 2400 }) };
}

describe("migrations", () => {
  it("are idempotent", async () => {
    expect(await migrate(db)).toEqual([]);
  });
});

describe("worked example", () => {
  it("$480 − $100 vehicle − $200 rent leaves $180; $181 is rejected; $180 settles", async () => {
    const { client } = await setup();
    let state = await ledger.execute(nov(client));
    const id = state.invoices[0].id;
    expect(state.invoices[0].total).toBe(48000);
    await ledger.execute({ type: "issue", id, date: "2026-12-02" });
    await ledger.execute({ type: "settlement", id, date: "2026-12-06", kind: "vehicle", amount: 10000, note: "Vehicle use, Nov 2026" });
    state = await ledger.execute({ type: "settlement", id, date: "2026-12-06", kind: "rent", amount: 20000, note: "Rent credit, Dec 2026" });
    expect(state.invoices[0].total - state.invoices[0].settled).toBe(18000);
    expect(state.settlements.map((s) => s.kind)).toEqual(["vehicle", "rent"]);
    await expect(ledger.execute({ type: "settlement", id, date: "2026-12-06", kind: "payment", amount: 18100, note: "" })).rejects.toThrow("exceeds the invoice balance");
    state = await ledger.execute({ type: "settlement", id, date: "2026-12-06", kind: "payment", amount: 18000, note: "Bank transfer" });
    expect(state.invoices[0].settled).toBe(48000);
    await expect(ledger.execute({ type: "settlement", id, date: "2026-12-06", kind: "payment", amount: 1, note: "" })).rejects.toThrow();
  });
});

describe("billing integrity", () => {
  it("excludes work outside the period and keeps each line's rate", async () => {
    const { client } = await setup();
    await ledger.execute({ type: "client", id: client, name: "Sample Client", email: "", rate: 3000 });
    const state = await ledger.execute(nov(client));
    const billed = state.work.filter((w) => w.invoice_id === state.invoices[0].id);
    expect(billed).toHaveLength(4);
    expect(billed.every((w) => w.rate === 2400)).toBe(true);
  });

  it("concurrent drafts bill each entry once", async () => {
    const { client } = await setup();
    const results = await Promise.allSettled([1, 2, 3].map(() => ledger.execute(nov(client))));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const state = await ledger.readState();
    expect(state.invoices).toHaveLength(1);
  });

  it("concurrent payments cannot overpay", async () => {
    const { client } = await setup();
    const id = (await ledger.execute(nov(client))).invoices[0].id;
    await ledger.execute({ type: "issue", id, date: "2026-12-02" });
    await Promise.allSettled([1, 2, 3].map(() => ledger.execute({ type: "settlement", id, date: "2026-12-06", kind: "payment", amount: 30000, note: "" })));
    const invoice = (await ledger.readState()).invoices[0];
    expect(invoice.settled).toBe(30000);
  });

  it("discarding a draft releases its work; billed work cannot be edited", async () => {
    const { client } = await setup();
    let state = await ledger.execute(nov(client));
    const id = state.invoices[0].id;
    const entry = state.work.find((w) => w.invoice_id === id)!;
    await expect(ledger.execute({ type: "work", id: entry.id, client, date: entry.date, description: "x", minutes: 60, rate: 100 })).rejects.toThrow("Only unbilled work");
    state = await ledger.execute({ type: "discard", id });
    expect(state.work.every((w) => w.invoice_id === null)).toBe(true);
    state = await ledger.execute(nov(client));
    expect(state.invoices[0].id).not.toBe(id);
  });

  it("issued invoices cannot be discarded or re-issued, and drafts take no payments", async () => {
    const { client } = await setup();
    const id = (await ledger.execute(nov(client))).invoices[0].id;
    await expect(ledger.execute({ type: "settlement", id, date: "2026-12-06", kind: "payment", amount: 100, note: "" })).rejects.toThrow("Issue the invoice");
    await ledger.execute({ type: "issue", id, date: "2026-12-02" });
    await expect(ledger.execute({ type: "issue", id, date: "2026-12-02" })).rejects.toThrow();
    await expect(ledger.execute({ type: "discard", id })).rejects.toThrow();
  });

  it("credits require a note", async () => {
    const { client } = await setup();
    const id = (await ledger.execute(nov(client))).invoices[0].id;
    await ledger.execute({ type: "issue", id, date: "2026-12-02" });
    await expect(ledger.execute({ type: "settlement", id, date: "2026-12-06", kind: "vehicle", amount: 100, note: "" })).rejects.toThrow("Note");
  });
});

describe("database guards", () => {
  it("block overpayment even when the application check is bypassed", async () => {
    const { client } = await setup();
    const id = (await ledger.execute(nov(client))).invoices[0].id;
    await expect(db.write((tx) => tx.run("INSERT INTO settlements(invoice_id, date, kind, amount, note) VALUES (?, '2026-12-06', 'payment', 48001, '')", [id]))).rejects.toThrow("exceeds");
  });
  it("block moving billed work straight onto another invoice", async () => {
    const { client } = await setup();
    const state = await ledger.execute(nov(client));
    const work = state.work.find((w) => w.invoice_id)!;
    await expect(db.write((tx) => tx.run("UPDATE work SET invoice_id = 999 WHERE id = ?", [work.id]))).rejects.toThrow("already on an invoice");
  });
});

describe("rent", () => {
  it("records planned and paid rent, and a payment can only be marked paid once", async () => {
    const { client } = await setup();
    await ledger.execute({ type: "rent", client, date: "2026-12-06", amount: 40000, note: "Now", paid: false });
    let state = await ledger.execute({ type: "rent", client, date: "2026-12-11", amount: 40000, note: "Friday", paid: false });
    state = await ledger.execute({ type: "rent-paid", id: state.rent[0].id, date: "2026-12-06" });
    expect(state.rent.map((r) => r.paid)).toEqual([1, 0]);
    await expect(ledger.execute({ type: "rent-paid", id: state.rent[0].id, date: "2026-12-07" })).rejects.toThrow();
  });
  it("rejects unknown actions", async () => {
    await expect(ledger.execute({ type: "drop-tables" })).rejects.toThrow("Unknown action");
  });
});

