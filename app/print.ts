"use client";

/**
 * Opens the browser's print dialog, where "Save as PDF" (desktop) or Share → Save to Files (iPhone) makes the PDF.
 * The page title becomes the suggested file name, so it's set for the print and restored afterwards.
 */
export function printAs(fileName: string) {
  const previous = document.title;
  document.title = fileName.replace(/[\\/:*?"<>|]+/g, "-");
  const restore = () => { document.title = previous; window.removeEventListener("afterprint", restore); };
  window.addEventListener("afterprint", restore);
  window.print();
  setTimeout(restore, 1000);
}
