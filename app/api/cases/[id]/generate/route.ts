import { NextResponse } from "next/server";
import { updateCase } from "@/lib/cases";
import { createReport } from "@/lib/reports";
import { listBlocks, combinedText } from "@/lib/blocks";
import { extractReport } from "@/lib/ai/extract";
import { DEFAULT_TEMPLATE_ID, getTemplateOrDefault } from "@/lib/templates/registry";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const templateId = typeof body.templateId === "string" ? body.templateId : DEFAULT_TEMPLATE_ID;
  try {
    const template = getTemplateOrDefault(templateId);
    const scratchpadText = combinedText(await listBlocks(id));
    if (!scratchpadText.trim()) return NextResponse.json({ error: "Add at least one note with text first" }, { status: 400 });
    const data = await extractReport(scratchpadText, template.id, id);
    await updateCase(id, { status: "ready" });
    const report = await createReport(id, template.id, template.version, data);
    return NextResponse.json({ id: report.id, data: report.data, approvals: report.approvals, createdAt: report.createdAt }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Generate failed" }, { status: 500 });
  }
}
