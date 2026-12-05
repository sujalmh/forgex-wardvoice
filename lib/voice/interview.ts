import { extractReport, improveField } from "../ai/extract";
import { combinedText, createBlock, MAX_NOTES_CHARS } from "../blocks";
import { caseSourceText } from "../case-source";
import { getCase, updateCase } from "../cases";
import { saveReport } from "../reports";
import { getTemplate, type TemplateDefinition } from "../templates/registry";
import { getVoiceSessionView, setVoiceStatus } from "./sessions";
import type { VoiceEndResult, VoiceSessionView } from "./types";

const NOTES_CAP = 12_000;
const VALUE_CAP = 1_500;

type InterviewContext = {
  title: string;
  template: TemplateDefinition;
  notes: string;
  data: Record<string, string | null>;
  sectionKey: string | null;
  sectionLabel: string | null;
};

function cap(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function asRecord(value: unknown): Record<string, string | null> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, string | null>;
}

function asApprovals(value: unknown): Record<string, boolean> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, boolean>;
}

function noteTitle(text: string): string {
  const first = text.trim().split(/(?<=[.!?])\s+/)[0] ?? text.trim();
  const cleaned = first.replace(/^note[:\s-]*/i, "").trim() || "Voice note";
  return cleaned.length > 90 ? `${cleaned.slice(0, 89).trimEnd()}…` : cleaned;
}

async function loadContext(session: VoiceSessionView): Promise<InterviewContext> {
  const kase = await getCase(session.caseId);
  if (!kase) throw new Error("Case not found");
  const template = getTemplate(kase.templateId);
  const notes = combinedText(kase.blocks);
  const report = kase.reports[0];
  let sectionKey: string | null = null;
  let sectionLabel: string | null = null;
  if (session.mode === "section") {
    const field = session.sectionKey
      ? template.fields.find((f) => f.key === session.sectionKey)
      : undefined;
    if (!field) throw new Error("Voice session section is not in the template");
    sectionKey = field.key;
    sectionLabel = field.label;
  }
  return { title: kase.title, template, notes, data: asRecord(report?.data), sectionKey, sectionLabel };
}

function sectionValue(session: VoiceSessionView, ctx: InterviewContext): string | null {
  if (!ctx.sectionKey) return null;
  return session.summary.currentValue !== undefined
    ? session.summary.currentValue
    : ctx.data[ctx.sectionKey] ?? null;
}

function buildFirstMessage(session: VoiceSessionView, ctx: InterviewContext): string {
  if (session.mode === "note") {
    return `Let's add a note to "${ctx.title}". Please dictate everything you want the note to contain; I'll listen first and ask only if something is unclear.`;
  }
  const target = session.mode === "section" ? `the ${ctx.sectionLabel} section` : "this case";
  return `Please tell me everything about ${target} in your own words. I'll listen first, then ask only for what's missing or unclear.`;
}

function buildSystemPrompt(session: VoiceSessionView, ctx: InterviewContext): string {
  const today = new Date().toISOString().slice(0, 10);
  if (session.mode === "note") {
    return [
      `You are WardVoice, the clinical note assistant for the case "${ctx.title}".`,
      "The clinician is dictating a new note. Listen and capture exactly what they say; do not ask discharge-report template questions or present a checklist.",
      "Ask a short clarifying question only when a value, unit, or meaning is ambiguous. Never invent or add clinical facts.",
      "When the clinician says no, done, stop, finish, or that's all, do not ask another question: give a one-line closing, finish speaking, then call end_call.",
      `Today's date is ${today}.`,
    ].join("\n\n");
  }

  const scope =
    session.mode === "section"
      ? `This room is scoped to the "${ctx.sectionLabel}" section. analyze_case is scoped to that section; do not ask about other sections.`
      : "This room covers the full discharge report.";
  const lines = [
    `You are WardVoice, the discharge-report voice assistant for the case "${ctx.title}" using the template "${ctx.template.name}" v${ctx.template.version}.`,
    "Phase 1 — open narration. Your opening message already greets the clinician and invites them to say everything in their own words; it also says you will listen first, then ask only for what is missing or unclear. Do not add another greeting.",
    "Do not ask any template field questions or present a checklist during this phase. Let the clinician finish. Ask exactly once whether there is anything else. Do not ask a second confirmation.",
    "If the answer to that single 'anything else?' is no, call analyze_case once, then give a brief summary and call end_call; do not ask another question.",
    "Phase 2 — targeted follow-ups. Call analyze_case after the narration and after every answer. Ask only its next_question, one short question at a time.",
    "If a short answer resolves a questionable value, update it and clear it. If the clinician says a value is fine, leave it, or does not know, accept it and move on; never ask that field again. Do not ask 'are you sure' and do not repeat a question.",
    "If the clinician says no, done, stop, finish, or that's all at any point, stop immediately: give a brief goodbye, finish speaking, then call end_call. Do not ask another question or re-confirm.",
    "When analyze_case says complete, give a brief summary and call end_call only after the goodbye. If the clinician stops early, finish with what is known, finish speaking, then call end_call.",
    "Never invent or infer clinical facts. Use the case notes and the current report only as context.",
    scope,
    `Today's date is ${today}.`,
  ];
  if (session.mode === "section") {
    lines.push(`Current value of this section: ${cap(sectionValue(session, ctx) ?? "(empty)", VALUE_CAP)}`);
  }
  lines.push(`Case notes:\n${cap(ctx.notes, NOTES_CAP) || "(none)"}`);
  return lines.join("\n\n");
}

export async function getInterviewConfig(
  sessionId: string
): Promise<{ systemPrompt: string; firstMessage: string }> {
  const session = await getVoiceSessionView(sessionId);
  if (!session) throw new Error("Voice session not found");
  const ctx = await loadContext(session);
  return { systemPrompt: buildSystemPrompt(session, ctx), firstMessage: buildFirstMessage(session, ctx) };
}

export async function completeVoiceSession(sessionId: string): Promise<VoiceEndResult> {
  const session = await getVoiceSessionView(sessionId);
  if (!session) throw new Error("Voice session not found");
  if (session.status === "completed") throw new Error("Voice session is already completed");
  if (!["active", "processing"].includes(session.status)) {
    throw new Error(`Voice session cannot be completed from status ${session.status}`);
  }
  try {
    const kase = await getCase(session.caseId);
    if (!kase) throw new Error("Case not found");
    // Include this room's clinician turns before it is marked completed; prior
    // completed intake rooms are already in the shared source.
    const source = (await caseSourceText(session.caseId, session.id)).slice(0, MAX_NOTES_CHARS);

    if (session.mode === "note") {
      const clinicianTurns = session.transcript
        .filter((entry) => entry.role === "clinician")
        .map((entry) => entry.text.trim())
        .filter(Boolean);
      if (!clinicianTurns.length) {
        await setVoiceStatus(sessionId, "completed");
        return { status: "completed" };
      }
      const text = clinicianTurns.join("\n").slice(0, 100_000);
      const block = await createBlock(kase.id, { kind: "text", title: noteTitle(text), text });
      await setVoiceStatus(sessionId, "completed", { noteId: block.id });
      return {
        status: "completed",
        note: {
          id: block.id,
          kind: block.kind,
          title: block.title,
          text: block.text,
          audioPath: block.audioPath,
          imagePath: block.imagePath,
          position: block.position,
          createdAt: block.createdAt.toISOString(),
        },
      };
    }

    if (session.mode === "intake") {
      const template = getTemplate(kase.templateId);
      const data = await extractReport(source, template.id, sessionId);
      await updateCase(kase.id, { status: "ready" });
      const report = await saveReport(kase.id, template.id, template.version, data, {});
      await setVoiceStatus(sessionId, "completed", { reportId: report.id });
      return {
        status: "completed",
        report: {
          id: report.id,
          data: asRecord(report.data),
          approvals: asApprovals(report.approvals),
          updatedAt: report.updatedAt.toISOString(),
        },
      };
    }

    const report = kase.reports[0];
    if (!report) throw new Error("Generate a discharge report before updating a section");
    const key = session.sectionKey;
    if (!key) throw new Error("Voice session has no section");
    const field = getTemplate(report.templateId).fields.find((f) => f.key === key);
    if (!field) throw new Error(`Unknown section ${key}`);
    const reportData = asRecord(report.data);
    const current =
      session.summary.currentValue !== undefined
        ? session.summary.currentValue
        : reportData[key] ?? null;
    const feedback = `Update only the "${field.label}" section from the clinician discussion in the notes. Keep accurate existing content, change only what was discussed, and never invent facts.`;
    const value = await improveField(source, current, feedback, report.templateId, key, sessionId);
    const data = { ...reportData, [key]: value };
    const approvals = { ...asApprovals(report.approvals), [key]: false };
    const updated = await saveReport(report.caseId, report.templateId, report.templateVersion, data, approvals);
    await setVoiceStatus(sessionId, "completed", { reportId: updated.id, value });
    return { status: "completed", value };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await setVoiceStatus(sessionId, "failed", { error: message.slice(0, 300) }).catch(() => {});
    throw e;
  }
}
