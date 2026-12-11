import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { exportSnapshot, restoreSnapshot } from "../lib/backup/snapshot";
import { issuedNovemberInvoice, makeLedger } from "./helpers";

type Made = Awaited<ReturnType<typeof makeLedger>>;
let source: Made;
let target: Made;
beforeEach(async () => { source = await makeLedger(); target = await makeLedger(); });
afterEach(async () => { await source.dispose(); await target.dispose(); });

describe("backup and restore", () => {
  it("round-trips every record, including voids, reversals, rent and history", async () => {
    const { ledger } = source;
    const { client, id } = await issuedNovemberInvoice(ledger);
    const pay = (await ledger.execute({ type: "settlement", id, date: "2026-12-05", kind: "payment", amount: 5000, note: "Wrong" })).settlements[0].id;
    await ledger.execute({ type: "reverse", id: pay, date: "2026-12-06", reason: "Wrong invoice" });
    await ledger.execute({ type: "void", id, date: "2026-12-06", reason: "Wrong rate" });
    const next = (await ledger.execute({ type: "invoice", client, start: "2026-11-01", end: "2026-11-30", due: "2026-12-20" })).invoices[0].id;
    await ledger.execute({ type: "issue", id: next, date: "2026-12-06" });
    await ledger.execute({ type: "settlement", id: next, date: "2026-12-06", kind: "rent", amount: 20000, note: "Rent credit" });
    await ledger.execute({ type: "rent", kind: "charge", client, date: "2026-12-01", amount: 100000, note: "" });
    const before = await ledger.execute({ type: "rent", client, date: "2026-12-11", amount: 40000, note: "Friday", paid: false });

    const snapshot = JSON.parse(JSON.stringify(await exportSnapshot(source.db)));
    await restoreSnapshot(target.db, snapshot);
    const after = await target.ledger.readState();
    expect(after).toEqual(before);
  });

  it("refuses to restore over existing records or across schema versions", async () => {
    await issuedNovemberInvoice(source.ledger);
    const snapshot = await exportSnapshot(source.db);
    await issuedNovemberInvoice(target.ledger);
    await expect(restoreSnapshot(target.db, snapshot)).rejects.toThrow("not empty");
    await expect(restoreSnapshot(target.db, { ...snapshot, schema: 1 })).rejects.toThrow("does not match");
  });
});
