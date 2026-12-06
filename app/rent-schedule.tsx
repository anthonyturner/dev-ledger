"use client";

import { useState, type FormEvent } from "react";
import { money, type State } from "../lib/model";
import { totals, type RentLine } from "../lib/domain/rent";
import { Amount, ClientSelect, Empty, Field, cents, type Act } from "./components";
import { RentStatement } from "./rent-statement";

const labels: Record<RentLine["kind"], string> = { opening: "Opening balance", charge: "Rent charge", payment: "Payment", credit: "Rent credit from work" };

/** Rent owed to one person: opening balance, charges, payments, and credits recorded on invoices. */
export function RentSchedule({ state, today, act }: { state: State; today: string; act: Act }) {
  const withEntries = state.clients.find((client) => state.rentSchedule.some((line) => line.client_id === client.id));
  const [client, setClient] = useState(String(withEntries?.id ?? state.clients[0]?.id ?? ""));
  const [kind, setKind] = useState("payment");
  const [reversing, setReversing] = useState<number | null>(null);
  const [printing, setPrinting] = useState(false);
  if (!state.clients.length) return <Empty>Add the person you pay rent to under Clients first.</Empty>;
  const lines = state.rentSchedule.filter((line) => String(line.client_id) === client);
  const sum = totals(lines);
  const hasOpening = lines.some((line) => line.kind === "opening" && line.state !== "reversed");
  const invoiceNumber = (line: RentLine) => line.invoice_number ?? "Draft " + line.invoice_id;

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = event.currentTarget;
    const form = new FormData(target);
    if (await act({ type: "rent", kind, client: Number(client), date: form.get("date"), amount: cents(form, "amount"), note: form.get("note"), paid: form.get("paid") === "yes" })) target.reset();
  }
  async function reverse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (await act({ type: "rent-reverse", id: reversing, date: form.get("date"), reason: form.get("reason") })) setReversing(null);
  }
  function markPaid(event: FormEvent<HTMLFormElement>, id: number) {
    event.preventDefault();
    void act({ type: "rent-paid", id, date: new FormData(event.currentTarget).get("date") });
  }

  const selected = state.clients.find((item) => String(item.id) === client);
  if (printing && selected) return <RentStatement client={selected} lines={lines} profile={state.profile} today={today} close={() => setPrinting(false)} />;

  return <>
    <div className="rent-toolbar">
      <div className="fields"><Field label="Rent paid to"><ClientSelect clients={state.clients} value={client} onChange={setClient} /></Field></div>
      <button type="button" className="secondary" disabled={!selected} onClick={() => setPrinting(true)}>Print / save PDF</button>
    </div>
    <div className="metrics">
      <article><span>Opening balance</span><strong>{money(sum.opening)}</strong></article>
      <article><span>Charges</span><strong>{money(sum.charges)}</strong></article>
      <article><span>Paid in cash</span><strong>{money(sum.paid)}</strong></article>
      <article><span>Covered by work credits</span><strong>{money(sum.credits)}</strong></article>
      <article><span>Balance today</span><strong>{money(sum.balance)}</strong></article>
      <article><span>After planned payments</span><strong>{money(sum.projected)}</strong></article>
    </div>
    <form className="editor" onSubmit={add}>
      <h2>Add to the schedule</h2>
      <div className="fields">
        <Field label="Entry"><select value={kind} onChange={(event) => setKind(event.target.value)}>
          <option value="payment">Payment you make</option>
          <option value="charge">Rent charge (amount due)</option>
          {!hasOpening && <option value="opening">Opening balance</option>}
        </select></Field>
        <Field label="Date"><input type="date" name="date" defaultValue={today} required /></Field>
        <Field label="Amount (USD)"><Amount name="amount" /></Field>
        {kind === "payment" && <Field label="Status"><select name="paid"><option value="no">Planned</option><option value="yes">Paid</option></select></Field>}
        <Field label="Note"><input name="note" maxLength={500} /></Field>
      </div>
      <button type="submit">Add</button>
      <p className="hint">Rent credits for your work are recorded on the invoice and appear here automatically.</p>
    </form>
    {reversing !== null && <form className="editor" onSubmit={reverse}>
      <h2>Reverse this rent entry</h2>
      <div className="fields">
        <Field label="Date"><input name="date" type="date" defaultValue={today} required /></Field>
        <Field label="Reason (kept in the history)"><input name="reason" maxLength={500} required /></Field>
      </div>
      <div className="actions"><button type="submit" className="warning">Confirm</button><button type="button" className="secondary" onClick={() => setReversing(null)}>Cancel</button></div>
    </form>}
    <section className="panel"><h2>Schedule</h2>{lines.length ? <div className="table-scroll"><table className="rent-table">
      <thead><tr><th>Date</th><th>Entry</th><th>Status</th><th className="right">Amount</th><th className="right">Balance</th><th><span className="sr-only">Actions</span></th></tr></thead>
      <tbody>{lines.map((line) => <tr key={line.key} className={line.state === "reversed" ? "reversed" : undefined}>
        <td className="rent-date">{line.date}</td>
        <td className="rent-entry"><span className="rent-kind">{labels[line.kind]}</span>{line.note && <small>{line.note}</small>}
          {line.kind === "credit" && <small>Linked to {invoiceNumber(line)}. Change it on the invoice.</small>}
          {line.state === "reversed" && <small>Reversed: {line.reversed_reason}</small>}</td>
        <td className="rent-status">{line.state === "planned" ? <form className="rent-confirm" onSubmit={(event) => markPaid(event, line.rent_id!)}><span className="rent-planned">Planned</span><input type="date" name="date" aria-label="Actual payment date" defaultValue={today} required /><button className="text-button">Mark paid</button></form>
          : line.state === "reversed" ? "Reversed" : line.kind === "payment" ? "Paid" : line.kind === "credit" ? "Credited" : "Owed"}</td>
        <td className="right rent-amount" data-label="Amount">{line.state === "reversed" ? <s>{money(line.amount)}</s> : (line.kind === "opening" || line.kind === "charge" ? "" : "−") + money(line.amount)}</td>
        <td className="right rent-balance" data-label={line.state === "planned" ? "Projected" : "Balance"}>{line.state === "planned" ? <>{money(line.projected)}<small>projected</small></> : money(line.balance)}</td>
        <td className="rent-action">{line.rent_id !== null && line.state !== "reversed" && reversing === null && <button type="button" className="text-button" onClick={() => setReversing(line.rent_id)}>Reverse</button>}</td>
      </tr>)}</tbody>
    </table></div> : <Empty>Add an opening balance or a rent charge to start the schedule.</Empty>}</section>
  </>;
}
