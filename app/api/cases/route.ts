import { NextResponse } from "next/server";
import { listCases, createCase } from "@/lib/cases";

export async function GET() {
  return NextResponse.json(await listCases());
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const title = typeof body.title === "string" && body.title.trim() ? body.title.slice(0, 200) : undefined;
  const c = await createCase(title);
  return NextResponse.json(c, { status: 201 });
}
