import type { Metadata } from "next";
import "./style.css";

export const metadata: Metadata = {
  title: "Invoice Desk",
  description: "Your private work log and invoice tracker.",
  robots: { index: false, follow: false },
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}

