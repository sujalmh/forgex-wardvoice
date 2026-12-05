import { NextResponse } from "next/server";
import { getVoiceSessionView, setVoiceStatus } from "@/lib/voice/sessions";

export async function POST(req: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const session = await getVoiceSessionView(sessionId);
  if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (session.status === "completed") return NextResponse.json({ ok: true });

  const body = await req.json().catch(() => null);
  const code = typeof body?.code === "string" && body.code ? body.code.slice(0, 80) : "unknown";
  const message =
    typeof body?.message === "string" && body.message
      ? body.message.slice(0, 300)
      : "Voice call failed";
  await setVoiceStatus(sessionId, "failed", { error: `${code}: ${message}` });
  return NextResponse.json({ ok: true });
}
