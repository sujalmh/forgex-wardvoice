import { NextResponse } from "next/server";
import { latestReport } from "@/lib/reports";
import { caseSourceText } from "@/lib/case-source";
import { reviewFlags } from "@/lib/review-flags";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const report = await latestReport(id);
  if (!report) return NextResponse.json({ flags: [] });
  const source = await caseSourceText(id);
  const data = report.data as Record<string, string | null>;
  return NextResponse.json({ flags: reviewFlags(source, data) });
}
