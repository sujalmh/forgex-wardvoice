import { NextResponse } from "next/server";
import { latestReport } from "@/lib/reports";
import { isFinalized, updateCase } from "@/lib/cases";
import { getTemplate, hasTemplate } from "@/lib/templates/registry";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (await isFinalized(id)) {
    return NextResponse.json({ error: "Case is already finalized" }, { status: 409 });
  }
  const report = await latestReport(id);
  if (!report) return NextResponse.json({ error: "Generate the report first" }, { status: 400 });
  if (!hasTemplate(report.templateId)) {
    return NextResponse.json({ error: "This report uses a retired template; regenerate it first" }, { status: 400 });
  }
  const template = getTemplate(report.templateId);
  const approvals = (report.approvals ?? {}) as Record<string, boolean>;
  const pending = template.fields.filter((f) => approvals[f.key] !== true).length;
  if (pending > 0) {
    return NextResponse.json({ error: `Review all sections first (${pending} left)` }, { status: 400 });
  }
  const c = await updateCase(id, { status: "finalized" });
  return NextResponse.json({ id: c.id, status: c.status });
}
