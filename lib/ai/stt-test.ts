import OpenAI from "openai";
import { config } from "../config";
import { listModels } from "./ocr";

// Test-only transcription through OpenCode Go chat/audio models. Production
// voice notes keep using Google STT (lib/ai/transcribe.ts) and never call this.
export { listModels as listSttTestModels };

// Per https://opencode.ai/docs/go Endpoints table: these model IDs are served
// on /responses (muse-spark's URL differs from mimo-style /chat/completions).
// Everything else OpenAI-compatible goes through /chat/completions.
const RESPONSES_MODELS = new Set([
  "grok-4.7",
  "grok-4.6",
  "gpt-6-luna",
  "gpt-5.6-luna",
  "muse-spark-1.3-contributor",
  "muse-spark-1.2-contributor",
]);

const PROMPT = "Transcribe this audio exactly as spoken, including medical terms and drug names. Return only the transcription, no commentary.";

function audioFormat(mimeType: string): "wav" | "mp3" {
  const clean = mimeType.split(";")[0].trim().toLowerCase();
  if (clean === "audio/wav" || clean === "audio/x-wav") return "wav";
  if (clean === "audio/mpeg" || clean === "audio/mp3") return "mp3";
  throw new Error("Use wav or mp3 for the model test (chat audio input only supports wav/mp3).");
}

function testClient(sessionId: string) {
  return new OpenAI({
    apiKey: config.llmApiKey,
    baseURL: config.llmBaseUrl,
    defaultHeaders: { "x-opencode-session": sessionId },
  });
}

async function viaChat(client: OpenAI, model: string, audio: Buffer, format: "wav" | "mp3"): Promise<string> {
  const res = await client.chat.completions.create({
    model,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: PROMPT },
          { type: "input_audio", input_audio: { data: audio.toString("base64"), format } },
        ],
      },
    ],
  });
  return res.choices[0]?.message?.content?.trim() ?? "";
}

async function viaResponses(client: OpenAI, model: string, audio: Buffer, format: "wav" | "mp3"): Promise<string> {
  // Responses input has no audio part; attach the clip as a base64 file.
  const res = await client.responses.create({
    model,
    input: [
      {
        role: "user",
        content: [
          { type: "input_text", text: PROMPT },
          { type: "input_file", filename: `audio.${format}`, file_data: `data:audio/${format};base64,${audio.toString("base64")}` },
        ],
      },
    ],
  });
  return res.output_text.trim();
}

export async function testSttModel(model: string, audio: Buffer, mimeType: string, sessionId: string): Promise<string> {
  // MiniMax/Qwen are served on the Anthropic /messages endpoint: unreachable
  // with the OpenAI SDK, so fail fast with the reason instead of a cryptic 404.
  if (model.startsWith("minimax-") || model.startsWith("qwen")) {
    throw new Error(`${model} is served on the Anthropic messages endpoint and cannot be tested here.`);
  }
  const format = audioFormat(mimeType);
  const client = testClient(sessionId);
  const text = RESPONSES_MODELS.has(model) ? await viaResponses(client, model, audio, format) : await viaChat(client, model, audio, format);
  if (!text) throw new Error(`${model} returned an empty transcription.`);
  return text;
}
