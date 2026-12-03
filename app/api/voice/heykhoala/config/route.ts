import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { findVoiceSessionByRoom, getVoiceSessionView } from "@/lib/voice/sessions";
import { getInterviewConfig } from "@/lib/voice/interview";
import { modelConfig } from "@/lib/voice/heykhoala";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ allow: false });
  }

  const input = body as Record<string, unknown>;
  const roomName = typeof input.room_name === "string" ? input.room_name : "";
  const metadata =
    input.metadata && typeof input.metadata === "object" && !Array.isArray(input.metadata)
      ? (input.metadata as Record<string, unknown>)
      : {};

  let session = roomName ? await findVoiceSessionByRoom(roomName) : null;
  if (!session && typeof metadata.sessionId === "string") {
    session = await getVoiceSessionView(metadata.sessionId);
  }
  if (!session || session.status !== "active") return NextResponse.json({ allow: false });

  try {
    const interview = await getInterviewConfig(session.id);
    const response: Record<string, unknown> = {
      system_prompt: interview.systemPrompt,
      first_message: interview.firstMessage,
      thinking_sound: false,
      background_sound: false,
      max_call_duration: config.heykhoalaMaxCallDuration,
      max_silence_seconds: config.heykhoalaMaxSilenceSeconds,
      inactivity_timeout: config.heykhoalaInactivityTimeout,
      inactivity_message: config.heykhoalaInactivityMessage,
      call_event_webhook: {
        webhook_url: `${config.appBaseUrl.replace(/\/+$/, "")}/api/voice/heykhoala/events`,
      },
      metadata: {
        sessionId: session.id,
        caseId: session.caseId,
        mode: session.mode,
        sectionKey: session.sectionKey ?? null,
      },
    };
    for (const kind of ["llm", "stt", "tts"] as const) {
      const model = modelConfig(kind);
      if (model) response[`${kind}_config`] = model;
    }
    return NextResponse.json(response);
  } catch (e) {
    console.error("voice config failed", e instanceof Error ? e.message : "unknown error");
    return NextResponse.json({ allow: false });
  }
}
