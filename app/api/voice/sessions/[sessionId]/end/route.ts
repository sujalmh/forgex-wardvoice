import { NextResponse } from "next/server";
import { getVoiceSessionView, setVoiceStatus } from "@/lib/voice/sessions";
import { completeVoiceSession } from "@/lib/voice/interview";
import type { VoiceEndResult } from "@/lib/voice/types";
import { getBlock } from "@/lib/blocks";

export const maxDuration = 60;

export async function POST(_: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const session = await getVoiceSessionView(sessionId);
  if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (session.status === "completed") {
    const result: VoiceEndResult = { status: "completed" };
    if (session.mode === "section" && session.summary.value !== undefined) {
      result.value = session.summary.value;
    }
    if (session.mode === "note" && session.summary.noteId) {
      const block = await getBlock(session.summary.noteId);
      if (block) {
        result.note = {
          id: block.id,
          kind: block.kind,
          title: block.title,
          text: block.text,
          audioPath: block.audioPath,
          imagePath: block.imagePath,
          position: block.position,
          createdAt: block.createdAt.toISOString(),
        };
      }
    }
    return NextResponse.json(result);
  }

  if (session.status === "failed") {
    return NextResponse.json({ error: "Voice session failed" }, { status: 409 });
  }

  if (session.status === "processing") {
    return NextResponse.json({ error: "The voice room is already finishing" }, { status: 409 });
  }

  await setVoiceStatus(sessionId, "processing");
  try {
    const result = await completeVoiceSession(sessionId);
    return NextResponse.json(result);
  } catch (e) {
    console.error("voice session completion failed", e instanceof Error ? e.message : "unknown error");
    await setVoiceStatus(sessionId, "active", { error: "Completion failed" }).catch(() => {});
    return NextResponse.json({ error: "Voice session could not be completed" }, { status: 502 });
  }
}
