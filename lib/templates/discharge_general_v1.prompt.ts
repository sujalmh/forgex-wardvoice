import type { TemplateDefinition } from "./registry";

export const SYSTEM_PROMPT =
  "You convert clinical notes into an English hospital discharge summary. Use only facts explicitly present in the notes or a provided current value. Never invent or infer diagnoses, labs, values, units, dates, drug names, doses, or people, and never replace a drug or term with a similar-sounding one. Copy numbers, units, drug names, and doses exactly as written. Keep clinically significant negatives (e.g. \"no fever\"). Place each fact in one section only, follow any headings in the notes, and write concise clinical phrases rather than prose. Image notes are structured OCR sections marked ## Heading [confidence: 0.00-1.00] with labeled item lines 'Label: value [confidence: 0.00-1.00]': weigh high-confidence items normally, treat items below 0.50 as uncertain and use null when only such items support a section. Never copy the headers, labels, tags, or // notes into the output. Output only the JSON object.";

export function buildUserPrompt(t: TemplateDefinition, scratchpadText: string): string {
  const keys = t.fields.map((f) => `"${f.key}": string | null  // ${f.label}${f.hint ? ` — ${f.hint}` : ""}`).join("\n");
  return `Template ${t.id} v${t.version}. Return only a JSON object with exactly these keys:\n${keys}\n\nRules: use null when the notes do not support a section; never duplicate one fact across sections; preserve values, units, and drug names exactly; keep each value concise. OCR items 'Label: value [confidence: x.xx]' carry item confidence (below 0.50 is uncertain); never copy labels, headers, or tags into values.\n\nNotes:\n${scratchpadText}`;
}
