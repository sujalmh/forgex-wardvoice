import { NextResponse } from "next/server";
import { updateCase } from "@/lib/cases";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await updateCase(id, { status: "finalized" });
  return NextResponse.json({ id: c.id, status: c.status });
}
