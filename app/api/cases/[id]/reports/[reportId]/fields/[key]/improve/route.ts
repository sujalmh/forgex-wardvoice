import { NextResponse } from "next/server";
import { getReport } from "@/lib/reports";
import { listBlocks, combinedText } from "@/lib/blocks";
import { improveField } from "@/lib/ai/extract";
import { getTemplateOrDefault } from "@/lib/templates/registry";
import { z } from "zod";

// Revise one section from clinician feedback (typed or dictated).
export async function POST(req: Request, { params }: { params: Promise<{ id: string; reportId: string; key: string }> }) {
  const { id, reportId, key } = await params;
  const body = await req.json().catch(() => ({}));
  const parsed = z.object({ feedback: z.string().min(1).max(2000), current: z.string().nullable().optional() }).safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Feedback text is required" }, { status: 400 });
  try {
    const report = await getReport(reportId);
    if (!report || report.caseId !== id) return NextResponse.json({ error: "Report not found" }, { status: 404 });
    const template = getTemplateOrDefault(report.templateId);
    if (!template.fields.some((f) => f.key === key)) {
      return NextResponse.json({ error: `Unknown field ${key}` }, { status: 400 });
    }
    const scratchpadText = combinedText(await listBlocks(id));
    if (!scratchpadText.trim()) return NextResponse.json({ error: "Add at least one note with text first" }, { status: 400 });
    const data = report.data as Record<string, string | null>;
    const value = await improveField(scratchpadText, parsed.data.current ?? data[key] ?? null, parsed.data.feedback, template.id, key, id);
    return NextResponse.json({ key, value });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Improve failed" }, { status: 500 });
  }
}
