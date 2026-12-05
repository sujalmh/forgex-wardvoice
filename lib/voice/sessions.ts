import { randomBytes } from "node:crypto";
import { prisma } from "../db";
import type {
  TranscriptEntry,
  VoiceAnalysis,
  VoiceMode,
  VoiceProviderName,
  VoiceSessionView,
  VoiceStatus,
  VoiceSummary,
} from "./types";

export function parseTranscript(value: unknown): TranscriptEntry[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const { role, text, at, segmentId } = entry as Record<string, unknown>;
    if ((role !== "agent" && role !== "clinician") || typeof text !== "string" || typeof at !== "string") return [];
    return [{ role, text, at, ...(typeof segmentId === "string" ? { segmentId } : {}) }];
  });
}

function asSummary(value: unknown): VoiceSummary {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const s = value as Record<string, unknown>;
  const summary: VoiceSummary = {};
  if (typeof s.reportId === "string") summary.reportId = s.reportId;
  if (typeof s.value === "string" || s.value === null) summary.value = s.value;
  if (typeof s.currentValue === "string" || s.currentValue === null) summary.currentValue = s.currentValue;
  if (typeof s.noteId === "string") summary.noteId = s.noteId;
  if (typeof s.error === "string") summary.error = s.error;
  if (typeof s.analyzeToken === "string") summary.analyzeToken = s.analyzeToken;
  if (s.analysis && typeof s.analysis === "object" && !Array.isArray(s.analysis)) {
    summary.analysis = s.analysis as VoiceAnalysis;
  }
  if (typeof s.endRequested === "boolean") summary.endRequested = s.endRequested;
  return summary;
}

function toView(row: {
  id: string;
  caseId: string;
  provider: string;
  mode: string;
  sectionKey: string | null;
  status: string;
  transcript: unknown;
  summary: unknown;
  createdAt: Date;
  endedAt: Date | null;
}): VoiceSessionView {
  return {
    id: row.id,
    caseId: row.caseId,
    provider: "heykhoala",
    mode: row.mode as VoiceMode,
    sectionKey: row.sectionKey,
    status: row.status as VoiceStatus,
    transcript: parseTranscript(row.transcript),
    summary: asSummary(row.summary),
    createdAt: row.createdAt.toISOString(),
    endedAt: row.endedAt ? row.endedAt.toISOString() : null,
  };
}

export async function createVoiceSession(input: {
  caseId: string;
  provider: VoiceProviderName;
  mode: VoiceMode;
  sectionKey?: string;
  currentValue?: string | null;
}): Promise<VoiceSessionView> {
  const summary: VoiceSummary = { analyzeToken: randomBytes(24).toString("base64url") };
  if (input.mode === "section") summary.currentValue = input.currentValue ?? null;
  const row = await prisma.voiceSession.create({
    data: {
      caseId: input.caseId,
      provider: input.provider,
      mode: input.mode,
      sectionKey: input.sectionKey ?? null,
      summary,
    },
  });
  return toView(row);
}

export async function getVoiceSessionView(id: string): Promise<VoiceSessionView | null> {
  const row = await prisma.voiceSession.findUnique({ where: { id } });
  return row ? toView(row) : null;
}

export async function findOpenVoiceSession(
  caseId: string,
  mode: VoiceMode
): Promise<VoiceSessionView | null> {
  const row = await prisma.voiceSession.findFirst({
    where: {
      caseId,
      mode,
      status: { in: ["active", "processing"] },
    },
    orderBy: { createdAt: "desc" },
  });
  return row ? toView(row) : null;
}

export async function setVoiceTranscript(id: string, entries: TranscriptEntry[]): Promise<void> {
  await prisma.voiceSession.update({ where: { id }, data: { transcript: entries } });
}

export async function setVoiceAnalysis(id: string, analysis: VoiceAnalysis): Promise<void> {
  const row = await prisma.voiceSession.findUnique({ where: { id }, select: { summary: true } });
  if (!row) throw new Error("Voice session not found");
  await prisma.voiceSession.update({
    where: { id },
    data: { summary: { ...asSummary(row.summary), analysis } },
  });
}

export async function setVoiceEndRequested(id: string): Promise<void> {
  const row = await prisma.voiceSession.findUnique({ where: { id }, select: { summary: true } });
  if (!row) throw new Error("Voice session not found");
  await prisma.voiceSession.update({
    where: { id },
    data: { summary: { ...asSummary(row.summary), endRequested: true } },
  });
}

export async function setVoiceRoomName(id: string, roomName: string): Promise<void> {
  await prisma.voiceSession.update({ where: { id }, data: { roomName } });
}

export async function setVoiceStatus(
  id: string,
  status: VoiceStatus,
  patch?: VoiceSummary
): Promise<VoiceSessionView> {
  const current = await prisma.voiceSession.findUnique({ where: { id }, select: { summary: true } });
  if (!current) throw new Error("Voice session not found");
  const row = await prisma.voiceSession.update({
    where: { id },
    data: {
      status,
      summary: patch ? { ...asSummary(current.summary), ...patch } : undefined,
      ...(status === "completed" || status === "failed" ? { endedAt: new Date() } : {}),
    },
  });
  return toView(row);
}

export async function findVoiceSessionByRoom(roomName: string): Promise<VoiceSessionView | null> {
  const row = await prisma.voiceSession.findUnique({ where: { roomName } });
  return row ? toView(row) : null;
}
