import { notFound } from "next/navigation";
import { getCase } from "@/lib/cases";
import { config } from "@/lib/config";
import { imageOcrEnabled } from "@/lib/ai/ocr";
import { getTemplate, hasTemplate, listTemplates, DEFAULT_TEMPLATE_ID } from "@/lib/templates/registry";
import { caseSourceText } from "@/lib/case-source";
import { reviewFlags } from "@/lib/review-flags";
import { heykhoalaEnabled } from "@/lib/voice/heykhoala";
import { CaseClient } from "./CaseClient";

export const dynamic = "force-dynamic";

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await getCase(id);
  if (!c) notFound();
  // Ignore reports written by a template that is no longer registered.
  const latest = c.reports.find((r) => hasTemplate(r.templateId)) ?? null;
  const templateId = latest ? latest.templateId : hasTemplate(c.templateId) ? c.templateId : DEFAULT_TEMPLATE_ID;
  const initialFlags =
    latest && latest.data ? reviewFlags(await caseSourceText(id), latest.data as Record<string, string | null>) : [];
  return (
    <CaseClient
      key={c.id}
      id={c.id}
      hospitalName={config.hospitalName}
      imageEnabled={imageOcrEnabled()}
      initialTitle={c.title}
      initialBlocks={c.blocks.map((b) => ({ id: b.id, kind: b.kind, title: b.title, text: b.text, audioPath: b.audioPath, imagePath: b.imagePath, position: b.position, createdAt: b.createdAt.toISOString() }))}
      initialStatus={c.status}
      initialReport={
        latest
          ? {
              id: latest.id,
              data: latest.data as Record<string, string | null>,
              approvals: (latest.approvals ?? {}) as Record<string, boolean>,
              updatedAt: latest.updatedAt.toISOString(),
            }
          : null
      }
      initialFlags={initialFlags}
      voiceAvailable={heykhoalaEnabled()}
      templates={listTemplates()}
      initialTemplateId={templateId}
    />
  );
}
