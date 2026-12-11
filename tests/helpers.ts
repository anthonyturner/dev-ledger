import { LedgerService } from "../lib/ledger/ledger-service";
import { makeDatabase } from "./db";

/** A ledger on a throwaway database (see makeDatabase). Call dispose() in afterEach. */
export async function makeLedger(now = () => new Date("2026-12-06T12:00:00Z")) {
  const { db, dispose } = await makeDatabase();
  const ledger = new LedgerService(db, undefined, now);
  return { db, ledger, dispose };
}

/** Worked example: 20 hours at $24 in November 2026, drafted and issued on Dec 2. Returns the invoice id. */
export async function issuedNovemberInvoice(ledger: LedgerService) {
  await ledger.execute({ type: "profile", name: "Sample Developer", email: "dev@example.test" });
  const client = (await ledger.execute({ type: "client", name: "Sample Client", email: "", rate: 2400 })).clients[0].id;
  for (const date of ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"]) {
    await ledger.execute({ type: "work", client, date, description: "Site work", minutes: 300, rate: 2400 });
  }
  const id = (await ledger.execute({ type: "invoice", client, start: "2026-11-01", end: "2026-11-30", due: "2026-12-14" })).invoices[0].id;
  await ledger.execute({ type: "issue", id, date: "2026-12-02" });
  return { client, id };
}
