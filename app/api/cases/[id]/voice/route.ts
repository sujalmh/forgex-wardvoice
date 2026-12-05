import { NextResponse } from "next/server";
import { getCase, isFinalized } from "@/lib/cases";
import { DEFAULT_TEMPLATE_ID, getTemplate } from "@/lib/templates/registry";
import { createVoiceSession, findOpenVoiceSession, setVoiceRoomName, setVoiceStatus } from "@/lib/voice/sessions";
import { getInterviewConfig } from "@/lib/voice/interview";
import { publicOriginReachable } from "@/lib/voice/origin";
import { heykhoalaEnabled, startHeyKoalaRoom } from "@/lib/voice/heykhoala";
import type { VoiceMode, VoiceStartResult } from "@/lib/voice/types";

const MAX_CURRENT_VALUE_CHARS = 20_000;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await getCase(id);
  if (!c) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (await isFinalized(id)) {
    return NextResponse.json({ error: "Case is finalized. Reopen it to make changes." }, { status: 409 });
  }
  if (!heykhoalaEnabled()) {
    return NextResponse.json({ error: "Voice unavailable - Hey Koala is not configured" }, { status: 503 });
  }
  if (!(await publicOriginReachable())) {
    return NextResponse.json(
      { error: "Voice unavailable - APP_BASE_URL is not reachable. Restart the tunnel and retry." },
      { status: 503 }
    );
  }

  const body = await req.json().catch(() => null);
  const mode: VoiceMode = body?.mode;
  if (mode !== "intake" && mode !== "section" && mode !== "note") {
    return NextResponse.json({ error: "mode must be intake, section or note" }, { status: 400 });
  }

  let sectionKey: string | undefined;
  let currentValue: string | undefined;
  if (mode === "section") {
    if (typeof body.sectionKey !== "string" || !body.sectionKey) {
      return NextResponse.json({ error: "sectionKey is required for section mode" }, { status: 400 });
    }
    const template = getTemplate(c.templateId ?? DEFAULT_TEMPLATE_ID);
    if (!template.fields.some((field) => field.key === body.sectionKey)) {
      return NextResponse.json({ error: "Unknown section" }, { status: 400 });
    }
    sectionKey = body.sectionKey;
    if (body.currentValue !== undefined && body.currentValue !== null) {
      if (typeof body.currentValue !== "string") {
        return NextResponse.json({ error: "currentValue must be a string" }, { status: 400 });
      }
      if (body.currentValue.length > MAX_CURRENT_VALUE_CHARS) {
        return NextResponse.json({ error: "currentValue is too long" }, { status: 400 });
      }
      currentValue = body.currentValue;
    }
  }

  const open = await findOpenVoiceSession(id, mode);
  if (open) {
    return NextResponse.json(
      {
        error: "A voice room is already active for this case. Finish it before starting another.",
        sessionId: open.id,
      },
      { status: 409 }
    );
  }

  const session = await createVoiceSession({ caseId: id, provider: "heykhoala", mode, sectionKey, currentValue });

  try {
    const interview = await getInterviewConfig(session.id);
    const room = await startHeyKoalaRoom({ sessionId: session.id, caseId: id, mode, sectionKey });
    await setVoiceRoomName(session.id, room.roomName);
    console.info("voice room started", session.id, room.roomName);
    const result: VoiceStartResult = {
      sessionId: session.id,
      provider: "heykhoala",
      token: room.token,
      roomName: room.roomName,
      agentName: room.agentName,
      firstMessage: interview.firstMessage,
    };
    return NextResponse.json(result, { status: 201 });
  } catch (e) {
    console.error("voice room start failed", e instanceof Error ? e.message : "unknown error");
    await setVoiceStatus(session.id, "failed", { error: "Could not start the voice room" });
    return NextResponse.json({ error: "Could not start the voice room" }, { status: 502 });
  }
}
