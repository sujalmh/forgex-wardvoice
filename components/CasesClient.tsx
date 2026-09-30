"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export type CaseSummary = {
  id: string;
  title: string;
  status: string;
  updatedAt: string;
  notesCount: number;
  audioCount: number;
  textCount: number;
  hasReport: boolean;
  reviewed: number;
  total: number;
  pct: number;
  needsAttention: boolean;
};

type StatusFilter = "all" | "attention" | "draft" | "ready" | "finalized";
type SortKey = "updated-desc" | "updated-asc" | "title" | "attention";

export function timeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.max(0, Math.floor(ms / 60000));
  if (min < 1) return "Just now";
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function TimeAgo({ iso, className }: { iso: string; className?: string }) {
  const [label, setLabel] = useState(() => timeAgo(iso));
  useEffect(() => {
    setLabel(timeAgo(iso));
    const t = setInterval(() => setLabel(timeAgo(iso)), 30000);
    return () => clearInterval(t);
  }, [iso]);
  return (
    <span className={className} suppressHydrationWarning>
      {label}
    </span>
  );
}

function statusPill(status: string): { text: string; cls: string } {
  if (status === "finalized") return { text: "Finalized", cls: "pill-finalized" };
  if (status === "ready") return { text: "Ready to finalize", cls: "pill-ready" };
  return { text: "Draft", cls: "pill-draft" };
}

export function CasesClient({ cases }: { cases: CaseSummary[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [sort, setSort] = useState<SortKey>("updated-desc");

  // Back/forward restores the router-cached list without refetching, so
  // revalidate whenever this view is restored or refocused. Server props
  // stay the source of truth; search/filter/sort state is preserved.
  useEffect(() => {
    const refresh = () => router.refresh();
    // Remounts can replay a cached payload (e.g. back/forward), so
    // revalidate once on mount too. Prop-driven render means no loop:
    // this effect only depends on the stable router instance.
    refresh();
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) refresh();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const onPopState = () => refresh();
    window.addEventListener("popstate", onPopState);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", refresh);
    };
  }, [router]);

  const attentionCount = cases.filter((c) => c.needsAttention).length;
  const countOf = (status: string) => cases.filter((c) => c.status === status).length;

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let rows = cases.filter((c) => {
      if (filter === "attention" && !c.needsAttention) return false;
      if (filter === "draft" && c.status !== "draft") return false;
      if (filter === "ready" && c.status !== "ready") return false;
      if (filter === "finalized" && c.status !== "finalized") return false;
      if (needle && !`${c.title} ${c.id}`.toLowerCase().includes(needle)) return false;
      return true;
    });
    rows = [...rows].sort((a, b) => {
      if (sort === "title") return a.title.localeCompare(b.title);
      if (sort === "updated-asc") return +new Date(a.updatedAt) - +new Date(b.updatedAt);
      if (sort === "attention")
        return Number(b.needsAttention) - Number(a.needsAttention) || +new Date(b.updatedAt) - +new Date(a.updatedAt);
      return +new Date(b.updatedAt) - +new Date(a.updatedAt);
    });
    return rows;
  }, [cases, q, filter, sort]);

  const filters: { key: StatusFilter; label: string }[] = [
    { key: "all", label: `All (${cases.length})` },
    { key: "attention", label: `Needs attention (${attentionCount})` },
    { key: "draft", label: `Draft (${countOf("draft")})` },
    { key: "ready", label: `Ready (${countOf("ready")})` },
    { key: "finalized", label: `Finalized (${countOf("finalized")})` },
  ];

  return (
    <div>
      <div className="cases-head">
        <div>
          <h1>Cases</h1>
          <p>
            Find, track and open discharge cases.{" "}
            {cases.length > 0 && (
              <>
                {cases.length} total · {attentionCount} need{attentionCount === 1 ? "s" : ""} attention
              </>
            )}
          </p>
        </div>
        <Link className="btn btn-primary" href="/cases/new">
          + New case
        </Link>
      </div>

      {cases.length > 0 && (
        <div className="cases-toolbar" role="search">
          <input
            className="input cases-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by case name or ID…"
            aria-label="Search cases"
          />
          <div className="seg" role="group" aria-label="Filter by status">
            {filters.map((f) => (
              <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
                {f.label}
              </button>
            ))}
          </div>
          <select className="select" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort cases">
            <option value="updated-desc">Recently updated</option>
            <option value="attention">Needs attention first</option>
            <option value="updated-asc">Oldest first</option>
            <option value="title">Name A–Z</option>
          </select>
        </div>
      )}

      {cases.length === 0 ? (
        <div className="empty-box">
          <h2>No cases yet</h2>
          <p>Create a case, capture the clinical notes by typing, dictating or uploading audio, then generate the discharge report for review.</p>
          <div className="empty-steps" aria-hidden="true">
            <span>1 · Capture notes</span>
            <span>2 · Generate report</span>
            <span>3 · Review sections</span>
            <span>4 · Finalize</span>
          </div>
          <Link className="btn btn-primary" href="/cases/new">
            + Create first case
          </Link>
        </div>
      ) : visible.length === 0 ? (
        <div className="empty-box">
          <h2>No cases match</h2>
          <p>No cases match this search and filter combination. Try a different term or clear the filters.</p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setQ("");
              setFilter("all");
            }}
          >
            Clear search and filters
          </button>
        </div>
      ) : (
        <ul className="cases-list">
          {visible.map((c) => {
            const st = statusPill(c.status);
            return (
              <li key={c.id} className={`case-row${c.needsAttention ? " attention" : ""}`}>
                <Link className="case-link" href={`/cases/${c.id}`} aria-label={`Open case ${c.title}`}>
                  <span style={{ minWidth: 0 }}>
                    <span className="case-title">{c.title}</span>
                    <span className="case-sub">
                      <span>
                        {c.notesCount} note{c.notesCount === 1 ? "" : "s"}
                        {c.audioCount > 0 && ` · ${c.audioCount} voice`}
                      </span>
                      <span>ID {c.id.slice(-6)}</span>
                    </span>
                  </span>
                  <span className={`pill ${st.cls}`}>
                    <span className="dot" style={{ background: "currentColor" }} aria-hidden="true" />
                    {st.text}
                  </span>
                  <span className="case-progress">
                    {c.hasReport ? (
                      <>
                        <span className={`progress${c.pct === 100 ? " done" : ""}`} aria-hidden="true">
                          <div style={{ width: `${c.pct}%` }} />
                        </span>
                        <span className="progress-label">
                          {c.reviewed}/{c.total} · {c.pct}%
                        </span>
                      </>
                    ) : (
                      <span className="progress-label">No report yet</span>
                    )}
                  </span>
                  <span className="case-updated">
                    <TimeAgo iso={c.updatedAt} />
                  </span>
                  <span className="case-chev" aria-hidden="true">›</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
