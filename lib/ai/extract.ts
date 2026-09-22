import OpenAI from "openai";
import { z } from "zod";
import { config } from "../config";
import { getTemplate, getPrompt } from "../templates/registry";
import { zodForTemplate } from "../templates/validation";

function stripFences(s: string): string {
  const t = s.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const a = t.indexOf("{");
  const b = t.lastIndexOf("}");
  return a >= 0 && b > a ? t.slice(a, b + 1) : t;
}

function llmClient(sessionId?: string) {
  return new OpenAI({
    apiKey: config.llmApiKey,
    baseURL: config.llmBaseUrl,
    defaultHeaders: sessionId ? { "x-opencode-session": sessionId } : undefined,
  });
}

export async function extractReport(scratchpadText: string, templateId: string, sessionId?: string) {
  if (!scratchpadText.trim()) throw new Error("Scratchpad is empty");
  const template = getTemplate(templateId);
  const { SYSTEM_PROMPT, buildUserPrompt } = getPrompt(templateId);
  const res = await llmClient(sessionId).chat.completions.create({
    model: config.llmModel,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: buildUserPrompt(template, scratchpadText) },
    ],
    response_format: { type: "json_object" },
  });
  const text = res.choices[0]?.message?.content ?? "{}";
  return zodForTemplate(template).parse(JSON.parse(stripFences(text)));
}

export async function improveField(
  scratchpadText: string,
  current: string | null,
  feedback: string,
  templateId: string,
  key: string,
  sessionId?: string
): Promise<string | null> {
  if (!scratchpadText.trim()) throw new Error("Scratchpad is empty");
  if (!feedback.trim()) throw new Error("Feedback is empty");
  const template = getTemplate(templateId);
  const field = template.fields.find((f) => f.key === key);
  if (!field) throw new Error(`Unknown field ${key}`);
  const { SYSTEM_PROMPT } = getPrompt(templateId);
  const res = await llmClient(sessionId).chat.completions.create({
    model: config.llmModel,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: `Template ${template.id} v${template.version}. Revise only the discharge-report section "${field.label}" (key "${field.key}") to satisfy the clinician's feedback. Change only what the feedback requires and keep all other accurate content from the current value. Ground every fact in the notes or the current value; never invent labs, medicines, doses, dates, or names, and never replace a drug or term with a similar-sounding one. Return only a JSON object {"value": string|null} with the full revised section, or {"value": null} only if the section should be empty.\n\nNotes:\n${scratchpadText}\n\nCurrent value:\n${current ?? "(empty)"}\n\nClinician feedback:\n${feedback}`,
      },
    ],
    response_format: { type: "json_object" },
  });
  const text = res.choices[0]?.message?.content ?? "{}";
  return z.object({ value: z.string().nullable() }).parse(JSON.parse(stripFences(text))).value;
}
