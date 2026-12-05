import { config } from "../config";
import type { VoiceMode } from "./types";

const ROOM_TIMEOUT_MS = 15_000;

type Json = Record<string, unknown>;

export type HeyKoalaRoom = {
  token: string;
  roomName: string;
  agentName: string;
  participantIdentity: string;
  participantName: string;
};

export function heykhoalaEnabled(): boolean {
  return Boolean(
    config.heykhoalaApiKey &&
      config.heykhoalaBaseUrl &&
      config.appBaseUrl
  );
}

function record(value: unknown): Json | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : undefined;
}

function pick(value: unknown, ...keys: string[]): unknown {
  const obj = record(value);
  if (!obj) return undefined;
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null) return obj[key];
  }
  return undefined;
}

function text(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return undefined;
}

export async function startHeyKoalaRoom(opts: {
  sessionId: string;
  caseId: string;
  mode: VoiceMode;
  sectionKey?: string;
}): Promise<HeyKoalaRoom> {
  const body: Json = {
    participant_name: "Clinician",
    participant_identity: opts.sessionId,
    // The session id travels in the URL so the config webhook can resolve the
    // session before the /webCall response lets us store the room name.
    webhook_url: `${config.appBaseUrl.replace(/\/+$/, "")}/api/voice/heykhoala/config?sessionId=${encodeURIComponent(opts.sessionId)}`,
    metadata: {
      sessionId: opts.sessionId,
      caseId: opts.caseId,
      mode: opts.mode,
      sectionKey: opts.sectionKey ?? null,
    },
  };
  if (config.heykhoalaNoiseCancellation) {
    body.noise_cancellation = true;
    body.noise_cancellation_provider = config.heykhoalaNoiseCancellationProvider;
    body.noise_cancellation_level = config.heykhoalaNoiseCancellationLevel;
  }

  let res: Response;
  try {
    res = await fetch(`${config.heykhoalaBaseUrl.replace(/\/+$/, "")}/webCall`, {
      method: "POST",
      headers: { "X-API-Key": config.heykhoalaApiKey, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(ROOM_TIMEOUT_MS),
    });
  } catch (e) {
    throw new Error(`Hey Koala room request failed: ${e instanceof Error ? e.message : "network error"}`);
  }
  if (!res.ok) throw new Error(`Hey Koala room request failed with status ${res.status}`);

  const data = await res.json().catch(() => null);
  const token = text(pick(data, "token"));
  const roomName = text(pick(data, "room_name"));
  const agentName = text(pick(data, "agent_name"));
  const participantIdentity = text(pick(data, "participant_identity"));
  const participantName = text(pick(data, "participant_name"));
  if (!token) throw new Error("Hey Koala response is missing the access token");
  if (!roomName) throw new Error("Hey Koala response is missing the room name");
  if (!agentName) throw new Error("Hey Koala response is missing the agent name");
  if (!participantIdentity) throw new Error("Hey Koala response is missing participant_identity");
  if (!participantName) throw new Error("Hey Koala response is missing participant_name");
  return { token, roomName, agentName, participantIdentity, participantName };
}

