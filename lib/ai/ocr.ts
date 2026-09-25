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

// Production OCR prompt: rules + main-page focus + document-level context +
// structured labeled items with confidence so report generation knows what
// the image is and what its text is about. Sections (not lines): models
// chunk semantic regions reliably but fake per-line precision. Labels are
// handled intelligently: printed form labels pair with the handwriting
// beside them, lone handwriting gets the best-fit label from context, empty
// printed labels stay empty. Annotation deferred: optional note per item.
const OCR_SYSTEM_PROMPT =
  `${MEDICAL_RULES} Identify the single main in-focus page filling most of the frame and transcribe ONLY that page. Ignore folded-over sheets, background pages, desk, hands, and staples. First classify the page: document_type is a short label for what the page is (for example Handwritten admission notes, Lab report, Prescription, Discharge summary, Vital chart); summary is 1-2 sentences saying what the document belongs to and what its text covers (document kind, key dates/names only if clearly legible, main sections present) so a downstream report model can place its facts without seeing the image. Then organize the transcription into sections using the document's own headings (for example Patient Details, Complaints, History, Examination, Investigations, Treatment, Medications); use a generic heading only when the page has none. Within each section extract labeled items: pair everything written by hand with its label — use the printed form label when one is adjacent (for example Name, Age, C/O, BP), or assign the most fitting label from the surrounding context when handwriting stands alone; never invent the value itself. If a printed label has nothing written beside it, include the item with an empty value and 0 confidence. For the document as a whole estimate document_confidence 0.0-1.0, for each section confidence 0.0-1.0, and for each item confidence for that value (1.0 printed and clear, 0.7-0.9 legible handwriting, below 0.5 partly illegible or guessed). Output ONLY a JSON object {"document_type": string, "document_confidence": number, "summary": string, "sections": [{"heading": string, "confidence": number, "items": [{"label": string, "value": string, "confidence": number}]}]} with confidences rounded to 2 decimals.`;

const INSTRUCTION = "Transcribe the text in this image.";

const OcrJson = z.object({
  document_type: z.string().optional().default(""),
  document_confidence: z.number().min(0).max(1).optional().default(0),
  summary: z.string().optional().default(""),
  sections: z.array(
    z.object({
      heading: z.string(),
      confidence: z.number().min(0).max(1),
      items: z.array(
        z.object({
          label: z.string(),
          value: z.string(),
          confidence: z.number().min(0).max(1),
          // Future: mandatory annotation (legibility / location / clinical flag).
          note: z.string().optional(),
        })
      ),
    })
  ),
});

export function stripFences(s: string): string {
  const t = s.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const a = t.indexOf("{");
  const b = t.lastIndexOf("}");
  return a >= 0 && b > a ? t.slice(a, b + 1) : t;
}

function formatItem(label: string, value: string, confidence: number, note?: string): string {
  const conf = Math.min(1, Math.max(0, confidence)).toFixed(2);
  const lab = label.trim() || "Note";
  const val = value.trim();
  // Optional note serialized inline so a future mandatory-annotation
  // pass needs no format change; omitted when absent.
  const line = `${lab}:${val ? ` ${val}` : ""} [confidence: ${conf}]`;
  return note && note.trim() ? `${line} // ${note.trim()}` : line;
}

function formatSection(
  heading: string,
  confidence: number,
  items: { label: string; value: string; confidence: number; note?: string }[]
): string {
  const conf = Math.min(1, Math.max(0, confidence)).toFixed(2);
  const head = heading.trim() || "Untitled section";
  const tag = `## ${head} [confidence: ${conf}]`;
  const body = items.map((it) => formatItem(it.label, it.value, it.confidence, it.note)).join("\n");
  return body ? `${tag}\n${body}` : tag;
}

function formatHeader(documentType: string, documentConfidence: number, summary: string): string {
  const type = documentType.trim() || "Clinical document";
  const conf = Math.min(1, Math.max(0, documentConfidence)).toFixed(2);
  const head = `Document: ${type} [confidence: ${conf}]`;
  const sum = summary.trim();
  return sum ? `${head}\nSummary: ${sum}` : head;
}

// Block titles feed combinedText ("--- title (image) ---"), so prefer the
// detected document type over the upload filename for report context.
export function documentTitleFromOcr(text: string, fallback: string): string {
  const m = text.match(/^Document:\s*(.+?)\s*\[confidence:/m);
  return (m?.[1] ?? "").trim().slice(0, 200) || fallback;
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
    const body = parsed.sections
      .map((s) => formatSection(s.heading, s.confidence, s.items))
      .filter(Boolean)
      .join("\n\n");
    // Document header gives the report model context on what the image is
    // and what its text covers; sections carry the transcription itself.
    const header = formatHeader(parsed.document_type, parsed.document_confidence, parsed.summary);
    const out = body ? `${header}\n\n${body}` : header;
    // Fall back to raw text if the model returned no usable content.
    return out.trim() || raw.trim();
  } catch {
    // Backward compatible: keep plain transcription when JSON parse fails.
    return raw.trim();
  }
}

// Vision-test offers only the configured models (default first), not the
// full provider list, so testers compare the default against the fallback.
export function listVisionTestModels(): string[] {
  return config.visionTestModels;
}

// The Go /models endpoint carries no modality metadata, so production OCR
// uses the configured model while the vision test page uses the short list.
export async function listModels(): Promise<string[]> {
  const res = await visionClient(config.llmApiKey, config.llmBaseUrl).models.list();
  return res.data.map((m) => m.id).sort();
}

export function testVisionModel(model: string, image: Buffer, mimeType: string, sessionId: string): Promise<string> {
  if (!config.visionTestModels.includes(model)) throw new Error("Vision test is limited to the listed models.");
  return ocrWithModel(model, image, mimeType, config.llmApiKey, config.llmBaseUrl, sessionId);
}
