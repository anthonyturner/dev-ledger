import { balanceOf, invoiceLabel, kinds, money, type Client, type Invoice, type Profile, type Settlement, type State, type Work } from "../domain/model";
import { workLabel } from "../domain/job-types";
import { RENT_LABELS, rentStatus, statementOf, type RentLine } from "../domain/rent";
import { formatHours, workReport, type WorkReportFilter } from "../domain/work-report";
import { PdfLayout } from "./layout";

const less = (amount: number) => (amount ? "-" : "") + money(amount);
const preparedBy = (profile: Profile) => [profile.name || "-", profile.email];

export function rentStatementPdf(client: Client, lines: RentLine[], profile: Profile, today: string): PdfLayout {
  const { range, totals, upcoming, overdue } = statementOf(lines, today);
  const pdf = new PdfLayout(`Rent statement - ${client.name} - ${today}`)
    .header("Rent statement", client.name, [client.email], "Prepared by", [...preparedBy(profile), `Statement date ${today}`])
    .period(range ? `Entries from ${range.from} through ${range.through}` : "No entries yet", `${lines.length} ${lines.length === 1 ? "entry" : "entries"}`)
    .summary([
      { label: "Opening balance", value: money(totals.opening) },
      { label: "Rent charges", value: money(totals.charges) },
      { label: "Paid in cash", value: less(totals.paid) },
      { label: "Covered by work credits", value: less(totals.credits) },
      { label: "Balance today", value: money(totals.balance), strong: true },
      { label: "Planned payments", value: less(totals.planned) },
      { label: "Balance after planned payments", value: money(totals.projected), strong: true },
    ]);
  pdf.section("Upcoming payments").table(
    [{ header: "Date", width: 70 }, { header: "Note" }, { header: "When", width: 65 }, { header: "Amount", align: "right", width: 75 }, { header: "Balance after", align: "right", width: 85 }],
    [...overdue, ...upcoming].map((line) => [line.date, line.note || "-", line.date < today ? "Past due" : line.date === today ? "Today" : "Upcoming", money(line.amount), money(line.projected)]),
    "No planned payments.",
  );
  pdf.section("Full schedule").table(
    [{ header: "Date", width: 70 }, { header: "Entry" }, { header: "Status", width: 65 }, { header: "Amount", align: "right", width: 75 }, { header: "Balance", align: "right", width: 85 }],
    lines.map((line) => {
      const detail = [line.note, line.kind === "credit" ? `Invoice ${line.invoice_number ?? "draft " + line.invoice_id}` : "", line.state === "reversed" ? `Reversed: ${line.reversed_reason}` : ""].filter(Boolean).join(" - ");
      const amount = line.state === "reversed" ? `(${money(line.amount)})` : (line.kind === "opening" || line.kind === "charge" ? "" : "-") + money(line.amount);
      return [line.date, [RENT_LABELS[line.kind], detail], rentStatus(line), amount, line.state === "planned" ? [money(line.projected), "projected"] : money(line.balance)];
    }),
    "No entries yet.",
  );
  return pdf.note("Balances are what you owe. Planned payments only change the projected balance until they're marked paid. Reversed entries are shown in brackets and don't affect any balance.", 8);
}

export function workReportPdf(state: State, filter: WorkReportFilter, today: string): PdfLayout {
  const client = state.clients.find((item) => item.id === filter.client) ?? null;
  const report = workReport(state.work, filter);
  const clientName = (id: number) => state.clients.find((item) => item.id === id)?.name ?? "";
  const invoiceOf = (id: number | null) => id === null ? "Unbilled" : invoiceLabel(state.invoices.find((invoice) => invoice.id === id) ?? { id, number: null });
  const pdf = new PdfLayout(`Work log - ${client?.name ?? "All clients"} - ${filter.from} to ${filter.through}`)
    .header("Work log", client?.name ?? "All clients", [client?.email ?? ""], "Prepared by", [...preparedBy(state.profile), `Report date ${today}`])
    .period(`Work from ${filter.from} through ${filter.through}`, `${report.totals.entries} ${report.totals.entries === 1 ? "entry" : "entries"}`)
    .summary([
      { label: "Hours worked", value: formatHours(report.totals.minutes) },
      { label: "Already invoiced", value: money(report.totals.billed) },
      { label: "Not invoiced yet", value: money(report.totals.unbilled) },
      { label: "Total value of work", value: money(report.totals.amount), strong: true },
    ]);
  if (report.byJobType.length) {
    pdf.section("By job type").table(
      [{ header: "Job type" }, { header: "Entries", align: "right", width: 60 }, { header: "Hours", align: "right", width: 60 }, { header: "Amount", align: "right", width: 80 }],
      report.byJobType.map((row) => [row.name, String(row.entries), formatHours(row.minutes), money(row.amount)]),
      "",
    );
  }
  return pdf.section("Entries").table(
    [{ header: "Date", width: 68 }, { header: "Work" }, { header: "Hours", align: "right", width: 45 }, { header: "Rate", align: "right", width: 55 }, { header: "Amount", align: "right", width: 65 }, { header: "Invoice", width: 75 }],
    report.lines.map((item) => [item.date, [workLabel(item), client ? "" : clientName(item.client_id)], item.minutes ? formatHours(item.minutes) : "Fixed", item.minutes ? money(item.rate) : "", money(item.amount), invoiceOf(item.invoice_id)]),
    "No work logged in this range.",
  );
}

export function invoicePdf(invoice: Invoice, items: Work[], receipts: Settlement[]): PdfLayout {
  const label = invoiceLabel(invoice);
  const pdf = new PdfLayout(`Invoice ${label} - ${invoice.client_name}`)
    .header(invoice.voided ? "Void invoice" : invoice.issued ? "Invoice" : "Draft invoice", label, [invoice.seller_name, invoice.seller_email, invoice.voided ? `Void since ${invoice.voided}: ${invoice.void_reason}` : ""],
      "Bill to", [invoice.client_name, invoice.client_email, invoice.issued ? `Issued ${invoice.issued}` : "", `Due ${invoice.due}`])
    .period(`Work from ${invoice.start} to ${invoice.end}`)
    .table(
      [{ header: "Date", width: 70 }, { header: "Description" }, { header: "Hours", align: "right", width: 50 }, { header: "Rate", align: "right", width: 60 }, { header: "Amount", align: "right", width: 75 }],
      items.map((item) => [item.date, workLabel(item), item.minutes ? formatHours(item.minutes) : "Fixed fee", item.minutes ? money(item.rate) : "", money(item.amount)]),
      "No line items.",
    );
  return pdf.summary([
    { label: "Invoice total", value: money(invoice.total), strong: true },
    ...receipts.map((item) => ({
      label: `${kinds[item.kind] ?? item.kind} - ${item.date}${item.note ? ` (${item.note})` : ""}${item.reversed_date ? ` - reversed ${item.reversed_date}` : ""}`,
      value: item.reversed_date ? `(${money(item.amount)})` : "-" + money(item.amount),
    })),
    { label: "Balance due", value: money(balanceOf(invoice)), strong: true },
  ]);
}
