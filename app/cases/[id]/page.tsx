import { notFound } from "next/navigation";
import { getCase } from "@/lib/cases";
import { config } from "@/lib/config";
import { getTemplate, DEFAULT_TEMPLATE_ID } from "@/lib/templates/registry";
import { CaseClient } from "./CaseClient";

export const dynamic = "force-dynamic";

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await getCase(id);
  if (!c) notFound();
  const template = getTemplate(DEFAULT_TEMPLATE_ID);
  const latest = c.reports[0] ?? null;
  return (
    <CaseClient
      id={c.id}
      hospitalName={config.hospitalName}
      initialTitle={c.title}
      initialBlocks={c.blocks.map((b) => ({ id: b.id, kind: b.kind, title: b.title, text: b.text, audioPath: b.audioPath, position: b.position, createdAt: b.createdAt.toISOString() }))}
      initialStatus={c.status}
      initialReport={latest ? { id: latest.id, data: latest.data as Record<string, string | null>, approvals: (latest.approvals ?? {}) as Record<string, boolean>, createdAt: latest.createdAt.toISOString() } : null}
      template={template}
    />
  );
}
