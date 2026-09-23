import OpenAI from "openai";
import { config } from "../config";

export function imageOcrEnabled(): boolean {
  return config.imageOcrProvider !== "" && config.imageOcrModel !== "";
}

const SYSTEM_PROMPT =
  "You are an expert medical transcriptionist reading a photographed clinical document, often in a doctor's handwriting. Transcribe the text exactly as written, including medical abbreviations, drug names, strengths, and dose notations (for example 1-0-1, 5% DNS). Preserve line breaks, headings, lists, and table rows. Never summarize, translate, correct, complete, or infer missing content. If a character or word is illegible, write [illegible] instead of guessing. Never invent labs, medicines, doses, dates, or names. Return only the transcription, with no commentary.";

const INSTRUCTION = "Transcribe the text in this image.";

function visionClient(apiKey: string, baseURL: string | undefined, sessionId?: string) {
  return new OpenAI({
    apiKey,
    baseURL,
    defaultHeaders: sessionId ? { "x-opencode-session": sessionId } : undefined,
  });
}

async function transcribe(model: string, image: Buffer, mimeType: string, apiKey: string, baseURL: string | undefined, sessionId?: string): Promise<string> {
  const mime = mimeType.split(";")[0].trim().toLowerCase();
  const res = await visionClient(apiKey, baseURL, sessionId).chat.completions.create({
    model,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: [
          { type: "text", text: INSTRUCTION },
          { type: "image_url", image_url: { url: `data:${mime};base64,${image.toString("base64")}` } },
        ],
      },
    ],
  });
  return res.choices[0]?.message?.content ?? "";
}

export async function ocrImage(image: Buffer, mimeType: string, sessionId?: string): Promise<string> {
  if (config.imageOcrProvider !== "openai") throw new Error("Image OCR provider is not configured");
  return transcribe(config.imageOcrModel, image, mimeType, config.imageOcrApiKey || config.llmApiKey, config.imageOcrBaseUrl || config.llmBaseUrl, sessionId);
}

// The Go /models endpoint carries no modality metadata, so the vision test
// page lists every available model and lets the tester pick.
export async function listModels(): Promise<string[]> {
  const res = await visionClient(config.llmApiKey, config.llmBaseUrl).models.list();
  return res.data.map((m) => m.id).sort();
}

export function testVisionModel(model: string, image: Buffer, mimeType: string, sessionId: string): Promise<string> {
  return transcribe(model, image, mimeType, config.llmApiKey, config.llmBaseUrl, sessionId);
}
