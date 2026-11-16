import { NextResponse } from "next/server";
import { latestReport } from "@/lib/reports";
import { listBlocks, combinedText } from "@/lib/blocks";
import { reviewFlags } from "@/lib/review-flags";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const report = await latestReport(id);
  if (!report) return NextResponse.json({ flags: [] });
  const source = combinedText(await listBlocks(id));
  const data = report.data as Record<string, string | null>;
  return NextResponse.json({ flags: reviewFlags(source, data) });
}
