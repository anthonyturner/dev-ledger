"use client";

import { useEffect, useState } from "react";

type PdfModule = typeof import("../lib/pdf/documents");
type Finished = { toBlob(): Blob };

/**
 * Loads the PDF builders ahead of the tap. iPhone only opens the share sheet straight from a tap,
 * so the PDF has to be made synchronously inside the click handler, without waiting on a download.
 */
export function usePdf(): PdfModule | null {
  const [pdf, setPdf] = useState<PdfModule | null>(null);
  useEffect(() => { let live = true; void import("../lib/pdf/documents").then((module) => { if (live) setPdf(module); }); return () => { live = false; }; }, []);
  return pdf;
}

const safeName = (name: string) => name.replace(/[\\/:*?"<>|]+/g, "-").trim() + ".pdf";

/**
 * Hands a finished PDF to the person: the share sheet on phones and tablets (Save to Files, Print, Mail…),
 * a download everywhere else. window.print() does nothing in an iPhone home-screen app, so it isn't used.
 */
export function deliverPdf(document: Finished, title: string): void {
  const blob = document.toBlob();
  const file = new File([blob], safeName(title), { type: "application/pdf" });
  const touch = typeof navigator !== "undefined" && navigator.maxTouchPoints > 0;
  if (touch && navigator.canShare?.({ files: [file] })) {
    navigator.share({ files: [file], title }).catch((error: unknown) => {
      if ((error as { name?: string })?.name !== "AbortError") openPdf(blob);
    });
    return;
  }
  if (touch) return openPdf(blob);
  download(blob, file.name);
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(window.document.createElement("a"), { href: url, download: name });
  window.document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function openPdf(blob: Blob) {
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank") ?? window.location.assign(url);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
