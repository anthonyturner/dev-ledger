"use client";

import { money, type Client, type Profile } from "../lib/model";
import { statementOf, type RentLine } from "../lib/domain/rent";
import { printAs } from "./print";

const labels: Record<RentLine["kind"], string> = { opening: "Opening balance", charge: "Rent charge", payment: "Payment", credit: "Rent credit from work" };
const statusOf = (line: RentLine) => line.state === "reversed" ? "Reversed" : line.state === "planned" ? "Planned" : line.kind === "payment" ? "Paid" : line.kind === "credit" ? "Credited" : "Owed";
const signed = (line: RentLine) => (line.kind === "opening" || line.kind === "charge" ? "" : "−") + money(line.amount);
const less = (amount: number) => (amount ? "−" : "") + money(amount);
const detail = (line: RentLine) => [line.note, line.kind === "credit" ? `Invoice ${line.invoice_number ?? "draft " + line.invoice_id}` : "", line.state === "reversed" ? `Reversed: ${line.reversed_reason}` : ""].filter(Boolean).join(" · ");

/** A printable rent statement for one person: summary, date range, upcoming payments and the full schedule. */
export function RentStatement({ client, lines, profile, today, close }: { client: Client; lines: RentLine[]; profile: Profile; today: string; close: () => void }) {
  const { range, totals, upcoming, overdue } = statementOf(lines, today);
  const planned = [...overdue, ...upcoming];
  return <>
    <div className="detail-tools actions">
      <button className="secondary" onClick={close}>Back to rent schedule</button>
      <button onClick={() => printAs(`Rent statement - ${client.name} - ${today}`)}>Print / save PDF</button>
      <p className="hint">On iPhone: tap Print / save PDF, then Share in the print preview, then Save to Files.</p>
    </div>
    <article className="invoice-document print-doc">
      <div className="invoice-head">
        <div><p className="overline">Rent statement</p><h2>{client.name}</h2>{client.email && <p>{client.email}</p>}</div>
        <div><strong>Prepared by</strong><p>{profile.name || "—"}{profile.email && <><br />{profile.email}</>}</p><p>Statement date {today}</p></div>
      </div>
      <p className="period">{range ? <>Entries from {range.from} through {range.through}</> : "No entries yet"}<span>{lines.length} {lines.length === 1 ? "entry" : "entries"}</span></p>

      <dl className="statement-summary">
        <div><dt>Opening balance</dt><dd>{money(totals.opening)}</dd></div>
        <div><dt>Rent charges</dt><dd>{money(totals.charges)}</dd></div>
        <div><dt>Paid in cash</dt><dd>{less(totals.paid)}</dd></div>
        <div><dt>Covered by work credits</dt><dd>{less(totals.credits)}</dd></div>
        <div className="strong"><dt>Balance today</dt><dd>{money(totals.balance)}</dd></div>
        <div><dt>Planned payments</dt><dd>{less(totals.planned)}</dd></div>
        <div className="strong"><dt>Balance after planned payments</dt><dd>{money(totals.projected)}</dd></div>
      </dl>

      <h3 className="doc-section">Upcoming payments</h3>
      {planned.length ? <div className="table-scroll"><table className="doc-table"><thead><tr><th>Date</th><th>Note</th><th>When</th><th className="right">Amount</th><th className="right">Balance after</th></tr></thead><tbody>
        {planned.map((line) => <tr key={line.key}><td className="nowrap">{line.date}</td><td>{line.note || "—"}</td><td>{line.date < today ? "Past due" : line.date === today ? "Today" : "Upcoming"}</td><td className="right">{money(line.amount)}</td><td className="right">{money(line.projected)}</td></tr>)}
      </tbody></table></div> : <p className="doc-empty">No planned payments.</p>}

      <h3 className="doc-section">Full schedule</h3>
      {lines.length ? <div className="table-scroll"><table className="doc-table"><thead><tr><th>Date</th><th>Entry</th><th>Status</th><th className="right">Amount</th><th className="right">Balance</th></tr></thead><tbody>
        {lines.map((line) => <tr key={line.key} className={line.state === "reversed" ? "reversed" : undefined}>
          <td className="nowrap">{line.date}</td>
          <td>{labels[line.kind]}{detail(line) && <small>{detail(line)}</small>}</td>
          <td>{statusOf(line)}</td>
          <td className="right">{line.state === "reversed" ? <s>{money(line.amount)}</s> : signed(line)}</td>
          <td className="right">{line.state === "planned" ? <>{money(line.projected)}<small>projected</small></> : money(line.balance)}</td>
        </tr>)}
      </tbody></table></div> : <p className="doc-empty">No entries yet.</p>}
      <p className="doc-footnote">Balances are what you owe. Planned payments only change the projected balance until they're marked paid. Reversed entries are struck through and don&apos;t affect any balance.</p>
    </article>
  </>;
}
