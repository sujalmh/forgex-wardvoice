import Link from "next/link";
import { listCases } from "@/lib/cases";

export const dynamic = "force-dynamic";

export default async function Home() {
  const cases = await listCases();

  return (
    <div>
      <div className="spread">
        <h1 style={{ margin: 0 }}>Cases</h1>
        <Link className="btn btn-primary" href="/cases/new">+ New case</Link>
      </div>
      {cases.length === 0 ? (
        <div className="card">
          <p style={{ margin: 0 }}>No cases yet. Create one, dictate or type the clinical notes into the scratchpad, then generate the discharge report.</p>
        </div>
      ) : (
        <ul className="case-list">
          {cases.map((c) => (
            <li key={c.id} className="case-item">
              <div>
                <Link href={`/cases/${c.id}`}>{c.title}</Link>
                <div className="muted">Updated {c.updatedAt.toLocaleString()}</div>
              </div>
              <span className={`pill pill-${c.status}`}>{c.status}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
