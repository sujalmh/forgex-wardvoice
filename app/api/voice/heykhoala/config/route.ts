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
  const querySessionId = new URL(req.url, "http://localhost").searchParams.get("sessionId") ?? "";
  const metadataSessionId = typeof metadata.sessionId === "string" ? metadata.sessionId : "";
  const topLevelSessionId = typeof input.sessionId === "string" ? input.sessionId : "";
  const participantIdentity = typeof input.participant_identity === "string" ? input.participant_identity : "";

  // Resolve by the id carried in the webhook URL first: the agent can call this
  // before /webCall lets the start route store the room name.
  let session = querySessionId ? await getVoiceSessionView(querySessionId) : null;
  if (!session && roomName) session = await findVoiceSessionByRoom(roomName);
  if (!session && metadataSessionId) session = await getVoiceSessionView(metadataSessionId);
  if (!session && topLevelSessionId) session = await getVoiceSessionView(topLevelSessionId);
  if (!session && participantIdentity) session = await getVoiceSessionView(participantIdentity);
  const active = Boolean(session && session.status === "active");
  console.info("heykoala config", {
    roomName: roomName || null,
    querySessionId: querySessionId || null,
    metadataSessionId: metadataSessionId || null,
    resolvedSessionId: session?.id ?? null,
    status: session?.status ?? null,
    allow: active,
  });
  if (!session || !active) return NextResponse.json({ allow: false });

  try {
    const interview = await getInterviewConfig(session.id);
    const analyzeToken = session.summary.analyzeToken;
    const tools: Record<string, unknown>[] = [];
    if (session.mode !== "note" && analyzeToken) {
      tools.push({
        name: "analyze_case",
        description:
          "Analyze the clinician's stored narration, the conversation, and the case notes against the case template. Call after the clinician finishes the opening narration, then after every answer. Returns missing fields, questionable values, whether the case is complete, and the single next question to ask.",
        method: "POST",
        url: `${config.appBaseUrl.replace(/\/+$/, "")}/api/voice/sessions/${session.id}/analyze?token=${encodeURIComponent(analyzeToken)}`,
        headers: { "x-analyze-token": analyzeToken },
      });
    }
    if (analyzeToken) {
      tools.push({
        name: "end_call",
        description:
          "End the voice call immediately when the clinician says no, done, stop, finish, that's all, or after a brief goodbye when the case is complete. Call this instead of asking another question.",
        method: "POST",
        url: `${config.appBaseUrl.replace(/\/+$/, "")}/api/voice/sessions/${session.id}/request-end?token=${encodeURIComponent(analyzeToken)}`,
        headers: { "x-analyze-token": analyzeToken },
      });
    }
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
      tools,
      vad_config: config.heykhoalaVadConfig,
      call_event_webhook: {
        webhook_url: `${config.appBaseUrl.replace(/\/+$/, "")}/api/voice/heykhoala/events?sessionId=${encodeURIComponent(session.id)}`,
        call_events: CALL_EVENTS,
      },
      metadata,
    });
  } catch (e) {
    console.error("voice config failed", e instanceof Error ? e.message : "unknown error");
    return NextResponse.json({ allow: false });
  }
}
