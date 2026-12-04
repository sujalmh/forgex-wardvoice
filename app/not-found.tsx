import Link from "next/link";
import { BackIcon } from "@/components/icons";

export default function NotFound() {
  return (
    <div className="container not-found">
      <div className="card">
        <div className="brand-mark not-found-mark" aria-hidden="true">+</div>
        <h1>Page not found</h1>
        <p className="muted">The page you requested does not exist or was removed.</p>
        <Link className="btn btn-primary" href="/">
          <BackIcon /> All cases
        </Link>
      </div>
    </div>
  );
}
