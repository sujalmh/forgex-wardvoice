import { NextResponse } from "next/server";
import { updateBlock, deleteBlock, getBlock } from "@/lib/blocks";
import { isFinalized } from "@/lib/cases";
import { deleteObject } from "@/lib/storage";

async function lockedBlock(blockId: string) {
  const block = await getBlock(blockId);
  if (!block) return { block: null, locked: false };
  return { block, locked: await isFinalized(block.caseId) };
}

export async function GET(_: Request, { params }: { params: Promise<{ blockId: string }> }) {
  const { blockId } = await params;
  const block = await getBlock(blockId);
  if (!block) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(block);
}

export async function PUT(req: Request, { params }: { params: Promise<{ blockId: string }> }) {
  const { blockId } = await params;
  const body = await req.json().catch(() => ({}));
  const { block, locked } = await lockedBlock(blockId);
  if (!block) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (locked) return NextResponse.json({ error: "Case is finalized. Reopen it to make changes." }, { status: 409 });
  try {
    return NextResponse.json(await updateBlock(blockId, body));
  } catch (e) {
    console.error("update block failed", e);
    return NextResponse.json({ error: "Update failed" }, { status: 400 });
  }
}

export async function DELETE(_: Request, { params }: { params: Promise<{ blockId: string }> }) {
  const { blockId } = await params;
  const { block, locked } = await lockedBlock(blockId);
  if (!block) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (locked) return NextResponse.json({ error: "Case is finalized. Reopen it to make changes." }, { status: 409 });
  await deleteBlock(blockId);
  await Promise.all(
    [
      block.audioPath ? deleteObject("audio", block.audioPath).catch(() => {}) : null,
      block.imagePath ? deleteObject("image", block.imagePath).catch(() => {}) : null,
    ].filter((p): p is Promise<void> => p !== null)
  );
  return NextResponse.json({ ok: true });
}
