import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { findVoiceSessionByRoom, getVoiceSessionView } from "@/lib/voice/sessions";
import { getInterviewConfig } from "@/lib/voice/interview";

const CALL_EVENTS = ["room_started", "room_finished", "participant_joined", "participant_left"];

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
    return NextResponse.json({
      system_prompt: interview.systemPrompt,
      model_type: "standard",
      first_message: interview.firstMessage,
      uninterruptible_greeting: false,
      stt_config: {
        provider: config.heykhoalaSttProvider,
        config: {
          model: config.heykhoalaSttModel,
          language: config.heykhoalaSttLanguage,
        },
      },
      llm_config: {
        provider: config.heykhoalaLlmProvider,
        config: {
          model: config.heykhoalaLlmModel,
          temperature: config.heykhoalaLlmTemperature,
        },
      },
      tts_config: {
        provider: config.heykhoalaTtsProvider,
        config: {
          model: config.heykhoalaTtsModel,
          voice: config.heykhoalaTtsVoice,
          language: config.heykhoalaTtsLanguage,
        },
      },
      tools: [],
      vad_config: config.heykhoalaVadConfig,
      call_event_webhook: {
        webhook_url: `${config.appBaseUrl.replace(/\/+$/, "")}/api/voice/heykhoala/events`,
        call_events: CALL_EVENTS,
      },
      metadata,
    });
  } catch (e) {
    console.error("voice config failed", e instanceof Error ? e.message : "unknown error");
    return NextResponse.json({ allow: false });
  }
}
