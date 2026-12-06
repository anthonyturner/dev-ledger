import type { MetadataRoute } from "next";

/** Lets Dev Ledger be installed to a phone home screen or as a Windows app from the browser. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Dev Ledger",
    short_name: "Dev Ledger",
    description: "Private work log, invoices, payments, credits and rent schedule.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0b0f17",
    theme_color: "#0b0f17",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
