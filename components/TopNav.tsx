"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function TopNav() {
  const pathname = usePathname();
  const casesActive = pathname === "/" || pathname.startsWith("/cases");
  const dpdpActive = pathname.startsWith("/dpdp");
  return (
    <nav aria-label="Primary">
      <Link href="/" prefetch aria-current={casesActive ? "page" : undefined}>
        Cases
      </Link>
      <Link href="/dpdp" prefetch aria-current={dpdpActive ? "page" : undefined}>
        DPDP
      </Link>
    </nav>
  );
}
