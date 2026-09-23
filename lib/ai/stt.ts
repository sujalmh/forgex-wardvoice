import OpenAI from "openai";
import { z } from "zod";
import { config } from "../config";
import { stripFences } from "./ocr";

// Production audio pipeline, mirroring lib/ai/ocr.ts: one system prompt, one
// JSON output schema, one shared path for voice blocks and the audio-test
// page (which only picks the model). The model returns message content, not
// reasoning, because the schema asks for JSON.
const STT_SYSTEM_PROMPT =
  "You are an expert medical transcriptionist. Transcribe the attached audio exactly as spoken, including medical terms, drug names, strengths, and dose notations (for example 1-0-1, 5% DNS). Identify distinct voices as SPEAKER_00, SPEAKER_01, and so on. Never summarize, translate, correct, or invent content. Never invent labs, medicines, doses, dates, or names. Output ONLY a JSON object {\"language\": string (for example en), \"transcript\": string (full transcription), \"segments\": [{\"speaker\": string, \"text\": string}]}.";

const INSTRUCTION = "Transcribe this audio.";

const SttJson = z.object({
  language: z.string().optional().default(""),
  transcript: z.string().optional().default(""),
  segments: z
    .array(
      z.object({
        speaker: z.string().optional().default(""),
        text: z.string(),
      })
    )
    .optional()
    .default([]),
});

// Block text feeds combinedText, so store the transcript plus speaker turns
// with no model header or commentary.
function formatStt(parsed: z.infer<typeof SttJson>): string {
  const bySpeaker = new Map<string, string[]>();
  for (const s of parsed.segments) {
    if (!s.text.trim()) continue;
    const sp = s.speaker.trim() || "Speaker";
    bySpeaker.set(sp, [...(bySpeaker.get(sp) ?? []), s.text.trim()]);
  }
  const voices = [...bySpeaker].map(([sp, texts]) => `-- ${sp} --\n${texts.join(" ")}`);
  const transcript = parsed.transcript.trim();
  if (transcript && voices.length) return `${transcript}\n\n${voices.join("\n\n")}`.trim();
  if (transcript) return transcript;
  return voices.join("\n\n").trim();
}

type AudioPart = { type: "input_audio"; input_audio: { data: string; format: "wav" | "mp3" } };

function audioPart(audio: Buffer, mimeType: string): AudioPart {
  const clean = mimeType.split(";")[0].trim().toLowerCase();
  const b64 = audio.toString("base64");
  if (clean === "audio/wav" || clean === "audio/x-wav") return { type: "input_audio", input_audio: { data: b64, format: "wav" } };
  if (clean === "audio/mpeg" || clean === "audio/mp3") return { type: "input_audio", input_audio: { data: b64, format: "mp3" } };
  if (clean === "audio/ogg" || clean === "audio/flac" || clean === "audio/x-flac" || clean === "audio/mp4" || clean === "audio/x-m4a") {
    // mimo takes these as a data URI with no format field; the OpenAI SDK
    // types only declare wav/mp3, so that shape needs a cast.
    return { type: "input_audio", input_audio: { data: `data:${clean};base64,${b64}` } } as unknown as AudioPart;
  }
  throw new Error("Unsupported audio type. Use wav, mp3, ogg, m4a, or flac.");
}

function sttClient(sessionId?: string) {
  return new OpenAI({
    apiKey: config.llmApiKey,
    baseURL: config.llmBaseUrl,
    defaultHeaders: sessionId ? { "x-opencode-session": sessionId } : undefined,
  });
}

// Single audio pipeline shared by voice blocks, voice feedback, and the
// audio-test page: same prompt, same JSON schema, same stored format. Only
// the model differs, so the test page shows exactly what production stores.
export async function transcribeAudio(audio: Buffer, mimeType: string, sessionId?: string): Promise<string> {
  return transcribeWithModel(config.audioSttModel, audio, mimeType, sessionId);
}

export async function transcribeWithModel(model: string, audio: Buffer, mimeType: string, sessionId?: string): Promise<string> {
  const res = await sttClient(sessionId).chat.completions.create({
    model,
    messages: [
      { role: "system", content: STT_SYSTEM_PROMPT },
      { role: "user", content: [{ type: "text", text: INSTRUCTION }, audioPart(audio, mimeType)] },
    ],
    response_format: { type: "json_object" },
  });
  const raw = res.choices[0]?.message?.content ?? "";
  try {
    const out = formatStt(SttJson.parse(JSON.parse(stripFences(raw))));
    if (out) return out;
  } catch {
    // Fall back to raw text when JSON parse fails.
  }
  if (!raw.trim()) throw new Error("No speech detected in this audio.");
  return raw.trim();
}

// The Go /models endpoint carries no modality metadata, so the audio test
// page lists every mimo model and lets the tester pick.
export async function listSttTestModels(): Promise<string[]> {
  const res = await sttClient().models.list();
  return res.data
    .map((m) => m.id)
    .filter((m) => m.startsWith("mimo-"))
    .sort();
}

export function testSttModel(model: string, audio: Buffer, mimeType: string, sessionId: string): Promise<string> {
  if (!model.startsWith("mimo-")) throw new Error("Audio test is limited to mimo models.");
  return transcribeWithModel(model, audio, mimeType, sessionId);
}
