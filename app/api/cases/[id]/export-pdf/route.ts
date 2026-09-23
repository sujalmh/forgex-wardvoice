import { NextResponse } from "next/server";
import { getCase } from "@/lib/cases";
import { config } from "@/lib/config";
import { renderDischargePdf } from "@/lib/pdf/document";
import { latestReport } from "@/lib/reports";
import { DEFAULT_TEMPLATE_ID, getTemplateOrDefault } from "@/lib/templates/registry";
import { zodForTemplate } from "@/lib/templates/validation";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  try {
    const c = await getCase(id);
    if (!c) return NextResponse.json({ error: "Case not found" }, { status: 404 });
    // The stored report owns the template; the client only supplies current edits.
    const stored = await latestReport(id);
    const template = getTemplateOrDefault(
      stored?.templateId ?? (typeof body.templateId === "string" ? body.templateId : DEFAULT_TEMPLATE_ID)
    );
    const data = zodForTemplate(template).parse(body.data);
    if (!Object.values(data).some((v) => v)) {
      return NextResponse.json({ error: "Nothing to export: all sections are empty" }, { status: 400 });
    }
    const pdf = await renderDischargePdf(template, data, {
      hospitalName: config.hospitalName,
      caseRef: id.slice(-6),
      generatedAt: new Date(),
    });
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="discharge-${id.slice(-6)}.pdf"`,
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Export failed" }, { status: 400 });
  }
}
