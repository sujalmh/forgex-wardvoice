"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { TopNav } from "./TopNav";

export function SiteHeader() {
  const pathname = usePathname();
  if (pathname.startsWith("/cases")) return null;
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link className="brand" href="/" prefetch aria-label="Discharge Reports">
          <span className="brand-mark" aria-hidden="true">+</span>
          <span className="brand-name">Discharge Reports</span>
        </Link>
        <TopNav />
      </div>
    </header>
  );
}
