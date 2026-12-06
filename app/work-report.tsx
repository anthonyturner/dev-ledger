"use client";

import { useState } from "react";
import { invoiceLabel, money, workLabel, type State } from "../lib/model";
import { periodRange } from "../lib/domain/period";
import { formatHours, workReport } from "../lib/domain/work-report";
import { Field } from "./components";
import { deliverPdf, usePdf } from "./print";

/** A printable work log report for a client (or all clients) and a date range. */
export function WorkReport({ state, today, close }: { state: State; today: string; close: () => void }) {
  const [month] = useState(() => periodRange("Month", today));
  const [client, setClient] = useState(state.clients.length === 1 ? String(state.clients[0].id) : "");
  const [from, setFrom] = useState(month[0]);
  const [through, setThrough] = useState(month[1]);
  const selected = state.clients.find((item) => String(item.id) === client) ?? null;
  const report = workReport(state.work, { client: selected?.id ?? null, from, through: through < from ? from : through });
  const clientName = (id: number) => state.clients.find((item) => item.id === id)?.name ?? "";
  const invoiceOf = (id: number | null) => {
    if (id === null) return "Unbilled";
    return invoiceLabel(state.invoices.find((invoice) => invoice.id === id) ?? { id, number: null });
  };
  const pdf = usePdf();
  const filter = { client: selected?.id ?? null, from, through: through < from ? from : through };
  const preset = (mode: "Week" | "Month") => { const [a, b] = periodRange(mode, today); setFrom(a); setThrough(b); };

  return <>
    <div className="detail-tools">
      <div className="actions"><button className="secondary" onClick={close}>Back to work log</button>
        <button disabled={!pdf} onClick={() => pdf && deliverPdf(pdf.workReportPdf(state, filter, today), `Work log - ${selected?.name ?? "All clients"} - ${filter.from} to ${filter.through}`)}>Save PDF</button></div>
      <div className="fields">
        <Field label="Client"><select value={client} onChange={(event) => setClient(event.target.value)}><option value="">All clients</option>{state.clients.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
        <Field label="From"><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} required /></Field>
        <Field label="Through"><input type="date" value={through} min={from} onChange={(event) => setThrough(event.target.value)} required /></Field>
      </div>
      <div className="actions"><button type="button" className="text-button" onClick={() => preset("Week")}>This week</button><button type="button" className="text-button" onClick={() => preset("Month")}>This month</button>
        <button type="button" className="text-button" onClick={() => { const dates = state.work.map((w) => w.date).sort(); if (dates.length) { setFrom(dates[0]); setThrough(dates[dates.length - 1]); } }}>All work</button></div>
      <p className="hint">On iPhone, Save PDF opens the share sheet: choose Save to Files, Print or Mail. On a computer it downloads the PDF.</p>
    </div>
    <article className="invoice-document print-doc">
      <div className="invoice-head">
        <div><p className="overline">Work log</p><h2>{selected?.name ?? "All clients"}</h2>{selected?.email && <p>{selected.email}</p>}</div>
        <div><strong>Prepared by</strong><p>{state.profile.name || "—"}{state.profile.email && <><br />{state.profile.email}</>}</p><p>Report date {today}</p></div>
      </div>
      <p className="period">Work from {from} through {through}<span>{report.totals.entries} {report.totals.entries === 1 ? "entry" : "entries"}</span></p>

      <dl className="statement-summary">
        <div><dt>Hours worked</dt><dd>{formatHours(report.totals.minutes)}</dd></div>
        <div><dt>Already invoiced</dt><dd>{money(report.totals.billed)}</dd></div>
        <div><dt>Not invoiced yet</dt><dd>{money(report.totals.unbilled)}</dd></div>
        <div className="strong"><dt>Total value of work</dt><dd>{money(report.totals.amount)}</dd></div>
      </dl>

      {report.byJobType.length > 0 && <>
        <h3 className="doc-section">By job type</h3>
        <div className="table-scroll"><table className="doc-table"><thead><tr><th>Job type</th><th className="right">Entries</th><th className="right">Hours</th><th className="right">Amount</th></tr></thead><tbody>
          {report.byJobType.map((row) => <tr key={row.name}><td>{row.name}</td><td className="right">{row.entries}</td><td className="right">{formatHours(row.minutes)}</td><td className="right">{money(row.amount)}</td></tr>)}
        </tbody></table></div>
      </>}

      <h3 className="doc-section">Entries</h3>
      {report.lines.length ? <div className="table-scroll"><table className="doc-table"><thead><tr><th>Date</th><th>Work</th><th className="right">Hours</th><th className="right">Rate</th><th className="right">Amount</th><th>Invoice</th></tr></thead><tbody>
        {report.lines.map((item) => <tr key={item.id}>
          <td className="nowrap">{item.date}</td>
          <td>{workLabel(item)}{!selected && <small>{clientName(item.client_id)}</small>}</td>
          <td className="right">{item.minutes ? formatHours(item.minutes) : "Fixed"}</td>
          <td className="right">{item.minutes ? money(item.rate) : ""}</td>
          <td className="right">{money(item.amount)}</td>
          <td className="nowrap">{invoiceOf(item.invoice_id)}</td>
        </tr>)}
      </tbody></table></div> : <p className="doc-empty">No work logged in this range.</p>}
    </article>
  </>;
}
