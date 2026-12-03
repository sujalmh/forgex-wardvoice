import { config } from "../config";
import type { TranscriptEntry, VoiceMode } from "./types";

const ROOM_TIMEOUT_MS = 15_000;
const TRANSCRIPT_TIMEOUT_MS = 30_000;
const MAX_TRANSCRIPT_BYTES = 5 * 1024 * 1024;
const MAX_ENTRIES = 2000;
const MAX_TRANSCRIPT_CHARS = 100_000;
const AGENT_ROLES = /^(agent|assistant|bot|ai)$/i;

type Json = Record<string, unknown>;

export type HeyKoalaRoom = { token: string; roomName: string; agentName: string };

export type HeyKoalaModelConfig = {
  provider: string;
  config: { model: string; temperature: number };
};

export type HeyKoalaEvent = {
  type: string;
  roomName?: string;
  callId?: string;
  transcriptUrl?: string;
  summary?: string;
  sessionId?: string;
};

export function heykhoalaEnabled(): boolean {
  return Boolean(
    config.heykhoalaApiKey &&
      config.heykhoalaBaseUrl &&
      config.heykhoalaLivekitUrl &&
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

function path(value: unknown, ...segments: string[]): unknown {
  return segments.reduce<unknown>((current, segment) => (current === undefined ? undefined : pick(current, segment)), value);
}

function text(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return undefined;
}

function firstText(...values: unknown[]): string | undefined {
  for (const value of values) {
    const result = text(value);
    if (result !== undefined && result.trim() !== "") return result;
  }
  return undefined;
}

function agentRole(value: unknown): "agent" | "clinician" {
  const role = text(value);
  return role && AGENT_ROLES.test(role.trim()) ? "agent" : "clinician";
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
    webhook_url: `${config.appBaseUrl.replace(/\/+$/, "")}/api/voice/heykhoala/config`,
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
      headers: { "x-api-key": config.heykhoalaApiKey, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(ROOM_TIMEOUT_MS),
    });
  } catch (e) {
    throw new Error(`Hey Koala room request failed: ${e instanceof Error ? e.message : "network error"}`);
  }
  if (!res.ok) throw new Error(`Hey Koala room request failed with status ${res.status}`);

  const data = await res.json().catch(() => null);
  const token = text(pick(data, "token", "access_token"));
  const roomName = text(pick(data, "room_name", "roomName"));
  const agentName = text(pick(data, "agent_name", "agentName"));
  if (!token) throw new Error("Hey Koala response is missing the access token");
  if (!roomName) throw new Error("Hey Koala response is missing the room name");
  if (!agentName) throw new Error("Hey Koala response is missing the agent name");
  return { token, roomName, agentName };
}

export function modelConfig(kind: "llm" | "stt" | "tts"): HeyKoalaModelConfig | undefined {
  const provider =
    kind === "llm"
      ? config.heykhoalaLlmProvider
      : kind === "stt"
        ? config.heykhoalaSttProvider
        : config.heykhoalaTtsProvider;
  const model =
    kind === "llm"
      ? config.heykhoalaLlmModel
      : kind === "stt"
        ? config.heykhoalaSttModel
        : config.heykhoalaTtsModel;
  if (!provider || !model) return undefined;
  return { provider, config: { model, temperature: config.heykhoalaTemperature } };
}

function timestamp(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) {
    const date = new Date(value < 1e12 ? value * 1000 : value);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return typeof value === "string" && value ? value : new Date().toISOString();
}

function entryText(value: unknown): string {
  const direct = firstText(
    pick(value, "text"),
    pick(value, "content"),
    pick(value, "transcript"),
    pick(value, "message")
  );
  if (direct !== undefined) return direct;
  const parts = pick(value, "content", "parts");
  if (Array.isArray(parts)) {
    return parts.map((part) => text(pick(part, "text")) ?? "").join(" ").trim();
  }
  return typeof value === "string" ? value : "";
}

function fromLines(value: string): TranscriptEntry[] {
  const at = new Date().toISOString();
  const entries: TranscriptEntry[] = [];
  for (const raw of value.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const match = /^([A-Za-z][A-Za-z _-]{0,30}):\s*(.+)$/.exec(line);
    entries.push({ role: agentRole(match?.[1]), text: (match?.[2] ?? line).trim(), at });
  }
  return entries;
}

function cap(entries: TranscriptEntry[]): TranscriptEntry[] {
  const capped: TranscriptEntry[] = [];
  let chars = 0;
  for (const entry of entries) {
    if (capped.length >= MAX_ENTRIES) break;
    const value = entry.text.trim();
    if (!value) continue;
    const remaining = MAX_TRANSCRIPT_CHARS - chars;
    if (remaining <= 0) break;
    const clipped = value.slice(0, remaining);
    capped.push({ ...entry, text: clipped });
    chars += clipped.length;
    if (clipped.length < value.length) break;
  }
  return capped;
}

export function normalizeTranscript(payload: unknown): TranscriptEntry[] {
  if (typeof payload === "string") return cap(fromLines(payload));

  const candidates = [
    Array.isArray(payload) ? payload : undefined,
    pick(payload, "transcript"),
    pick(payload, "messages"),
    pick(payload, "segments"),
    path(payload, "data", "transcript"),
  ];
  const list = candidates.find((candidate) => Array.isArray(candidate)) as unknown[] | undefined;

  if (!list) {
    const raw =
      text(pick(payload, "transcript")) ??
      text(path(payload, "data", "transcript")) ??
      text(pick(payload, "text"));
    return raw ? cap(fromLines(raw)) : [];
  }

  const entries: TranscriptEntry[] = [];
  for (const item of list) {
    if (typeof item === "string") {
      entries.push(...fromLines(item));
      continue;
    }
    const value = entryText(item);
    if (!value.trim()) continue;
    entries.push({
      role: agentRole(pick(item, "role", "speaker", "from")),
      text: value,
      at: timestamp(pick(item, "at", "timestamp", "start", "created_at")),
    });
  }
  return cap(entries);
}

export async function downloadTranscript(url: string): Promise<TranscriptEntry[]> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("Transcript URL is invalid");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Transcript URL must use http or https");
  }

  const res = await fetch(url, { signal: AbortSignal.timeout(TRANSCRIPT_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Transcript download failed with status ${res.status}`);
  const size = Number(res.headers.get("content-length"));
  if (Number.isFinite(size) && size > MAX_TRANSCRIPT_BYTES) {
    throw new Error("Transcript is too large");
  }
  const body = await res.text();
  if (body.length > MAX_TRANSCRIPT_BYTES) throw new Error("Transcript is too large");
  try {
    return normalizeTranscript(JSON.parse(body));
  } catch {
    return normalizeTranscript(body);
  }
}

export function parseEvent(body: unknown): HeyKoalaEvent {
  return {
    type: (firstText(pick(body, "event"), pick(body, "type"), pick(body, "event_type"), pick(body, "name")) ?? "")
      .trim()
      .toLowerCase(),
    roomName: firstText(
      pick(body, "room_name"),
      pick(body, "roomName"),
      path(body, "data", "room_name"),
      path(body, "call", "room_name")
    ),
    callId: firstText(
      pick(body, "call_id"),
      pick(body, "callId"),
      path(body, "data", "call_id"),
      path(body, "call", "id")
    ),
    transcriptUrl: firstText(
      path(body, "media", "transcript_url"),
      path(body, "data", "media", "transcript_url"),
      path(body, "call", "media", "transcript_url"),
      path(body, "payload", "media", "transcript_url"),
      path(body, "analysis", "media", "transcript_url")
    ),
    summary: firstText(
      pick(body, "summary"),
      path(body, "analysis", "summary"),
      path(body, "data", "summary"),
      pick(pick(body, "summary"), "text")
    ),
    sessionId: firstText(
      path(body, "metadata", "sessionId"),
      path(body, "data", "metadata", "sessionId"),
      path(body, "call", "metadata", "sessionId")
    ),
  };
}
