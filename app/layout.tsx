import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Discharge Reports" };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <div className="topbar-inner">
            <a className="brand" href="/">
              <span className="brand-mark" aria-hidden="true">+</span>
              Discharge Reports
            </a>
            <nav aria-label="Primary">
              <a href="/">Cases</a>
            </nav>
          </div>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
