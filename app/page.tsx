import { listCaseSummaries } from "@/lib/cases";
import { progressOf } from "@/lib/reports";
import { CasesClient, type CaseSummary } from "@/components/CasesClient";

export const dynamic = "force-dynamic";

export default async function Home() {
  const rows = await listCaseSummaries();
  const cases: CaseSummary[] = rows.map((c) => {
    const latest = c.reports[0] ?? null;
    const p = latest ? progressOf(latest.approvals, latest.templateId) : { reviewed: 0, total: 0, pct: 0 };
    const audioCount = c.blocks.filter((b) => b.kind === "audio").length;
    return {
      id: c.id,
      title: c.title,
      status: c.status,
      updatedAt: c.updatedAt.toISOString(),
      notesCount: c.blocks.length,
      audioCount,
      textCount: c.blocks.length - audioCount,
      hasReport: latest !== null,
      reviewed: p.reviewed,
      total: p.total,
      pct: p.pct,
      needsAttention: c.status !== "finalized" && (!latest || p.pct < 100),
    };
  });

  return (
    <div className="container">
      <CasesClient cases={cases} />
    </div>
  );
}
