import { z } from "zod";
import { config } from "../config";
import { chat } from "../ai/chat";
import { MAX_NOTES_CHARS } from "../blocks";
import type { TemplateDefinition } from "../templates/registry";
import type { VoiceAnalysis } from "./types";

const Questionable = z.object({
  field: z.string(),
  value: z.string().nullable().optional(),
  reason: z.string(),
});

const RawAnalysis = z.object({
  fields: z.record(z.string(), z.string().nullable()).default({}),
  missing: z.array(z.string()).default([]),
  questionable: z.array(Questionable).default([]),
  accepted: z.array(z.string()).default([]),
  complete: z.boolean().default(false),
  next_question: z.string().default(""),
});

function stripFences(s: string): string {
  const t = s.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const a = t.indexOf("{");
  const b = t.lastIndexOf("}");
  return a >= 0 && b > a ? t.slice(a, b + 1) : t;
}

function nextQuestion(
  fields: TemplateDefinition["fields"],
  missing: string[],
  questionable: VoiceAnalysis["questionable"]
): string {
  const target = questionable[0]?.field ?? missing[0];
  if (!target) return "";
  const label = fields.find((field) => field.key === target)?.label ?? target;
  return questionable.length ? `Can you clarify the ${label}?` : `What is the ${label}?`;
}

export async function analyzeCase(args: {
  template: TemplateDefinition;
  mode: "intake" | "section" | "note";
  sectionKey?: string | null;
  sectionLabel?: string;
  currentValue?: string | null;
  source: string;
  conversation: string;
  lastQuestion: string;
  previousAccepted: string[];
  sessionId: string;
}): Promise<VoiceAnalysis> {
  const scoped =
    args.mode === "section" && args.sectionKey
      ? args.template.fields.filter((field) => field.key === args.sectionKey)
      : args.template.fields;
  if (!scoped.length) throw new Error("Unknown template section");

  const fieldLines = scoped
    .map((field) => `- ${field.label} [key: ${field.key}]${field.hint ? `: ${field.hint}` : ""}`)
    .join("\n");
  const scope =
    args.mode === "section"
      ? `Only the "${args.sectionLabel ?? args.sectionKey}" section is in scope. Ignore every other template field.`
      : "Analyze the whole discharge template.";

  const system = [
    "You are a clinical documentation analyst for an English discharge report.",
    "Extract facts from the conversation and case notes into the listed template fields. Never invent or infer facts that are not stated.",
    'Use null when a field is not stated. If the clinician explicitly says a fact is unknown or not known, write "unknown" and do not list that field as missing.',
    "Mark a field questionable only when its value is clinically or materially incorrect, internally contradictory, irrelevant to that field, or belongs in another field. Paraphrases, synonyms, rounding, and equivalent time expressions are not questionable. For example, 'more than a week' and 'past one week' are equivalent; never ask the clinician to confirm a clear statement.",
    "Use the conversation order and the most recent assistant question to interpret short answers such as 'one week', 'yes', or 'no'. A short answer usually answers the most recent question.",
    "missing = every field that still has no usable value and is not accepted/unknown. accepted = fields the clinician has accepted, said were fine/leave it, or said are unknown; never ask for an accepted field again. Keep any accepted value.",
    "complete = true only when there are no unresolved missing or questionable fields. next_question = exactly one short question about the most important unresolved missing or questionable field; empty when complete. Do not repeat a question that the conversation already answers.",
    "Return only one JSON object, with no prose or markdown fences.",
  ].join("\n");

  const user = [
    scope,
    `Template fields:\n${fieldLines}`,
    `Conversation so far:\n${args.conversation || "(none)"}`,
    `Most recent assistant question:\n${args.lastQuestion || "(none)"}`,
    `Case notes and prior clinical context:\n${args.source.slice(0, MAX_NOTES_CHARS) || "(none)"}`,
    ...(args.mode === "section" && args.currentValue
      ? [`Current value of this section:\n${args.currentValue}`]
      : []),
    `Previously accepted or unknown fields:\n${args.previousAccepted.join(", ") || "(none)"}`,
    'Return JSON exactly in this shape: {"fields": {"<template key>": string|null}, "missing": ["<template key>"], "questionable": [{"field": "<template key>", "value": string|null, "reason": string}], "accepted": ["<template key>"], "complete": boolean, "next_question": string}',
  ].join("\n\n");

  const raw = await chat({
    model: config.llmModel,
    sessionId: args.sessionId,
    json: true,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  });
  const parsed = RawAnalysis.parse(JSON.parse(stripFences(raw)));
  const keys = new Set(scoped.map((field) => field.key));
  const fields: Record<string, string | null> = {};
  for (const field of scoped) {
    const value = parsed.fields[field.key];
    fields[field.key] = typeof value === "string" ? value : null;
  }

  const accepted = new Set(args.previousAccepted.filter((key) => keys.has(key)));
  for (const key of parsed.accepted) if (keys.has(key)) accepted.add(key);

  const missing = new Set(parsed.missing.filter((key) => keys.has(key) && !accepted.has(key)));
  for (const field of scoped) {
    if (!accepted.has(field.key) && !fields[field.key]?.trim()) missing.add(field.key);
  }
  const questionable = parsed.questionable
    .filter((item) => keys.has(item.field) && !accepted.has(item.field) && item.reason.trim())
    .map((item) => ({
      field: item.field,
      value: item.value ?? fields[item.field] ?? null,
      reason: item.reason.trim(),
    }));

  const complete = missing.size === 0 && questionable.length === 0;
  const next = complete ? "" : parsed.next_question.trim() || nextQuestion(scoped, [...missing], questionable);
  return {
    fields,
    missing: [...missing],
    questionable,
    accepted: [...accepted],
    complete,
    next_question: next,
  };
}
