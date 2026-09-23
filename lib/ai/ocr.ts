import OpenAI from "openai";
import { z } from "zod";
import { config } from "../config";

export function imageOcrEnabled(): boolean {
  return config.imageOcrProvider !== "" && config.imageOcrModel !== "";
}

// Shared medical-transcription rules for both vision paths: raw model
// comparison (vision-test) and production OCR (image blocks).
const MEDICAL_RULES =
  "You are an expert medical transcriptionist reading a photographed clinical document, often in a doctor's handwriting. Transcribe the text exactly as written, including medical abbreviations, drug names, strengths, and dose notations (for example 1-0-1, 5% DNS). Preserve line breaks, headings, lists, and table rows. Never summarize, translate, correct, complete, or infer missing content. If a character or word is illegible, write [illegible] instead of guessing. Never invent labs, medicines, doses, dates, or names.";

// Raw transcription for the vision-test page.
const SYSTEM_PROMPT = `${MEDICAL_RULES} Return only the transcription, with no commentary.`;

// Production OCR: same rules + main-page focus + per-unit confidence JSON so
// report generation has context. Annotation deferred: optional note per unit.
const OCR_SYSTEM_PROMPT =
  `${MEDICAL_RULES} Identify the single main in-focus page filling most of the frame and transcribe ONLY that page. Ignore folded-over sheets, background pages, desk, hands, and staples. Split the transcription into extraction units (one per visual line, row, or box). For each unit estimate confidence 0.0-1.0 (1.0 printed and clear, 0.7-0.9 legible handwriting, below 0.5 a guess or partly illegible). Output ONLY a JSON object {"units": [{"text": string, "confidence": number}]} with confidence rounded to 2 decimals.`;

const INSTRUCTION = "Transcribe the text in this image.";

const OcrJson = z.object({
  units: z.array(
    z.object({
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

function formatUnit(text: string, confidence: number, note?: string): string {
  const conf = Math.min(1, Math.max(0, confidence)).toFixed(2);
  return text
    .split("\n")
    .map((line) => {
      const t = line.trimEnd();
      if (!t.trim()) return "";
      // Optional note serialized inline so a future mandatory-annotation
      // pass needs no format change; omitted when absent.
      return note && note.trim() ? `[${conf}] ${t} // ${note.trim()}` : `[${conf}] ${t}`;
    })
    .filter((l) => l)
    .join("\n");
}

function visionClient(apiKey: string, baseURL: string | undefined, sessionId?: string) {
  return new OpenAI({
    apiKey,
    baseURL,
    defaultHeaders: sessionId ? { "x-opencode-session": sessionId } : undefined,
  });
}

async function transcribe(
  model: string,
  image: Buffer,
  mimeType: string,
  apiKey: string,
  baseURL: string | undefined,
  system: string,
  sessionId?: string,
  json = false
): Promise<string> {
  const mime = mimeType.split(";")[0].trim().toLowerCase();
  const res = await visionClient(apiKey, baseURL, sessionId).chat.completions.create({
    model,
    messages: [
      { role: "system", content: system },
      {
        role: "user",
        content: [
          { type: "text", text: INSTRUCTION },
          { type: "image_url", image_url: { url: `data:${mime};base64,${image.toString("base64")}` } },
        ],
      },
    ],
    ...(json ? { response_format: { type: "json_object" as const } } : {}),
  });
  return res.choices[0]?.message?.content ?? "";
}

export async function ocrImage(image: Buffer, mimeType: string, sessionId?: string): Promise<string> {
  if (config.imageOcrProvider !== "openai") throw new Error("Image OCR provider is not configured");
  const raw = await transcribe(
    config.imageOcrModel,
    image,
    mimeType,
    config.imageOcrApiKey || config.llmApiKey,
    config.imageOcrBaseUrl || config.llmBaseUrl,
    OCR_SYSTEM_PROMPT,
    sessionId,
    true
  );
  try {
    const parsed = OcrJson.parse(JSON.parse(stripFences(raw)));
    const lines = parsed.units
      .map((u) => formatUnit(u.text, u.confidence, u.note))
      .filter(Boolean)
      .join("\n");
    // Fall back to raw text if the model returned no usable units.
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
  return transcribe(model, image, mimeType, config.llmApiKey, config.llmBaseUrl, SYSTEM_PROMPT, sessionId);
}
