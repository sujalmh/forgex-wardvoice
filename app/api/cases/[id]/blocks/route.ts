import { NextResponse } from "next/server";
import { createBlock } from "@/lib/blocks";
import { isFinalized } from "@/lib/cases";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  if (await isFinalized(id)) {
    return NextResponse.json({ error: "Case is finalized. Reopen it to make changes." }, { status: 409 });
  }
  try {
    const block = await createBlock(id, {
      kind: "text",
      title: typeof body.title === "string" ? body.title : undefined,
      text: typeof body.text === "string" ? body.text : undefined,
    });
    return NextResponse.json(block, { status: 201 });
  } catch (e) {
    console.error("create block failed", e);
    return NextResponse.json({ error: "Create failed" }, { status: 400 });
  }
}
