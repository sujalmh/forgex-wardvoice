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
    "Extract facts from the clinician's narration and the case notes into the listed template fields. Never invent or infer facts that are not stated.",
    'Use null when a field is not stated. If the clinician explicitly says a fact is unknown or not known, write "unknown" and do not list that field as missing.',
    "Mark a field questionable when its value is incorrect, internally contradictory, irrelevant to that field, or belongs in another field. Examples: a medication recorded as a diagnosis, or a discharge date before the admission date. Do not mark a field questionable merely because it is incomplete.",
    "missing = every field that still has no usable value. complete = true only when missing and questionable are both empty.",
    "next_question = exactly one short question for the clinician about the most important missing or questionable item, phrased to be asked aloud. Empty when complete. If a value is questionable, ask for clarification and briefly name the problem.",
    "Return only one JSON object, with no prose or markdown fences.",
  ].join("\n");

  const user = [
    scope,
    `Template fields:\n${fieldLines}`,
    `Clinician narration and case notes:\n${args.source.slice(0, MAX_NOTES_CHARS) || "(none)"}`,
    ...(args.mode === "section" && args.currentValue
      ? [`Current value of this section:\n${args.currentValue}`]
      : []),
    'Return JSON exactly in this shape: {"fields": {"<template key>": string|null}, "missing": ["<template key>"], "questionable": [{"field": "<template key>", "value": string|null, "reason": string}], "complete": boolean, "next_question": string}',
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

  const missing = new Set(parsed.missing.filter((key) => keys.has(key)));
  for (const field of scoped) {
    if (!fields[field.key]?.trim()) missing.add(field.key);
  }
  const questionable = parsed.questionable
    .filter((item) => keys.has(item.field) && item.reason.trim())
    .map((item) => ({
      field: item.field,
      value: item.value ?? fields[item.field] ?? null,
      reason: item.reason.trim(),
    }));

  const complete = parsed.complete && missing.size === 0 && questionable.length === 0;
  const next = complete ? "" : parsed.next_question.trim() || nextQuestion(scoped, [...missing], questionable);
  return {
    fields,
    missing: [...missing],
    questionable,
    complete,
    next_question: next,
  };
}
