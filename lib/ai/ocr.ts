import OpenAI from "openai";
import { z } from "zod";
import { config } from "../config";

export function imageOcrEnabled(): boolean {
  return config.imageOcrProvider !== "" && config.imageOcrModel !== "";
}

// Shared medical-transcription rules for both vision paths: the vision-test
// page and production OCR (image blocks) run the same pipeline.
const MEDICAL_RULES =
  "You are an expert medical transcriptionist reading a photographed clinical document, often in a doctor's handwriting. Transcribe the text exactly as written, including medical abbreviations, drug names, strengths, and dose notations (for example 1-0-1, 5% DNS). Preserve line breaks, headings, lists, and table rows. Never summarize, translate, correct, complete, or infer missing content. If a character or word is illegible, write [illegible] instead of guessing. Never invent labs, medicines, doses, dates, or names.";

// Production OCR prompt: rules + main-page focus + per-section confidence
// JSON so report generation has context. Sections (not lines): models chunk
// semantic regions reliably but fake per-line precision. Annotation deferred:
// optional note per section.
const OCR_SYSTEM_PROMPT =
  `${MEDICAL_RULES} Identify the single main in-focus page filling most of the frame and transcribe ONLY that page. Ignore folded-over sheets, background pages, desk, hands, and staples. Organize the transcription into sections using the document's own headings (for example Patient Details, Complaints, History, Examination, Investigations, Treatment, Medications); use a generic heading only when the page has none. For each section estimate confidence 0.0-1.0 for the section as a whole (1.0 printed and clear, 0.7-0.9 legible handwriting, below 0.5 partly illegible or guessed). Output ONLY a JSON object {"sections": [{"heading": string, "text": string, "confidence": number}]} with confidence rounded to 2 decimals.`;

const INSTRUCTION = "Transcribe the text in this image.";

const OcrJson = z.object({
  sections: z.array(
    z.object({
      heading: z.string(),
      text: z.string(),
      confidence: z.number().min(0).max(1),
      // Future: mandatory annotation (legibility / location / clinical flag).
      note: z.string().optional(),
    })
  ),
});

function stripFences(s: string): string {
  const t = s.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const a = t.indexOf("{");
  const b = t.lastIndexOf("}");
  return a >= 0 && b > a ? t.slice(a, b + 1) : t;
}

function formatSection(heading: string, text: string, confidence: number, note?: string): string {
  const conf = Math.min(1, Math.max(0, confidence)).toFixed(2);
  const head = heading.trim() || "Untitled section";
  // Optional note serialized inline so a future mandatory-annotation
  // pass needs no format change; omitted when absent.
  const tag = note && note.trim() ? `## ${head} [confidence: ${conf}] // ${note.trim()}` : `## ${head} [confidence: ${conf}]`;
  const body = text
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((l) => l.trim())
    .join("\n");
  return body ? `${tag}\n${body}` : tag;
}

function visionClient(apiKey: string, baseURL: string | undefined, sessionId?: string) {
  return new OpenAI({
    apiKey,
    baseURL,
    defaultHeaders: sessionId ? { "x-opencode-session": sessionId } : undefined,
  });
}

// Single OCR pipeline shared by image blocks and the vision-test page: same
// prompt, same per-section confidence format. Only the model (and creds)
// differ, so the test page shows exactly what production would store.
export async function ocrImage(image: Buffer, mimeType: string, sessionId?: string): Promise<string> {
  if (config.imageOcrProvider !== "openai") throw new Error("Image OCR provider is not configured");
  return ocrWithModel(
    config.imageOcrModel,
    image,
    mimeType,
    config.imageOcrApiKey || config.llmApiKey,
    config.imageOcrBaseUrl || config.llmBaseUrl,
    sessionId
  );
}

async function ocrWithModel(
  model: string,
  image: Buffer,
  mimeType: string,
  apiKey: string,
  baseURL: string | undefined,
  sessionId?: string
): Promise<string> {
  const mime = mimeType.split(";")[0].trim().toLowerCase();
  const res = await visionClient(apiKey, baseURL, sessionId).chat.completions.create({
    model,
    messages: [
      { role: "system", content: OCR_SYSTEM_PROMPT },
      {
        role: "user",
        content: [
          { type: "text", text: INSTRUCTION },
          { type: "image_url", image_url: { url: `data:${mime};base64,${image.toString("base64")}` } },
        ],
      },
    ],
    response_format: { type: "json_object" },
  });
  const raw = res.choices[0]?.message?.content ?? "";
  try {
    const parsed = OcrJson.parse(JSON.parse(stripFences(raw)));
    const lines = parsed.sections
      .map((s) => formatSection(s.heading, s.text, s.confidence, s.note))
      .filter(Boolean)
      .join("\n\n");
    // Fall back to raw text if the model returned no usable sections.
    return lines.trim() || raw.trim();
  } catch {
    // Backward compatible: keep plain transcription when JSON parse fails.
    return raw.trim();
  }
}

// The Go /models endpoint carries no modality metadata, so the vision test
// page lists every available model and lets the tester pick.
export async function listModels(): Promise<string[]> {
  const res = await visionClient(config.llmApiKey, config.llmBaseUrl).models.list();
  return res.data.map((m) => m.id).sort();
}

export function testVisionModel(model: string, image: Buffer, mimeType: string, sessionId: string): Promise<string> {
  return ocrWithModel(model, image, mimeType, config.llmApiKey, config.llmBaseUrl, sessionId);
}
