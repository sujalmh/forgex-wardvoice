import { NextResponse } from "next/server";
import { getVoiceSessionView, setVoiceEndRequested } from "@/lib/voice/sessions";
import { tokenMatches } from "@/lib/voice/tool-token";

export async function POST(req: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const session = await getVoiceSessionView(sessionId);
  if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const url = new URL(req.url, "http://localhost");
  const token = url.searchParams.get("token") ?? req.headers.get("x-analyze-token") ?? "";
  if (!tokenMatches(session.summary.analyzeToken, token)) {
    return NextResponse.json({ error: "Invalid session token" }, { status: 401 });
  }
  if (session.status === "completed") return NextResponse.json({ ok: true });
  if (session.status !== "active") {
    return NextResponse.json({ error: "Voice session is not active" }, { status: 409 });
  }
  await setVoiceEndRequested(session.id);
  return NextResponse.json({ ok: true });
}
