import { NextResponse } from "next/server";
import { getCase, updateCase } from "@/lib/cases";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await getCase(id);
  if (!c) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(c);
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const data: { title?: string } = {};
  if (typeof body.title === "string") data.title = body.title.slice(0, 200);
  return NextResponse.json(await updateCase(id, data));
}
