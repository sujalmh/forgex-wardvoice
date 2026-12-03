import Link from "next/link";
import { BackIcon } from "@/components/icons";

export default function NotFound() {
  return (
    <div className="container">
      <div className="card" style={{ textAlign: "center", padding: "48px 20px" }}>
        <h1 style={{ margin: "0 0 8px" }}>Page not found</h1>
        <p className="muted">The page you requested does not exist or was removed.</p>
        <Link className="btn btn-primary" href="/">
          <BackIcon /> All cases
        </Link>
      </div>
    </div>
  );
}
