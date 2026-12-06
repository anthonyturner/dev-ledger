"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Amount, ClientSelect, Empty, Field, cents, type Act } from "./components";
import { RentSchedule } from "./rent-schedule";
import { totals as rentTotals } from "../lib/domain/rent";
import { periodRange, type PeriodMode } from "../lib/domain/period";
import { BUILT_IN_JOB_TYPES, balanceOf, invoiceLabel, kinds, money, status, workLabel, type Client, type Invoice, type JobType, type Settlement, type State, type Work } from "../lib/model";
import { JobTypeSettings } from "./job-types";
import { deliverPdf, usePdf } from "./print";
import { WorkReport } from "./work-report";

function localDate(value = new Date()) {
  const pad = (part: number) => String(part).padStart(2, "0");
  return [value.getFullYear(), pad(value.getMonth() + 1), pad(value.getDate())].join("-");
}


function csv(value: unknown) {
  const cell = String(value ?? "");
  const safe = /^[\t\r\n]|^\s*[=+\-@]/.test(cell) ? "'" + cell : cell;
  return '"' + safe.replaceAll('"', '""') + '"';
}

function exportInvoices(state: State, today: string) {
  const columns = ["Invoice", "Client", "From", "Through", "Issued", "Due", "Status", "Total USD", "Payments USD", "Rent credits USD", "Vehicle credits USD", "Other credits USD", "Balance USD"];
  const usd = (cents: number) => (cents / 100).toFixed(2);
  const rows = state.invoices.map((invoice) => {
    const subtotal = (kind: string) => state.settlements.filter((item) => item.invoice_id === invoice.id && item.kind === kind && !item.reversed_date).reduce((sum, item) => sum + item.amount, 0);
    return [invoiceLabel(invoice), invoice.client_name, invoice.start, invoice.end, invoice.issued, invoice.due, status(invoice, today), usd(invoice.total), ...Object.keys(kinds).map((kind) => usd(subtotal(kind))), usd(balanceOf(invoice))];
  });
  const url = URL.createObjectURL(new Blob([[columns, ...rows].map((row) => row.map(csv).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "invoice-desk-invoices.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ClientForm({ client, act, close }: { client?: Client; act: Act; close: () => void }) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (await act({ type: "client", id: client?.id, name: form.get("name"), email: form.get("email"), rate: cents(form, "rate") })) close();
  }
  return <form onSubmit={submit} className="editor">
    <h2>{client ? "Edit client" : "New client"}</h2>
    <div className="fields">
      <Field label="Client name"><input name="name" defaultValue={client?.name} maxLength={500} required /></Field>
      <Field label="Billing email"><input name="email" type="email" defaultValue={client?.email} maxLength={500} /></Field>
      <Field label="Default hourly rate (USD)"><Amount name="rate" min="0" initial={client?.rate ?? 0} /></Field>
    </div>
    <div className="actions"><button type="submit">Save client</button><button type="button" className="secondary" onClick={close}>Cancel</button></div>
  </form>;
}

const NEW_JOB_TYPE = "__new__";

function WorkForm({ entry, clients, jobTypes, today, act, close }: { entry?: Work; clients: Client[]; jobTypes: JobType[]; today: string; act: Act; close: () => void }) {
  const [jobType, setJobType] = useState(entry?.job_type ?? "");
  const known = [...BUILT_IN_JOB_TYPES, ...jobTypes.map((item) => item.name)];
  const [client, setClient] = useState(entry ? String(entry.client_id) : clients.length === 1 ? String(clients[0].id) : "");
  const [fixed, setFixed] = useState(Boolean(entry && entry.minutes === 0));
  const [rate, setRate] = useState(entry?.rate ?? clients.find((item) => String(item.id) === client)?.rate);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const chosen = jobType === NEW_JOB_TYPE ? form.get("newJobType") : jobType;
    if (await act({ type: "work", id: entry?.id, client: Number(client), date: form.get("date"), jobType: chosen, description: form.get("description"), fixed, minutes: Math.round(Number(form.get("hours")) * 60), rate: cents(form, "rate"), amount: cents(form, "amount") })) close();
  }
  return <form className="editor" onSubmit={submit}>
    <h2>{entry ? "Edit work" : "Log work"}</h2>
    <div className="fields">
      <Field label="Client"><ClientSelect clients={clients} value={client} onChange={(value) => { setClient(value); setRate(clients.find((item) => String(item.id) === value)?.rate); }} /></Field>
      <Field label="Work date"><input name="date" type="date" defaultValue={entry?.date ?? today} required /></Field>
      <Field label="Billing method"><select value={fixed ? "fixed" : "hourly"} onChange={(event) => setFixed(event.target.value === "fixed")}><option value="hourly">Hourly</option><option value="fixed">Fixed fee</option></select></Field>
      <Field label="Job type"><select value={jobType} onChange={(event) => setJobType(event.target.value)}>
        <option value="">No job type</option>
        <optgroup label="Built-in">{BUILT_IN_JOB_TYPES.map((name) => <option key={name} value={name}>{name}</option>)}</optgroup>
        {jobTypes.length > 0 && <optgroup label="Your job types">{jobTypes.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}</optgroup>}
        {entry?.job_type && !known.includes(entry.job_type) && <option value={entry.job_type}>{entry.job_type}</option>}
        <option value={NEW_JOB_TYPE}>New job type…</option>
      </select></Field>
      {jobType === NEW_JOB_TYPE && <Field label="New job type name"><input name="newJobType" maxLength={80} required autoFocus /></Field>}
      <Field label={jobType ? "Description (optional)" : "Description"}><input name="description" defaultValue={entry?.description} maxLength={500} required={!jobType} placeholder={jobType ? "Details, if you want them on the invoice" : undefined} /></Field>
      {fixed ? <Field label="Fixed fee (USD)"><Amount name="amount" initial={entry?.minutes === 0 ? entry.amount : undefined} /></Field> : <>
        <Field label="Hours worked"><input name="hours" type="number" min="0.02" max="24" step="0.01" inputMode="decimal" defaultValue={entry?.minutes ? hours(entry.minutes) : undefined} required /></Field>
        <Field label="Hourly rate (USD)"><Amount key={client} name="rate" initial={rate} /></Field>
      </>}
    </div>
    <div className="actions"><button type="submit">Save work</button><button type="button" className="secondary" onClick={close}>Cancel</button></div>
  </form>;
}

function InvoiceForm({ state, today, act, close }: { state: State; today: string; act: Act; close: () => void }) {
  const [mode, setMode] = useState<PeriodMode>("Month");
  const [client, setClient] = useState(state.clients.length === 1 ? String(state.clients[0].id) : "");
  const [anchor, setAnchor] = useState(today);
  const [start, end] = periodRange(mode, anchor || today);
  const matching = state.work.filter((item) => String(item.client_id) === client && !item.invoice_id && item.date >= start && item.date <= end);
  const total = matching.reduce((sum, item) => sum + item.amount, 0);
  const due = new Date(end + "T12:00:00");
  due.setDate(due.getDate() + 14);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (await act({ type: "invoice", client: Number(client), start, end, due: form.get("due") })) close();
  }
  return <form className="editor" onSubmit={submit}>
    <h2>Create invoice</h2>
    <div className="fields">
      <Field label="Client"><ClientSelect clients={state.clients} value={client} onChange={setClient} /></Field>
      <div className="field"><span>Billing period</span><div className="segmented" role="group" aria-label="Billing period">{(["Day", "Week", "Month"] as const).map((item) => <button type="button" key={item} aria-pressed={item === mode} onClick={() => setMode(item)}>{item}</button>)}</div></div>
      <Field label="Date in the billing period"><input type="date" value={anchor} onChange={(event) => setAnchor(event.target.value)} required /></Field>
      <Field label="Due date"><input key={end} name="due" type="date" min={end} defaultValue={localDate(due)} required /></Field>
    </div>
    <p className="period">{start} to {end} <span>{matching.length} unbilled {matching.length === 1 ? "entry" : "entries"} · {money(total)}</span></p>
    <div className="actions"><button type="submit" disabled={!matching.length}>Create draft</button><button type="button" className="secondary" onClick={close}>Cancel</button></div>
  </form>;
}

const hours = (minutes: number) => (minutes / 60).toFixed(2);

function StatusPill({ invoice, today }: { invoice: Invoice; today: string }) {
  const label = status(invoice, today);
  const tone = { Paid: "paid", "Partially paid": "partial", Unpaid: "unpaid", Overdue: "overdue", Draft: "draft", Void: "void" }[label] ?? "";
  return <span className={"pill " + tone}>{label}</span>;
}

function Receipt({ item, canReverse, reverse }: { item: Settlement; canReverse: boolean; reverse: () => void }) {
  return <div className={item.reversed_date ? "reversed" : undefined}>
    <dt>{kinds[item.kind]} · {item.date}{item.note && <small>{item.note}</small>}
      {item.reversed_date && <small>Reversed {item.reversed_date}: {item.reversed_reason}</small>}
      {canReverse && <button type="button" className="text-button detail-tools" onClick={reverse}>Reverse</button>}</dt>
    <dd>{item.reversed_date ? <s>−{money(item.amount)}</s> : "−" + money(item.amount)}</dd>
  </div>;
}

function CorrectionForm({ title, today, disabled, submit, cancel }: { title: string; today: string; disabled?: boolean; submit: (event: FormEvent<HTMLFormElement>) => void; cancel: () => void }) {
  return <form className="editor detail-tools" onSubmit={submit}>
    <h2>{title}</h2>
    {!disabled && <div className="fields">
      <Field label="Date"><input name="date" type="date" defaultValue={today} required /></Field>
      <Field label="Reason (kept in the history)"><input name="reason" maxLength={500} required /></Field>
    </div>}
    <div className="actions">{!disabled && <button type="submit" className="warning">Confirm</button>}<button type="button" className="secondary" onClick={cancel}>Cancel</button></div>
  </form>;
}

function InvoiceDetail({ state, invoice, today, act, close }: { state: State; invoice: Invoice; today: string; act: Act; close: () => void }) {
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [reversing, setReversing] = useState<number | null>(null);
  const items = state.work.filter((item) => item.invoice_id === invoice.id).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  const receipts = state.settlements.filter((item) => item.invoice_id === invoice.id);
  const balance = balanceOf(invoice);
  async function correct(event: FormEvent<HTMLFormElement>, data: Record<string, unknown>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (await act({ ...data, date: form.get("date"), reason: form.get("reason") })) { setVoiding(false); setReversing(null); }
  }
  const voidLines: Work[] = invoice.voided && invoice.void_lines ? JSON.parse(invoice.void_lines) : [];
  const pdf = usePdf();
  async function settle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = event.currentTarget;
    const form = new FormData(target);
    if (await act({ type: "settlement", id: invoice.id, date: form.get("date"), kind: form.get("kind"), amount: cents(form, "amount"), note: form.get("note") })) target.reset();
  }
  return <>
    <div className="detail-tools actions">
      <button className="secondary" onClick={close}>Back to invoices</button>
      <button className="secondary" disabled={!pdf} onClick={() => pdf && deliverPdf(pdf.invoicePdf(invoice, invoice.voided ? voidLines : items, receipts), `Invoice ${invoiceLabel(invoice)} - ${invoice.client_name}`)}>Save PDF</button>
      {!invoice.issued && <button onClick={() => act({ type: "issue", id: invoice.id, date: today })}>Mark issued</button>}
      {!invoice.issued && !confirmDiscard && <button className="secondary" onClick={() => setConfirmDiscard(true)}>Discard draft</button>}
      {confirmDiscard && !invoice.issued && <button className="warning" onClick={async () => { if (await act({ type: "discard", id: invoice.id })) close(); }}>Confirm discard</button>}
      {invoice.issued && !invoice.voided && !voiding && <button className="warning" onClick={() => setVoiding(true)}>Void invoice</button>}
    </div>
    {voiding && <CorrectionForm title={invoice.settled ? "Reverse this invoice's payments and credits before voiding it." : "Void " + invoiceLabel(invoice)} today={today} disabled={invoice.settled > 0} submit={(event) => correct(event, { type: "void", id: invoice.id })} cancel={() => setVoiding(false)} />}
    <article className="invoice-document">
      <div className="invoice-head">
        <div><p className="overline">{invoice.voided ? "Void invoice" : invoice.issued ? "Invoice" : "Draft invoice"}</p><h2>{invoiceLabel(invoice)}</h2>{invoice.voided && <p className="void-note">Void since {invoice.voided}: {invoice.void_reason}</p>}<p>{invoice.seller_name}<br />{invoice.seller_email}</p></div>
        <div><strong>Bill to</strong><p>{invoice.client_name}<br />{invoice.client_email}</p><p>{invoice.issued && <>Issued {invoice.issued}<br /></>}Due {invoice.due}</p></div>
      </div>
      <p className="period">Work from {invoice.start} to {invoice.end}</p>
      <div className="table-scroll"><table><thead><tr><th>Date</th><th>Description</th><th className="right">Hours</th><th className="right">Rate</th><th className="right">Amount</th></tr></thead><tbody>
        {(invoice.voided ? voidLines : items).map((item) => <tr key={item.id}><td>{item.date}</td><td>{workLabel(item)}</td><td className="right">{item.minutes ? hours(item.minutes) : "Fixed fee"}</td><td className="right">{item.minutes ? money(item.rate) : ""}</td><td className="right">{money(item.amount)}</td></tr>)}
      </tbody></table></div>
      <dl className="totals"><div><dt>Invoice total</dt><dd>{money(invoice.total)}</dd></div>
        {receipts.map((item) => <Receipt key={item.id} item={item} canReverse={!invoice.voided && !item.reversed_date && reversing === null} reverse={() => setReversing(item.id)} />)}
        <div className="balance"><dt>Balance due</dt><dd>{money(balance)}</dd></div>
      </dl>
    </article>
    {reversing !== null && <CorrectionForm title="Reverse this payment or credit" today={today} submit={(event) => correct(event, { type: "reverse", id: reversing })} cancel={() => setReversing(null)} />}
    {invoice.issued && !invoice.voided && balance > 0 && <form className="editor detail-tools" onSubmit={settle}>
      <h2>Record payment or credit</h2>
      <div className="fields">
        <Field label="Type"><select name="kind">{Object.entries(kinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field>
        <Field label="Date"><input name="date" type="date" defaultValue={today} required /></Field>
        <Field label="Amount (USD)"><Amount name="amount" /></Field>
        <Field label="Reference or credit reason"><input name="note" maxLength={500} placeholder="Required for credits" /></Field>
      </div>
      <button type="submit">Record</button>
    </form>}
  </>;
}

const views = ["Overview", "Work log", "Invoices", "Clients", "Rent schedule", "History", "Settings"] as const;
type View = typeof views[number];
const subtitles: Record<View, string> = {
  Overview: "Track your hours, invoices, and outstanding balances.",
  "Work log": "Record hourly work and fixed-fee jobs as you go.",
  Invoices: "Bill by the day, week, or month and track what’s settled.",
  Clients: "Save billing details and default hourly rates.",
  "Rent schedule": "What you owe in rent, kept separate from invoice income.",
  History: "Every change, in order. Nothing here can be edited or deleted.",
  Settings: "Manage the details printed on new invoices.",
};

export default function Page() {
  const [state, setState] = useState<State | null>(null);
  const [view, setView] = useState<View>("Overview");
  const [clientEdit, setClientEdit] = useState<Client | "new" | null>(null);
  const [workEdit, setWorkEdit] = useState<Work | "new" | null>(null);
  const [workReport, setWorkReport] = useState(false);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [today, setToday] = useState("");
  useEffect(() => {
    setToday(localDate());
    fetch("/api/ledger", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) throw new Error(((await response.json().catch(() => null)) as { error?: string } | null)?.error ?? "The invoice database could not be opened.");
      setState(await response.json() as State);
    }).catch((reason: Error) => setError(reason.message));
  }, []);
  const act: Act = async (data) => {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/ledger", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setState(result as State);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The change could not be saved.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  function go(next: View) {
    setView(next); setSelected(null); setCreating(false); setClientEdit(null); setWorkEdit(null); setWorkReport(false); setError("");
  }
  function open(invoice: Invoice) { go("Invoices"); setSelected(invoice.id); }
  const outstanding = state?.invoices.filter((item) => item.issued).reduce((sum, item) => sum + balanceOf(item), 0) ?? 0;
  const unbilled = state?.work.filter((item) => !item.invoice_id).reduce((sum, item) => sum + item.amount, 0) ?? 0;
  const selectedInvoice = state?.invoices.find((item) => item.id === selected);
  const clientName = (id: number) => state?.clients.find((item) => item.id === id)?.name ?? "";
  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (await act({ type: "profile", name: form.get("name"), email: form.get("email") })) go("Overview");
  }

  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><rect x="1" y="1" width="26" height="26" rx="7" fill="none" stroke="#7aa2ff" strokeWidth="1.5" /><path d="M8 18V10M12 18v-5M16 18v-8M20 18v-3" stroke="#7aa2ff" strokeWidth="1.8" strokeLinecap="round" /></svg><span>Dev Ledger</span></div>
      <nav aria-label="Dev Ledger">{views.map((item) => <button key={item} className={item === view ? "active" : ""} aria-current={item === view ? "page" : undefined} onClick={() => go(item)}>{item}</button>)}</nav>
      <p className="local-label">Private · this PC and your Tailscale devices</p>
    </aside>
    <main className={selectedInvoice ? "content printing" : "content"}>
      <header className="heading"><div><h1>{view}</h1><p>{subtitles[view]}</p></div>
        {state && view === "Clients" && !clientEdit && <button onClick={() => setClientEdit("new")}>Add client</button>}
        {state && view === "Work log" && state.clients.length > 0 && !workEdit && !workReport && <div className="actions">
          {state.work.length > 0 && <button className="secondary" onClick={() => setWorkReport(true)}>Work log PDF</button>}
          <button onClick={() => setWorkEdit("new")}>Log work</button>
        </div>}
        {state && view === "Invoices" && !selectedInvoice && !creating && <div className="actions">
          {state.invoices.length > 0 && <button className="secondary" onClick={() => exportInvoices(state, today)}>Export CSV</button>}
          {state.clients.length > 0 && <button onClick={() => setCreating(true)}>Create invoice</button>}
        </div>}
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {!state && !error && <p role="status">Opening your invoice records…</p>}
      {state && <fieldset className="workspace" disabled={busy} aria-busy={busy}>
        {view === "Overview" && <>
          <div className="metrics">
            <article><span>Outstanding invoices</span><strong>{money(outstanding)}</strong></article>
            <article><span>Unbilled work</span><strong>{money(unbilled)}</strong></article>
            <article><span>Rent balance you owe</span><strong>{money(rentTotals(state.rentSchedule).balance)}</strong></article>
          </div>
          {!state.profile.name && <section className="setup"><div><h2>Set up your billing details</h2><p>Add the name you want clients to see on invoices.</p></div><button onClick={() => go("Settings")}>Open settings</button></section>}
          <section className="panel"><h2>Recent invoices</h2>{state.invoices.length ? <div className="record-list">{state.invoices.slice(0, 5).map((item) => <button key={item.id} className="record" onClick={() => open(item)}><span><strong>{item.client_name}</strong><small className="mono">{invoiceLabel(item)}</small></span><span><StatusPill invoice={item} today={today} /><strong>{money(balanceOf(item))}</strong></span></button>)}</div> : <Empty>Invoices will appear here once you create one.</Empty>}</section>
        </>}
        {view === "Clients" && <>
          {clientEdit && <ClientForm key={clientEdit === "new" ? "new" : clientEdit.id} client={clientEdit === "new" ? undefined : clientEdit} act={act} close={() => setClientEdit(null)} />}
          <section className="panel"><h2>Clients</h2>{state.clients.length ? <div className="record-list">{state.clients.map((item) => <button className="record" key={item.id} onClick={() => setClientEdit(item)}><span><strong>{item.name}</strong>{item.email && <small>{item.email}</small>}</span><span>{money(item.rate)}/h · Edit</span></button>)}</div> : <Empty>Add a client to start tracking work.</Empty>}</section>
        </>}
        {view === "Work log" && (workReport ? <WorkReport state={state} today={today} close={() => setWorkReport(false)} /> : <>
          {workEdit && <WorkForm key={workEdit === "new" ? "new" : workEdit.id} entry={workEdit === "new" ? undefined : workEdit} clients={state.clients} jobTypes={state.jobTypes} today={today} act={act} close={() => setWorkEdit(null)} />}
          <section className="panel"><h2>Work entries</h2>{state.work.length ? <div className="table-scroll"><table className="work-table"><thead><tr><th>Date</th><th>Work</th><th className="right">Hours · rate</th><th className="right">Amount</th><th>Invoice</th></tr></thead><tbody>{state.work.map((item) => <tr key={item.id}>
            <td className="work-date">{item.date}</td><td className="work-what">{item.job_type && <span className="job-tag">{item.job_type}</span>}{item.description && <span className="work-description">{item.description}</span>}<small>{clientName(item.client_id)}</small></td><td className="right work-time">{item.minutes ? hours(item.minutes) + " h · " + money(item.rate) : "Fixed fee"}</td><td className="right work-amount">{money(item.amount)}</td><td className="work-action">{item.invoice_id ? invoiceLabel(state.invoices.find((invoice) => invoice.id === item.invoice_id) ?? { id: item.invoice_id, number: null }) : <button className="text-button" onClick={() => setWorkEdit(item)}>Edit</button>}</td>
          </tr>)}</tbody></table></div> : <Empty>{state.clients.length ? "No work logged yet." : "Add a client before you log work."}</Empty>}</section>
        </>)}
        {view === "Invoices" && (selectedInvoice ? <InvoiceDetail key={selectedInvoice.id} state={state} invoice={selectedInvoice} today={today} act={act} close={() => setSelected(null)} /> : <>
          {creating && <InvoiceForm state={state} today={today} act={act} close={() => setCreating(false)} />}
          <section className="panel"><h2>All invoices</h2>{state.invoices.length ? <div className="record-list">{state.invoices.map((item) => <button className="record" key={item.id} onClick={() => open(item)}><span><strong>{invoiceLabel(item)} · {item.client_name}</strong><small>Due {item.due}</small></span><span><StatusPill invoice={item} today={today} /><strong>{money(balanceOf(item))}</strong></span></button>)}</div> : <Empty>Log work, then create your first invoice.</Empty>}</section>
        </>)}
        {view === "Rent schedule" && <RentSchedule state={state} today={today} act={act} />}
        {view === "History" && <section className="panel"><h2>Change history</h2>{state.audit.length ? <div className="table-scroll"><table><thead><tr><th>When (UTC)</th><th>Action</th><th>Details</th></tr></thead><tbody>{state.audit.map((item) => <tr key={item.id}><td>{item.at.slice(0, 16).replace("T", " ")}</td><td>{item.action}</td><td><code>{item.detail}</code></td></tr>)}</tbody></table></div> : <Empty>Changes will be listed here.</Empty>}</section>}
        {view === "Settings" && <form className="editor" onSubmit={saveProfile}><h2>Sender details</h2><div className="fields">
          <Field label="Billing name"><input name="name" defaultValue={state.profile.name} maxLength={500} required /></Field>
          <Field label="Billing email"><input name="email" type="email" defaultValue={state.profile.email} maxLength={500} /></Field>
        </div><button type="submit">Save settings</button></form>}
        {view === "Settings" && <JobTypeSettings jobTypes={state.jobTypes} act={act} />}
      </fieldset>}
    </main>
  </div>;
}

