import { NextResponse } from "next/server";
import { createReport, latestReport } from "@/lib/reports";
import { DEFAULT_TEMPLATE_ID, getTemplateOrDefault } from "@/lib/templates/registry";
import { zodForTemplate } from "@/lib/templates/validation";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await latestReport(id);
  if (!r) return NextResponse.json({ error: "No report yet" }, { status: 404 });
  return NextResponse.json({ id: r.id, data: r.data, approvals: r.approvals, createdAt: r.createdAt });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const templateId = typeof body.templateId === "string" ? body.templateId : DEFAULT_TEMPLATE_ID;
  try {
    const template = getTemplateOrDefault(templateId);
    const data = zodForTemplate(template).parse(body.data);
    if (!Object.values(data).some((v) => v)) {
      return NextResponse.json({ error: "Nothing to save: all sections are empty" }, { status: 400 });
    }
    const approvals: Record<string, boolean> = {};
    if (body.approvals && typeof body.approvals === "object") {
      for (const f of template.fields) {
        if ((body.approvals as Record<string, unknown>)[f.key] === true) approvals[f.key] = true;
      }
    }
    const r = await createReport(id, template.id, template.version, data, approvals);
    return NextResponse.json({ id: r.id, data: r.data, approvals: r.approvals, createdAt: r.createdAt }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Save failed" }, { status: 400 });
  }
}
