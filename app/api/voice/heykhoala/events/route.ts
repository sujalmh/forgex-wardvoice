import { NextResponse } from "next/server";
import {
  claimAnalysis,
  findVoiceSessionByCallId,
  findVoiceSessionByRoom,
  getVoiceSessionView,
  patchVoiceSummary,
  setVoiceStatus,
  setVoiceTranscript,
} from "@/lib/voice/sessions";
import { completeVoiceSession } from "@/lib/voice/interview";
import { downloadTranscript, parseEvent, type HeyKoalaEvent } from "@/lib/voice/heykhoala";
import type { TranscriptEntry, VoiceSessionView } from "@/lib/voice/types";

async function resolveSession(event: HeyKoalaEvent): Promise<VoiceSessionView | null> {
  if (event.roomName) {
    const byRoom = await findVoiceSessionByRoom(event.roomName);
    if (byRoom) return byRoom;
  }
  if (event.sessionId) {
    const byId = await getVoiceSessionView(event.sessionId);
    if (byId) return byId;
  }
  if (event.callId) return findVoiceSessionByCallId(event.callId);
  return null;
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ ok: true });
  }

  const event = parseEvent(body);
  const session = await resolveSession(event);
  if (!session) return NextResponse.json({ ok: true });

  const analysisEvent =
    event.type === "call.analysis_completed" ||
    event.type.endsWith("analysis_completed") ||
    event.type === "call_analyzed" ||
    event.type === "call_analysis_completed";
  const endedEvent =
    event.type === "call.ended" ||
    event.type === "call_ended" ||
    event.type.endsWith(".ended") ||
    (event.type === "ended" && !analysisEvent);

  if (event.type.includes("failed")) {
    if (session.status !== "completed") {
      await setVoiceStatus(session.id, "failed", { error: "Voice call failed" });
    }
    return NextResponse.json({ ok: true });
  }

  if (endedEvent) {
    if (session.status === "active") {
      await setVoiceStatus(session.id, "processing", event.callId ? { callId: event.callId } : undefined);
    } else if (event.callId) {
      await patchVoiceSummary(session.id, { callId: event.callId });
    }
    return NextResponse.json({ ok: true });
  }

  if (analysisEvent) {
    if (session.status === "completed") return NextResponse.json({ ok: true });
    if (!(await claimAnalysis(session.id))) return NextResponse.json({ ok: true });
    if (event.callId) await patchVoiceSummary(session.id, { callId: event.callId });

    try {
      let transcript: TranscriptEntry[];
      if (event.transcriptUrl) {
        transcript = await downloadTranscript(event.transcriptUrl);
      } else if (event.summary) {
        transcript = [{ role: "agent", text: event.summary, at: new Date().toISOString() }];
      } else {
        throw new Error("Voice analysis did not include a transcript");
      }
      await setVoiceTranscript(session.id, transcript);
      await completeVoiceSession(session.id);
      return NextResponse.json({ ok: true });
    } catch (e) {
      console.error("voice analysis failed", e instanceof Error ? e.message : "unknown error");
      await setVoiceStatus(session.id, "failed", { error: "Voice analysis failed" });
      return NextResponse.json({ error: "Voice analysis failed" }, { status: 502 });
    }
  }

  return NextResponse.json({ ok: true });
}
