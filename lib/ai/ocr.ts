import OpenAI from "openai";
import { config } from "../config";

export function imageOcrEnabled(): boolean {
  return config.imageOcrProvider !== "" && config.imageOcrModel !== "";
}

const INSTRUCTION =
  "Transcribe every legible character from this clinical document image as plain text. Preserve line breaks, headings, lists, and table rows. Return only the transcription; never summarize, translate, or add fields that are not visible in the image.";

export async function ocrImage(image: Buffer, mimeType: string, sessionId?: string): Promise<string> {
  if (config.imageOcrProvider !== "openai") throw new Error("Image OCR provider is not configured");
  const mime = mimeType.split(";")[0].trim().toLowerCase();
  const client = new OpenAI({
    apiKey: config.imageOcrApiKey || config.llmApiKey,
    baseURL: config.imageOcrBaseUrl || config.llmBaseUrl,
    defaultHeaders: sessionId ? { "x-opencode-session": sessionId } : undefined,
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
  });
  return res.choices[0]?.message?.content ?? "";
}
