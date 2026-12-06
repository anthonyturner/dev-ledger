import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LibsqlDatabase } from "../lib/data/libsql";
import type { LedgerService } from "../lib/ledger/ledger-service";
import { balanceOf, invoiceLabel, status } from "../lib/domain/model";
import { issuedNovemberInvoice, makeLedger } from "./helpers";

let ledger: LedgerService;
let db: LibsqlDatabase;
let dispose: () => void;
beforeEach(async () => ({ ledger, db, dispose } = await makeLedger()));
afterEach(() => dispose());

const invoiceById = async (id: number) => (await ledger.readState()).invoices.find((i) => i.id === id)!;

describe("numbers assigned at issue", () => {
  it("drafts have no number; issuing assigns DL-YYYY-NNN in sequence, with no gaps after a discard", async () => {
    const { client, id } = await issuedNovemberInvoice(ledger);
    expect((await invoiceById(id)).number).toBe("DL-2026-001");
    await ledger.execute({ type: "work", client, date: "2026-12-03", description: "A", minutes: 60, rate: 2400 });
    let state = await ledger.execute({ type: "invoice", client, start: "2026-12-01", end: "2026-12-31", due: "2027-01-14" });
    const draft = state.invoices[0];
    expect(draft.number).toBeNull();
    expect(invoiceLabel(draft)).toBe("Draft " + draft.id);
    await ledger.execute({ type: "discard", id: draft.id });
    state = await ledger.execute({ type: "invoice", client, start: "2026-12-01", end: "2026-12-31", due: "2027-01-14" });
    await ledger.execute({ type: "issue", id: state.invoices[0].id, date: "2026-12-31" });
    expect((await invoiceById(state.invoices[0].id)).number).toBe("DL-2026-002");
  });

  it("restarts the sequence each year and refuses an issue date before the period", async () => {
    const { client } = await issuedNovemberInvoice(ledger);
    await ledger.execute({ type: "work", client, date: "2027-01-05", description: "B", minutes: 60, rate: 2400 });
    const id = (await ledger.execute({ type: "invoice", client, start: "2027-01-01", end: "2027-01-31", due: "2027-02-14" })).invoices[0].id;
    await expect(ledger.execute({ type: "issue", id, date: "2026-12-31" })).rejects.toThrow("before the billing period");
    await ledger.execute({ type: "issue", id, date: "2027-02-01" });
    expect((await invoiceById(id)).number).toBe("DL-2027-001");
  });
});

describe("reversing a payment or credit", () => {
  it("keeps the original, restores the balance, and allows the correct entry", async () => {
    const { id } = await issuedNovemberInvoice(ledger);
    let state = await ledger.execute({ type: "settlement", id, date: "2026-12-05", kind: "payment", amount: 5000, note: "Wrong invoice" });
    const wrong = state.settlements[0].id;
    state = await ledger.execute({ type: "reverse", id: wrong, date: "2026-12-06", reason: "Recorded on the wrong invoice" });
    expect(state.settlements).toHaveLength(1);
    expect(state.settlements[0]).toMatchObject({ reversed_date: "2026-12-06", reversed_reason: "Recorded on the wrong invoice" });
    expect(balanceOf(state.invoices[0])).toBe(48000);
    await ledger.execute({ type: "settlement", id, date: "2026-12-06", kind: "vehicle", amount: 10000, note: "Vehicle, Nov" });
    await ledger.execute({ type: "settlement", id, date: "2026-12-06", kind: "rent", amount: 20000, note: "Rent, Dec" });
    state = await ledger.execute({ type: "settlement", id, date: "2026-12-06", kind: "payment", amount: 18000, note: "Bank" });
    expect(status(state.invoices[0], "2026-12-06")).toBe("Paid");
  });

  it("refuses a second reversal, a missing reason, or a date before the entry", async () => {
    const { id } = await issuedNovemberInvoice(ledger);
    const entry = (await ledger.execute({ type: "settlement", id, date: "2026-12-05", kind: "payment", amount: 5000, note: "" })).settlements[0].id;
    await expect(ledger.execute({ type: "reverse", id: entry, date: "2026-12-06", reason: "" })).rejects.toThrow("Reason");
    await expect(ledger.execute({ type: "reverse", id: entry, date: "2026-12-04", reason: "x" })).rejects.toThrow("before the entry");
    await ledger.execute({ type: "reverse", id: entry, date: "2026-12-06", reason: "x" });
    await expect(ledger.execute({ type: "reverse", id: entry, date: "2026-12-06", reason: "x" })).rejects.toThrow("already reversed");
  });

  it("the database refuses to edit or delete recorded money, reversals, or history", async () => {
    const { id } = await issuedNovemberInvoice(ledger);
    const entry = (await ledger.execute({ type: "settlement", id, date: "2026-12-05", kind: "payment", amount: 5000, note: "" })).settlements[0].id;
    await ledger.execute({ type: "reverse", id: entry, date: "2026-12-06", reason: "x" });
    await expect(db.write((tx) => tx.run("UPDATE settlements SET amount = 1 WHERE id = ?", [entry]))).rejects.toThrow("cannot be edited");
    await expect(db.write((tx) => tx.run("DELETE FROM settlements WHERE id = ?", [entry]))).rejects.toThrow("cannot be edited");
    await expect(db.write((tx) => tx.run("DELETE FROM reversals"))).rejects.toThrow("permanent");
    await expect(db.write((tx) => tx.run("DELETE FROM audit_log"))).rejects.toThrow("append-only");
    await expect(db.write((tx) => tx.run("UPDATE invoices SET total = 1 WHERE id = ?", [id]))).rejects.toThrow("Void it instead");
    await expect(db.write((tx) => tx.run("DELETE FROM invoices WHERE id = ?", [id]))).rejects.toThrow("Void it instead");
  });

  it("payments cannot be dated before the invoice was issued", async () => {
    const { id } = await issuedNovemberInvoice(ledger);
    await expect(ledger.execute({ type: "settlement", id, date: "2026-12-01", kind: "payment", amount: 100, note: "" })).rejects.toThrow("before the invoice was issued");
  });
});

describe("voiding an invoice", () => {
  it("requires active payments and credits to be reversed first", async () => {
    const { id } = await issuedNovemberInvoice(ledger);
    const entry = (await ledger.execute({ type: "settlement", id, date: "2026-12-05", kind: "vehicle", amount: 10000, note: "V" })).settlements[0].id;
    await expect(ledger.execute({ type: "void", id, date: "2026-12-06", reason: "Wrong rate" })).rejects.toThrow("Reverse this invoice");
    await ledger.execute({ type: "reverse", id: entry, date: "2026-12-06", reason: "Voiding invoice" });
    const state = await ledger.execute({ type: "void", id, date: "2026-12-06", reason: "Wrong rate" });
    const invoice = state.invoices[0];
    expect(status(invoice, "2026-12-06")).toBe("Void");
    expect(balanceOf(invoice)).toBe(0);
    expect(invoice.number).toBe("DL-2026-001");
    expect(JSON.parse(invoice.void_lines!)).toHaveLength(4);
    expect(state.work.every((w) => w.invoice_id === null)).toBe(true);
  });

  it("released work can be billed on a new invoice, which gets the next number", async () => {
    const { client, id } = await issuedNovemberInvoice(ledger);
    await ledger.execute({ type: "void", id, date: "2026-12-06", reason: "Wrong client" });
    const next = (await ledger.execute({ type: "invoice", client, start: "2026-11-01", end: "2026-11-30", due: "2026-12-20" })).invoices[0].id;
    await ledger.execute({ type: "issue", id: next, date: "2026-12-06" });
    expect((await invoiceById(next))).toMatchObject({ total: 48000, number: "DL-2026-002" });
  });

  it("refuses drafts, double voids, payments on a void invoice, and void dates before issue", async () => {
    const { client, id } = await issuedNovemberInvoice(ledger);
    await expect(ledger.execute({ type: "void", id, date: "2026-12-01", reason: "x" })).rejects.toThrow("before the issue date");
    await ledger.execute({ type: "void", id, date: "2026-12-06", reason: "x" });
    await expect(ledger.execute({ type: "void", id, date: "2026-12-06", reason: "x" })).rejects.toThrow("already void");
    await expect(ledger.execute({ type: "settlement", id, date: "2026-12-06", kind: "payment", amount: 100, note: "" })).rejects.toThrow("void");
    await expect(db.write((tx) => tx.run("INSERT INTO settlements(invoice_id, date, kind, amount, note) VALUES (?, '2026-12-06', 'payment', 1, '')", [id]))).rejects.toThrow("void");
    await ledger.execute({ type: "work", client, date: "2026-12-03", description: "A", minutes: 60, rate: 2400 });
    const draft = (await ledger.execute({ type: "invoice", client, start: "2026-12-01", end: "2026-12-31", due: "2027-01-14" })).invoices[0].id;
    await expect(ledger.execute({ type: "void", id: draft, date: "2026-12-06", reason: "x" })).rejects.toThrow("Discard a draft");
  });
});

describe("history", () => {
  it("records every successful change with its time and details, and nothing for a rejected one", async () => {
    const { id } = await issuedNovemberInvoice(ledger);
    await expect(ledger.execute({ type: "settlement", id, date: "2026-12-06", kind: "payment", amount: 99999, note: "" })).rejects.toThrow();
    const state = await ledger.execute({ type: "settlement", id, date: "2026-12-06", kind: "payment", amount: 100, note: "Bank" });
    expect(state.audit.map((a) => a.action)).toEqual(["settlement", "issue", "invoice", "work", "work", "work", "work", "client", "profile"]);
    expect(state.audit[0]).toMatchObject({ at: "2026-12-06T12:00:00.000Z" });
    expect(JSON.parse(state.audit[0].detail)).toMatchObject({ id, amount: 100, kind: "payment" });
  });
});
