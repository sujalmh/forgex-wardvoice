import { NextResponse } from "next/server";
import { getVoiceSessionView, setVoiceTranscript } from "@/lib/voice/sessions";
import type { TranscriptEntry } from "@/lib/voice/types";
import { normalizeSpeech } from "@/lib/voice/echo";

const MAX_SEGMENTS = 50;
const MAX_TEXT = 4000;
const MAX_ID = 200;

export async function POST(req: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const session = await getVoiceSessionView(sessionId);
  if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (session.status !== "active" && session.status !== "processing") {
    return NextResponse.json({ error: "Voice session is not accepting transcript segments" }, { status: 409 });
  }

  const body = await req.json().catch(() => null);
  if (!Array.isArray(body?.segments) || body.segments.length === 0 || body.segments.length > MAX_SEGMENTS) {
    return NextResponse.json({ error: "segments must contain 1-50 entries" }, { status: 400 });
  }

  const entries: TranscriptEntry[] = [];
  for (const item of body.segments) {
    if (!item || typeof item !== "object") {
      return NextResponse.json({ error: "Invalid transcript segment" }, { status: 400 });
    }
    const { role, text, segmentId, at } = item as Record<string, unknown>;
    if ((role !== "agent" && role !== "clinician") || typeof text !== "string" || !text.trim() || text.length > MAX_TEXT) {
      return NextResponse.json({ error: "Invalid transcript segment" }, { status: 400 });
    }
    if (segmentId !== undefined && (typeof segmentId !== "string" || segmentId.length > MAX_ID)) {
      return NextResponse.json({ error: "Invalid segment id" }, { status: 400 });
    }
    const timestamp = typeof at === "string" && !Number.isNaN(Date.parse(at)) ? at : new Date().toISOString();
    entries.push({
      role,
      text: text.trim(),
      at: timestamp,
      ...(segmentId ? { segmentId } : {}),
    });
  }

  const current = [...session.transcript];
  for (const entry of entries) {
    let index = -1;
    if (entry.role === "agent") {
      index = current.findIndex(
        (item) => item.role === "agent" && normalizeSpeech(item.text) === normalizeSpeech(entry.text)
      );
    }
    if (index < 0 && entry.segmentId) {
      index = current.findIndex((item) => item.segmentId === entry.segmentId);
    }
    if (index < 0) {
      index = current.findIndex((item) => item.text === entry.text && item.role === entry.role);
    }
    if (index >= 0) current[index] = entry;
    else current.push(entry);
  }
  const agentSegments = entries.filter((entry) => entry.role === "agent").length;
  if (agentSegments) console.info("voice agent transcript saved", sessionId, agentSegments);
  await setVoiceTranscript(sessionId, current);
  return NextResponse.json({ ok: true });
}
