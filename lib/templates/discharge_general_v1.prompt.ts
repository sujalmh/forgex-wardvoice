import type { TemplateDefinition } from "./registry";

export const SYSTEM_PROMPT =
  "You extract an English hospital discharge report from a scratchpad. Output only JSON matching the schema. Use null for missing info. Never invent labs, medicines, doses, dates, or names. Keep values concise and clinical.";

export function buildUserPrompt(t: TemplateDefinition, scratchpadText: string): string {
  const keys = t.fields.map((f) => `"${f.key}": string | null  // ${f.label}`).join("\n");
  return `Template ${t.id} v${t.version}. Return ONLY a JSON object with exactly these keys:\n${keys}\n\nRules: use null for missing info. Never invent labs, medicines, doses, dates, or names. Keep values concise and clinical.\n\nScratchpad:\n${scratchpadText}`;
}
