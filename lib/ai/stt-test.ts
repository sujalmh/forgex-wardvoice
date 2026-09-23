import OpenAI from "openai";
import { z } from "zod";
import { config } from "../config";
import { listModels, stripFences } from "./ocr";

// Test-only transcription through OpenCode Go mimo models, mirroring the
// vision pipeline: structured JSON output so the transcript comes back as
// message content instead of reasoning. Production voice notes keep using
// Google STT (lib/ai/transcribe.ts) and never call this.
export async function listSttTestModels(): Promise<string[]> {
  return (await listModels()).filter((m) => m.startsWith("mimo-")).sort();
}

const STT_SYSTEM_PROMPT =
  "You are an expert medical transcriptionist. Transcribe the attached audio exactly as spoken, including medical terms, drug names, strengths, and dose notations. Identify distinct voices as SPEAKER_00, SPEAKER_01, and so on. Never summarize, translate, correct, or invent content. Output ONLY a JSON object {\"language\": string (for example en), \"transcript\": string (full transcription), \"segments\": [{\"speaker\": string, \"text\": string}]}.";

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

function formatStt(model: string, parsed: z.infer<typeof SttJson>): string {
  const lang = parsed.language.trim();
  const head = `Transcript (${model})${lang ? ` [${lang}]` : ""}`;
  const bySpeaker = new Map<string, string[]>();
  for (const s of parsed.segments) {
    if (!s.text.trim()) continue;
    const sp = s.speaker.trim() || "Speaker";
    bySpeaker.set(sp, [...(bySpeaker.get(sp) ?? []), s.text.trim()]);
  }
  const voices = [...bySpeaker].map(([sp, texts]) => `-- ${sp} --\n${texts.join(" ")}`);
  const transcript = parsed.transcript.trim();
  if (transcript && voices.length) return `${head}\n${transcript}\n\n${voices.join("\n\n")}`.trim();
  if (transcript) return `${head}\n${transcript}`.trim();
  if (voices.length) return `${head}\n${voices.join("\n\n")}`.trim();
  return "";
}

function audioFormat(mimeType: string): "wav" | "mp3" {
  const clean = mimeType.split(";")[0].trim().toLowerCase();
  if (clean === "audio/wav" || clean === "audio/x-wav") return "wav";
  if (clean === "audio/mpeg" || clean === "audio/mp3") return "mp3";
  throw new Error("Use wav or mp3 for the model test (chat audio input only supports wav/mp3).");
}

export async function testSttModel(model: string, audio: Buffer, mimeType: string, sessionId: string): Promise<string> {
  if (!model.startsWith("mimo-")) throw new Error("Audio test is limited to mimo models.");
  const format = audioFormat(mimeType);
  const res = await new OpenAI({
    apiKey: config.llmApiKey,
    baseURL: config.llmBaseUrl,
    defaultHeaders: { "x-opencode-session": sessionId },
  }).chat.completions.create({
    model,
    messages: [
      { role: "system", content: STT_SYSTEM_PROMPT },
      {
        role: "user",
        content: [
          { type: "text", text: "Transcribe this audio." },
          { type: "input_audio", input_audio: { data: audio.toString("base64"), format } },
        ],
      },
    ],
    response_format: { type: "json_object" },
  });
  const choice = res.choices[0];
  const raw = choice?.message?.content ?? "";
  try {
    const out = formatStt(model, SttJson.parse(JSON.parse(stripFences(raw))));
    if (out) return out;
  } catch {
    // Fall back to raw text when JSON parse fails.
  }
  if (!raw.trim()) throw new Error(`${model} returned no text (finish_reason: ${choice?.finish_reason ?? "unknown"}).`);
  return raw.trim();
}
