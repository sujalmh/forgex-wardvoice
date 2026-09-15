import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Discharge Report AI" };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <div className="topbar-inner">
            <a className="brand" href="/">Discharge Report AI</a>
            <span className="brand-sub">MVP · human-approved drafts only</span>
          </div>
        </header>
        <main className="container">{children}</main>
      </body>
    </html>
  );
}
