import { jsPDF } from "jspdf";
import { autoTable, type RowInput } from "jspdf-autotable";

/** Letter-size, text-based PDF with the same structure as the on-screen documents. Framework-free so it can be tested. */
export type Column = { header: string; align?: "left" | "right"; width?: number };
export type SummaryRow = { label: string; value: string; strong?: boolean };

const ink = 22;
const muted = 90;
const line = 221;
const margin = 54;

/** jsPDF's built-in fonts only cover Windows-1252, so swap the few characters outside it. */
export const pdfText = (value: string) => value.replace(/−/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x00-\xFF–—•…]/g, "?");

export class PdfLayout {
  private readonly doc = new jsPDF({ unit: "pt", format: "letter" });
  private y = margin;
  private finished = false;
  private readonly width = this.doc.internal.pageSize.getWidth();
  private readonly height = this.doc.internal.pageSize.getHeight();

  constructor(private readonly title: string) {
    this.doc.setProperties({ title: pdfText(title), creator: "Dev Ledger" });
  }

  /** Overline, big title and optional lines on the left; a labelled block on the right. */
  header(overline: string, heading: string, left: string[], rightLabel: string, right: string[]) {
    const { doc } = this;
    doc.setFont("courier", "bold").setFontSize(8).setTextColor(muted).text(pdfText(overline.toUpperCase()), margin, this.y);
    doc.setFont("helvetica", "bold").setFontSize(20).setTextColor(ink).text(pdfText(heading), margin, this.y + 22, { maxWidth: this.width / 2 });
    doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(muted);
    left.filter(Boolean).forEach((text, index) => doc.text(pdfText(text), margin, this.y + 40 + index * 13));
    const x = this.width - margin;
    doc.setFont("helvetica", "bold").setTextColor(ink).text(pdfText(rightLabel), x, this.y, { align: "right" });
    doc.setFont("helvetica", "normal").setTextColor(muted);
    right.filter(Boolean).forEach((text, index) => doc.text(pdfText(text), x, this.y + 15 + index * 13, { align: "right" }));
    this.y += 40 + Math.max(left.filter(Boolean).length, right.filter(Boolean).length - 2, 0) * 13 + 10;
    return this;
  }

  /** A ruled line of small monospace text, e.g. the date range, with an optional note on the right. */
  period(text: string, note = "") {
    const { doc } = this;
    this.rule();
    doc.setFont("courier", "normal").setFontSize(9).setTextColor(muted).text(pdfText(text), margin, this.y + 14);
    if (note) doc.text(pdfText(note), this.width - margin, this.y + 14, { align: "right" });
    this.y += 22;
    this.rule();
    this.y += 8;
    return this;
  }

  summary(rows: SummaryRow[]) {
    this.ensure(rows.length * 19 + 10);
    const { doc } = this;
    const right = margin + 300;
    for (const row of rows) {
      doc.setFont("helvetica", row.strong ? "bold" : "normal").setFontSize(10).setTextColor(row.strong ? ink : muted).text(pdfText(row.label), margin, this.y + 13);
      doc.setFont("courier", row.strong ? "bold" : "normal").setTextColor(ink).text(pdfText(row.value), right, this.y + 13, { align: "right" });
      this.y += 19;
      doc.setDrawColor(line).setLineWidth(0.5).line(margin, this.y, right, this.y);
    }
    this.y += 10;
    return this;
  }

  section(title: string) {
    this.ensure(60);
    this.y += 12;
    this.doc.setFont("courier", "bold").setFontSize(8).setTextColor(muted).text(pdfText(title.toUpperCase()), margin, this.y);
    this.y += 4;
    return this;
  }

  /** A table; a cell may be [main, detail] to print a smaller second line under it. */
  table(columns: Column[], rows: (string | [string, string])[][], empty: string) {
    if (!rows.length) return this.note(empty);
    const body: RowInput[] = rows.map((row) => row.map((cell) => pdfText(Array.isArray(cell) ? (cell[1] ? `${cell[0]}\n${cell[1]}` : cell[0]) : cell)));
    autoTable(this.doc, {
      startY: this.y,
      margin: { left: margin, right: margin, top: margin, bottom: margin },
      head: [columns.map((column) => pdfText(column.header.toUpperCase()))],
      body,
      theme: "plain",
      styles: { font: "helvetica", fontSize: 9, textColor: ink, cellPadding: { top: 6, bottom: 6, left: 4, right: 4 }, lineColor: line, lineWidth: { bottom: 0.5 } },
      headStyles: { font: "courier", fontStyle: "bold", fontSize: 7, textColor: muted },
      columnStyles: Object.fromEntries(columns.map((column, index) => [index, { halign: column.align ?? "left", ...(column.width ? { cellWidth: column.width } : {}) }])),
      showHead: "everyPage",
      rowPageBreak: "avoid",
      didParseCell: (data) => { if (data.section === "head") data.cell.styles.halign = columns[data.column.index]?.align ?? "left"; },
    });
    this.y = (this.doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
    return this;
  }

  note(text: string, size = 9) {
    this.ensure(30);
    const lines = this.doc.setFont("helvetica", "normal").setFontSize(size).setTextColor(muted).splitTextToSize(pdfText(text), this.width - margin * 2);
    this.doc.text(lines, margin, this.y + 12);
    this.y += 12 + lines.length * (size + 3);
    return this;
  }

  toBlob(): Blob {
    return this.finish().output("blob");
  }

  toArrayBuffer(): ArrayBuffer {
    return this.finish().output("arraybuffer");
  }

  /** Adds "Page n of m" footers once. */
  private finish() {
    if (this.finished) return this.doc;
    this.finished = true;
    const pages = this.doc.getNumberOfPages();
    for (let page = 1; page <= pages; page++) {
      this.doc.setPage(page).setFont("helvetica", "normal").setFontSize(8).setTextColor(140);
      this.doc.text(pdfText(this.title), margin, this.height - 28);
      this.doc.text(`Page ${page} of ${pages}`, this.width - margin, this.height - 28, { align: "right" });
    }
    return this.doc;
  }

  private rule() {
    this.doc.setDrawColor(line).setLineWidth(0.5).line(margin, this.y, this.width - margin, this.y);
  }

  private ensure(space: number) {
    if (this.y + space > this.height - margin) { this.doc.addPage(); this.y = margin; }
  }
}
