import { NextResponse } from "next/server";
import { getReport } from "@/lib/reports";
import { MAX_NOTES_CHARS } from "@/lib/blocks";
import { caseSourceText } from "@/lib/case-source";
import { improveField } from "@/lib/ai/extract";
import { getTemplate } from "@/lib/templates/registry";
import { isFinalized } from "@/lib/cases";
import { z } from "zod";

// Revise one section from clinician feedback (typed or dictated).
export async function POST(req: Request, { params }: { params: Promise<{ id: string; reportId: string; key: string }> }) {
  const { id, reportId, key } = await params;
  const body = await req.json().catch(() => ({}));
  const parsed = z.object({ feedback: z.string().min(1).max(2000), current: z.string().nullable().optional() }).safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Feedback text is required" }, { status: 400 });
  if (await isFinalized(id)) {
    return NextResponse.json({ error: "Case is finalized. Reopen it to make changes." }, { status: 409 });
  }
  try {
    const report = await getReport(reportId);
    if (!report || report.caseId !== id) return NextResponse.json({ error: "Report not found" }, { status: 404 });
    if (!getTemplate(report.templateId).fields.some((f) => f.key === key)) {
      return NextResponse.json({ error: `Unknown field ${key}` }, { status: 400 });
    }
    const scratchpadText = await caseSourceText(id);
    if (!scratchpadText.trim()) return NextResponse.json({ error: "Add at least one note with text first" }, { status: 400 });
    if (scratchpadText.length > MAX_NOTES_CHARS) {
      return NextResponse.json({ error: `Notes are too long. Keep the combined notes under ${MAX_NOTES_CHARS} characters.` }, { status: 400 });
    }
    const data = report.data as Record<string, string | null>;
    const value = await improveField(scratchpadText, parsed.data.current ?? data[key] ?? null, parsed.data.feedback, report.templateId, key, id);
    return NextResponse.json({ key, value });
  } catch (e) {
    console.error("improve field failed", e);
    return NextResponse.json({ error: "Improve failed" }, { status: 500 });
  }
}
