import { extractReport, improveField } from "../ai/extract";
import { complete } from "../ai/providers";
import { combinedText, createBlock, MAX_NOTES_CHARS } from "../blocks";
import { caseSourceText } from "../case-source";
import { getCase, updateCase } from "../cases";
import { saveReport } from "../reports";
import { missingTopics, reviewFlags } from "../review-flags";
import { getTemplate, type TemplateDefinition } from "../templates/registry";
import { appendTranscript, getVoiceSessionView, setVoiceStatus } from "./sessions";
import type { VoiceEndResult, VoiceSessionView, VoiceTurnResult } from "./types";

const NOTES_CAP = 12_000;
const VALUE_CAP = 1_500;
const MAX_CLINICIAN_CHARS = 4_000;
const MAX_REPLY_CHARS = 1_200;
const MAX_CLINICIAN_TURNS = 14;

const FIRST_QUESTIONS: Record<string, string> = {
  age: "How old is the patient, and what is their sex?",
  dates: "What were the admission and discharge dates?",
  diagnosis: "What is the working diagnosis?",
  meds: "What medications were given, with dose, route, and frequency?",
  labs: "Were any lab results recorded, with values and units?",
  vitals: "What were the patient's vital signs?",
  allergies: "Does the patient have any allergies, or is it NKDA?",
  followup: "What follow-up or return advice was given?",
  condition: "What was the patient's condition at discharge?",
  course: "What treatment or course did the patient receive in hospital?",
};

// Clinical safety gaps come before administrative template fields.
const TOPIC_PRIORITY = [
  "diagnosis",
  "allergies",
  "meds",
  "followup",
  "dates",
  "condition",
  "vitals",
  "labs",
  "course",
  "age",
];

const DEFAULT_QUESTION =
  "Is there anything important the notes are missing, such as allergies, medication doses, dates, or follow-up instructions?";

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

// Notes and the current report both count as known facts; asking again wastes a turn.
function gapSource(ctx: InterviewContext): string {
  return [ctx.notes, ...Object.values(ctx.data).filter((v): v is string => Boolean(v))].join("\n");
}

function nextTopic(ctx: InterviewContext): { id: string; label: string } | undefined {
  const missing = missingTopics(gapSource(ctx), ctx.data);
  return (
    TOPIC_PRIORITY.map((id) => missing.find((topic) => topic.id === id)).find(
      (topic): topic is { id: string; label: string } => topic !== undefined
    ) ?? missing[0]
  );
}

function buildFirstMessage(session: VoiceSessionView, ctx: InterviewContext): string {
  if (session.mode === "note") {
    return `Let's add a note to "${ctx.title}". What should this note record?`;
  }
  if (session.mode === "section") {
    return `Let's update the ${ctx.sectionLabel} section. What should be added or corrected?`;
  }
  const greeting = `Hi, I'm the WardVoice discharge assistant for "${ctx.title}". I'll ask one question at a time, then generate the discharge summary.`;
  const topic = nextTopic(ctx);
  return `${greeting} ${topic ? FIRST_QUESTIONS[topic.id] ?? DEFAULT_QUESTION : DEFAULT_QUESTION}`;
}

function buildSystemPrompt(session: VoiceSessionView, ctx: InterviewContext): string {
  if (session.mode === "note") {
    return [
      `You are WardVoice, the clinical note assistant for the case "${ctx.title}".`,
      "The clinician is dictating a new note through you. Ask exactly ONE focused question per turn, at most about 25 words. Never invent, assume, or add clinical facts.",
      "Capture what the clinician actually says, including relevant negatives, doses, dates, and follow-up. Ask a clarifying question only when a value or unit is ambiguous.",
      "If the clinician says they are done, says 'that is all', or asks to finish, reply with a one-line closing and set done true. After 10 clinician turns, wrap up and set done true.",
      `Today's date is ${new Date().toISOString().slice(0, 10)}.`,
      'Return JSON only: {"reply": string, "done": boolean}.',
    ].join("\n\n");
  }
  const fields = ctx.template.fields
    .map((f) => `- ${f.label} (${f.key})${f.hint ? `: ${f.hint}` : ""}`)
    .join("\n");
  const lines = [
    `You are WardVoice, the discharge-report voice assistant. You are speaking with a clinician about the case "${ctx.title}" using the template "${ctx.template.name}" v${ctx.template.version}.`,
    "Ask exactly ONE question per turn, at most about 30 words. Never invent or assume facts. Confirm ambiguous units, doses, and dates with the clinician.",
    "Explicitly ask about allergies (including NKDA), significant negatives, medications with dose, route and frequency, admission and discharge dates, the diagnosis, follow-up, and urgent-care or return instructions.",
    "Prioritize these clinical safety facts. Administrative fields (patient identity, consultants, handover names, consultation unit) must never block completion; ask for them only if the clinician offers the information.",
    "If the clinician says they are done, says 'that is all', or asks to leave fields blank, do not ask another question: reply with a one-line closing and set done true.",
    "Use the case notes and the current report as ground truth. Do not re-ask facts that are already clear. Flag missing data.",
    `Today's date is ${new Date().toISOString().slice(0, 10)}.`,
    'Return JSON only: {"reply": string, "done": boolean}. Set done true only when the major gaps are covered or the clinician says they are done. After 12 clinician turns, wrap up and set done true.',
    `Template sections:\n${fields}`,
  ];
  if (session.mode === "section") {
    lines.push(
      `The clinician wants to update only the "${ctx.sectionLabel}" section (key "${ctx.sectionKey}"). Scope every question and reply to that section and the clinician's requested changes.`
    );
    lines.push(`Current value of this section: ${cap(sectionValue(session, ctx) ?? "(empty)", VALUE_CAP)}`);
  } else {
    const values = ctx.template.fields
      .map((f) => {
        const value = ctx.data[f.key];
        return `- ${f.label}: ${value ? cap(value, VALUE_CAP) : "(missing)"}`;
      })
      .join("\n");
    lines.push(`Current report values:\n${values}`);
    const missing = missingTopics(gapSource(ctx), ctx.data);
    lines.push(
      `Missing from the notes: ${missing.length ? missing.map((t) => t.label).join(", ") : "none"}.`
    );
    const flags = reviewFlags(ctx.notes, ctx.data).map((f) => f.detail);
    if (flags.length) lines.push(`Review flags:\n${flags.map((f) => `- ${f}`).join("\n")}`);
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

export async function startInterview(sessionId: string): Promise<string> {
  const { firstMessage } = await getInterviewConfig(sessionId);
  await appendTranscript(sessionId, [
    { role: "agent", text: firstMessage, at: new Date().toISOString() },
  ]);
  return firstMessage;
}

function parseTurn(raw: string): VoiceTurnResult {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Voice assistant returned invalid JSON");
  const parsed = JSON.parse(raw.slice(start, end + 1)) as { reply?: unknown; done?: unknown };
  if (typeof parsed.reply !== "string") throw new Error("Voice assistant returned no reply");
  const reply = parsed.reply.trim();
  if (!reply || reply.length > MAX_REPLY_CHARS) throw new Error("Voice assistant reply is invalid");
  if (typeof parsed.done !== "boolean") throw new Error("Voice assistant reply has no done flag");
  return { reply, done: parsed.done };
}

export async function respondToClinician(sessionId: string, text: string): Promise<VoiceTurnResult> {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("Clinician reply is empty");
  if (trimmed.length > MAX_CLINICIAN_CHARS) throw new Error("Clinician reply is too long");
  const session = await getVoiceSessionView(sessionId);
  if (!session) throw new Error("Voice session not found");
  if (session.status !== "active") throw new Error("Voice session is not active");
  const { systemPrompt } = await getInterviewConfig(sessionId);
  const clinicianEntry = {
    role: "clinician" as const,
    text: trimmed,
    at: new Date().toISOString(),
  };
  const pending = [...session.transcript, clinicianEntry];
  const conversation = pending
    .map((e) => `${e.role === "clinician" ? "Clinician" : "WardVoice"}: ${e.text}`)
    .join("\n");
  const request = {
    system: systemPrompt,
    sessionId,
    json: true,
    messages: [
      {
        role: "user" as const,
        content: `Conversation so far:\n${conversation}\n\nAsk the next single question. Return only the JSON object.`,
      },
    ],
  };
  let turn: VoiceTurnResult;
  const first = await complete(request);
  try {
    turn = parseTurn(first);
  } catch {
    // One retry only when the model output is not valid JSON.
    turn = parseTurn(await complete(request));
  }
  const clinicianTurns = pending.filter((e) => e.role === "clinician").length;
  const done = turn.done || clinicianTurns >= MAX_CLINICIAN_TURNS;
  // Persist the exchange only after the model answered, so a failed turn can be
  // retried without duplicating the clinician's speech.
  await appendTranscript(sessionId, [
    clinicianEntry,
    { role: "agent", text: turn.reply, at: new Date().toISOString() },
  ]);
  return { reply: turn.reply, done };
}

export async function completeVoiceSession(sessionId: string): Promise<VoiceEndResult> {
  const session = await getVoiceSessionView(sessionId);
  if (!session) throw new Error("Voice session not found");
  if (session.status === "completed") throw new Error("Voice session is already completed");
  if (!["active", "processing", "analyzing"].includes(session.status)) {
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
