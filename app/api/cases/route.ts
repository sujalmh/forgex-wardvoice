import { NextResponse } from "next/server";
import { listCases, createCase } from "@/lib/cases";
import { hasTemplate } from "@/lib/templates/registry";

export async function GET() {
  return NextResponse.json(await listCases());
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 200) : "";
  if (!title) return NextResponse.json({ error: "Case name is required" }, { status: 400 });
  const templateId = typeof body.templateId === "string" && hasTemplate(body.templateId) ? body.templateId : undefined;
  const c = await createCase(title, templateId);
  return NextResponse.json(c, { status: 201 });
}
