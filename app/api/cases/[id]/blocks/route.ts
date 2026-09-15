import { NextResponse } from "next/server";
import { createBlock } from "@/lib/blocks";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  try {
    const block = await createBlock(id, {
      kind: "text",
      title: typeof body.title === "string" ? body.title : undefined,
      text: typeof body.text === "string" ? body.text : undefined,
    });
    return NextResponse.json(block, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Create failed" }, { status: 400 });
  }
}
