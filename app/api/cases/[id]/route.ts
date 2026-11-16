import { NextResponse } from "next/server";
import { deleteCase, getCase, updateCase, isFinalized } from "@/lib/cases";
import { deleteReport, latestReport } from "@/lib/reports";
import { hasTemplate } from "@/lib/templates/registry";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await getCase(id);
  if (!c) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(c);
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  // Reopen a finalized case for editing.
  if (body.status === "ready") {
    const c = await updateCase(id, { status: "ready" });
    return NextResponse.json({ id: c.id, title: c.title, status: c.status });
  }
  if (await isFinalized(id)) {
    return NextResponse.json({ error: "Case is finalized. Reopen it to make changes." }, { status: 409 });
  }
  if (typeof body.templateId === "string") {
    if (!hasTemplate(body.templateId)) return NextResponse.json({ error: "Unknown template" }, { status: 400 });
    const existing = await latestReport(id);
    if (existing) {
      if (body.discardReport !== true) {
        return NextResponse.json({ error: "Changing the template deletes the current report; pass discardReport to confirm." }, { status: 409 });
      }
      await deleteReport(existing.id);
    }
    const c = await updateCase(id, { templateId: body.templateId });
    return NextResponse.json({ id: c.id, title: c.title, status: c.status, templateId: c.templateId });
  }
  const data: { title?: string } = {};
  if (typeof body.title === "string") data.title = body.title.slice(0, 200);
  return NextResponse.json(await updateCase(id, data));
}

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    await deleteCase(id);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}
