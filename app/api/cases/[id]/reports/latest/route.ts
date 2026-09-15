import { NextResponse } from "next/server";
import { latestReport } from "@/lib/reports";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await latestReport(id);
  if (!r) return NextResponse.json({ error: "No report yet" }, { status: 404 });
  return NextResponse.json({ id: r.id, data: r.data, approvals: r.approvals, createdAt: r.createdAt });
}
