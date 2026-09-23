import OpenAI from "openai";
import { config } from "../config";

export function imageOcrEnabled(): boolean {
  return config.imageOcrProvider !== "" && config.imageOcrModel !== "";
}

const INSTRUCTION =
  "Transcribe every legible character from this clinical document image as plain text. Preserve line breaks, headings, lists, and table rows. Return only the transcription; never summarize, translate, or add fields that are not visible in the image.";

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
