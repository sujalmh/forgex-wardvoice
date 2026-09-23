import OpenAI from "openai";
import { z } from "zod";
import { config } from "../config";

export function imageOcrEnabled(): boolean {
  return config.imageOcrProvider !== "" && config.imageOcrModel !== "";
}

// Main-page focus + handwriting transcription preserved from the working
// prompt. Per-unit confidence gives downstream report generation context.
// Annotation is deferred: schema accepts an optional note per unit so a
// mandatory-annotation pass can be enabled later without changing storage.
const INSTRUCTION =
  "Transcribe the photo of stapled clinical sheets. Identify the single main in-focus page filling most of the frame and transcribe ONLY that page. Ignore folded-over sheets, background pages, desk, hands, and staples. Transcribe every legible character from the main page, including handwritten and printed text. Preserve line breaks, headings, lists, and table rows. Never summarize, translate, or add facts not visible. Split the transcription into extraction units (one per visual line, row, or box). For each unit estimate confidence 0.0-1.0 (1.0 printed and clear, 0.7-0.9 legible handwriting, below 0.5 a guess or partly illegible). Output ONLY a JSON object {\"units\": [{\"text\": string, \"confidence\": number}]} with confidence rounded to 2 decimals.";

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

export async function ocrImage(image: Buffer, mimeType: string): Promise<string> {
  if (config.imageOcrProvider !== "openai") throw new Error("Image OCR provider is not configured");
  const mime = mimeType.split(";")[0].trim().toLowerCase();
  const client = new OpenAI({
    apiKey: config.imageOcrApiKey || config.llmApiKey,
    baseURL: config.imageOcrBaseUrl || config.llmBaseUrl,
  });
  const res = await client.chat.completions.create({
    model: config.imageOcrModel,
    messages: [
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
