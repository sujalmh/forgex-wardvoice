import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = { title: "Discharge Reports" };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <div className="topbar-inner">
            <Link className="brand" href="/" prefetch aria-label="Discharge Reports">
              <span className="brand-mark" aria-hidden="true">+</span>
              <span className="brand-name">Discharge Reports</span>
            </Link>
            <nav aria-label="Primary">
              <Link href="/" prefetch>Cases</Link>
              <Link href="/dpdp" prefetch>DPDP</Link>
            </nav>
          </div>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
