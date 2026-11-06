import { NextResponse } from "next/server";
import { saveReport, latestReport } from "@/lib/reports";
import { isFinalized } from "@/lib/cases";
import { DEFAULT_TEMPLATE_ID, getTemplate } from "@/lib/templates/registry";
import { zodForTemplate } from "@/lib/templates/validation";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await latestReport(id);
  if (!r) return NextResponse.json({ error: "No report yet" }, { status: 404 });
  return NextResponse.json({ id: r.id, data: r.data, approvals: r.approvals, updatedAt: r.updatedAt });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const templateId = typeof body.templateId === "string" ? body.templateId : DEFAULT_TEMPLATE_ID;
  if (await isFinalized(id)) {
    return NextResponse.json({ error: "Case is finalized. Reopen it to make changes." }, { status: 409 });
  }
  try {
    const template = getTemplate(templateId);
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
    const r = await saveReport(id, template.id, template.version, data, approvals);
    return NextResponse.json({ id: r.id, data: r.data, approvals: r.approvals, updatedAt: r.updatedAt }, { status: 201 });
  } catch (e) {
    console.error("save report failed", e);
    return NextResponse.json({ error: "Save failed" }, { status: 400 });
  }
}
