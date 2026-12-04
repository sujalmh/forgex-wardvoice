"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BackIcon } from "./icons";

export function SiteHeader() {
  const pathname = usePathname();

  if (pathname === "/cases/new") {
    return (
      <header className="topbar">
        <div className="topbar-inner">
          <Link href="/" className="back-link" aria-label="Back to all cases">
            <BackIcon /><span className="back-label">Cases</span>
          </Link>
          <h1 className="topbar-title">New case</h1>
        </div>
      </header>
    );
  }

  if (pathname !== "/") return null;

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link className="brand" href="/" aria-label="Discharge Reports home">
          <span className="brand-mark" aria-hidden="true">+</span>
        </Link>
        <h1 className="topbar-title">Cases</h1>
        <Link className="btn btn-primary btn-sm topbar-cta" href="/cases/new">
          + New case
        </Link>
      </div>
    </header>
  );
}
