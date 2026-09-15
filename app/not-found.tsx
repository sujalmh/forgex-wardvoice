import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card" style={{ textAlign: "center", padding: "48px 20px" }}>
      <h1 style={{ margin: "0 0 8px" }}>Case not found</h1>
      <p className="muted">This case does not exist or was deleted.</p>
      <Link className="btn btn-primary" href="/">
        ← All cases
      </Link>
    </div>
  );
}
