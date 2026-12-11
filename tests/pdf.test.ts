import { describe, expect, it } from "vitest";
import { invoicePdf, rentStatementPdf, workReportPdf } from "../lib/pdf/documents";
import { pdfText } from "../lib/pdf/layout";
import { issuedNovemberInvoice, makeLedger } from "./helpers";

const text = (pdf: { toArrayBuffer(): ArrayBuffer }) => Buffer.from(pdf.toArrayBuffer()).toString("latin1");

describe("PDF documents", () => {
  it("keeps text inside the built-in font's character set", () => {
    expect(pdfText("−$400.00 · it’s “done” → next")).toBe("-$400.00 · it's \"done\" ? next");
  });

  it("builds an invoice, a rent statement and a work log as real PDFs", async () => {
    const { ledger, dispose } = await makeLedger();
    try {
      const { client, id } = await issuedNovemberInvoice(ledger);
      await ledger.execute({ type: "settlement", id, date: "2026-12-03", kind: "rent", amount: 20000, note: "December rent" });
      await ledger.execute({ type: "rent", kind: "opening", client, date: "2026-11-01", amount: 80000, note: "Carried over", paid: false });
      const state = await ledger.execute({ type: "rent", kind: "payment", client, date: "2026-12-11", amount: 40000, note: "Friday", paid: false });
      const invoice = state.invoices[0];

      const inv = text(invoicePdf(invoice, state.work.filter((w) => w.invoice_id === id), state.settlements));
      expect(inv.startsWith("%PDF-")).toBe(true);
      for (const expected of ["DL-2026-001", "Sample Client", "$480.00", "Rent credit", "$280.00", "Page 1 of 1"]) expect(inv).toContain(expected);

      const lines = state.rentSchedule.filter((line) => line.client_id === client);
      const rent = text(rentStatementPdf(state.clients[0], lines, state.profile, "2026-12-06"));
      for (const expected of ["RENT STATEMENT", "Balance today", "$600.00", "UPCOMING PAYMENTS", "Friday", "Upcoming", "$200.00"]) expect(rent).toContain(expected);

      const work = text(workReportPdf(state, { client, from: "2026-11-01", through: "2026-11-30" }, "2026-12-06"));
      for (const expected of ["WORK LOG", "20.00", "Already invoiced", "Site work", "DL-2026-001"]) expect(work).toContain(expected);
    } finally { await dispose(); }
  });
});
