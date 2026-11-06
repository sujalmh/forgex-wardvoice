import { NextResponse } from "next/server";
import { updateCase, isFinalized } from "@/lib/cases";
import { saveReport } from "@/lib/reports";
import { listBlocks, combinedText, MAX_NOTES_CHARS } from "@/lib/blocks";
import { extractReport } from "@/lib/ai/extract";
import { DEFAULT_TEMPLATE_ID, getTemplate } from "@/lib/templates/registry";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const templateId = typeof body.templateId === "string" ? body.templateId : DEFAULT_TEMPLATE_ID;
  if (await isFinalized(id)) {
    return NextResponse.json({ error: "Case is finalized. Reopen it to make changes." }, { status: 409 });
  }
  try {
    const template = getTemplate(templateId);
    const scratchpadText = combinedText(await listBlocks(id));
    if (!scratchpadText.trim()) return NextResponse.json({ error: "Add at least one note with text first" }, { status: 400 });
    if (scratchpadText.length > MAX_NOTES_CHARS) {
      return NextResponse.json(
        { error: `Notes are too long (${scratchpadText.length} characters). Keep the combined notes under ${MAX_NOTES_CHARS}.` },
        { status: 400 }
      );
    }
    const data = await extractReport(scratchpadText, template.id, id);
    await updateCase(id, { status: "ready" });
    const report = await saveReport(id, template.id, template.version, data);
    return NextResponse.json(
      { id: report.id, data: report.data, approvals: report.approvals, updatedAt: report.updatedAt },
      { status: 201 }
    );
  } catch (e) {
    console.error("generate failed", e);
    return NextResponse.json({ error: "Generate failed" }, { status: 500 });
  }
}
