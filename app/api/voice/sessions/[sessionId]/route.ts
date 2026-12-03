import { NextResponse } from "next/server";
import { getVoiceSessionView } from "@/lib/voice/sessions";

export async function GET(_: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const session = await getVoiceSessionView(sessionId);
  if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(session);
}
