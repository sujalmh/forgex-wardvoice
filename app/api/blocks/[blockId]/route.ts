import { NextResponse } from "next/server";
import { updateBlock, deleteBlock } from "@/lib/blocks";

export async function PUT(req: Request, { params }: { params: Promise<{ blockId: string }> }) {
  const { blockId } = await params;
  const body = await req.json().catch(() => ({}));
  try {
    return NextResponse.json(await updateBlock(blockId, body));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Update failed" }, { status: 400 });
  }
}

export async function DELETE(_: Request, { params }: { params: Promise<{ blockId: string }> }) {
  const { blockId } = await params;
  await deleteBlock(blockId);
  return NextResponse.json({ ok: true });
}
