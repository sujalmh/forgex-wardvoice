import { NextResponse } from "next/server";
import { getVoiceSessionView } from "@/lib/voice/sessions";
import { respondToClinician } from "@/lib/voice/interview";
import type { VoiceTurnResult } from "@/lib/voice/types";

const MAX_TURN_CHARS = 4000;

export async function POST(req: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const body = await req.json().catch(() => null);
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text || text.length > MAX_TURN_CHARS) {
    return NextResponse.json({ error: `text must be 1-${MAX_TURN_CHARS} characters` }, { status: 400 });
  }

  const session = await getVoiceSessionView(sessionId);
  if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (session.provider !== "heykhoala_mock" || session.status !== "active") {
    return NextResponse.json({ error: "Session is not accepting local turns" }, { status: 409 });
  }

  const result: VoiceTurnResult = await respondToClinician(sessionId, text);
  return NextResponse.json(result);
}
