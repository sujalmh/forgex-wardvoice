import OpenAI, { toFile } from "openai";
import { SpeechClient } from "@google-cloud/speech";
import { config } from "../config";

type LrRequest = Parameters<SpeechClient["longRunningRecognize"]>[0];
type AudioEncoding = NonNullable<NonNullable<LrRequest["config"]>["encoding"]>;
type LrOp = { promise: () => Promise<[{ results?: { alternatives?: { transcript?: string | null }[] | null }[] | null }]> };

const GOOGLE_ENCODINGS: Record<string, AudioEncoding> = {
  "audio/webm": "WEBM_OPUS" as AudioEncoding,
  "audio/ogg": "OGG_OPUS" as AudioEncoding,
  "audio/wav": "LINEAR16" as AudioEncoding,
  "audio/x-wav": "LINEAR16" as AudioEncoding,
  "audio/mpeg": "MP3" as AudioEncoding,
  "audio/mp3": "MP3" as AudioEncoding,
};

const EXT_FOR_MIME: Record<string, string> = {
  "audio/webm": ".webm",
  "audio/ogg": ".ogg",
  "audio/wav": ".wav",
  "audio/x-wav": ".wav",
  "audio/mpeg": ".mp3",
  "audio/mp3": ".mp3",
  "audio/mp4": ".mp4",
};

function wavSampleRate(audio: Buffer): number | undefined {
  if (audio.length > 28 && audio.toString("ascii", 0, 4) === "RIFF" && audio.toString("ascii", 8, 12) === "WAVE") {
    return audio.readUInt32LE(24);
  }
  return undefined;
}

const OPUS_RATES = new Set([8000, 12000, 16000, 24000, 48000]);

function oggOpusSampleRate(audio: Buffer): number | undefined {
  const at = audio.subarray(0, 1024).indexOf(Buffer.from("OpusHead"));
  if (at < 0 || audio.length < at + 16) return undefined;
  const rate = audio.readUInt32LE(at + 12);
  return OPUS_RATES.has(rate) ? rate : undefined;
}

function googleClient(): SpeechClient {
  const json = process.env.GOOGLE_CREDENTIALS_JSON;
  if (json) {
    const c = JSON.parse(json) as { client_email: string; private_key: string; project_id: string };
    // Bind quota/billing checks to the key's project, not stale machine ADC.
    process.env.GOOGLE_CLOUD_QUOTA_PROJECT ??= c.project_id;
    return new SpeechClient({
      credentials: { client_email: c.client_email, private_key: c.private_key },
      projectId: c.project_id,
    });
  }
  return new SpeechClient();
}

async function transcribeGoogle(audio: Buffer, mimeType: string): Promise<string> {
  const client = googleClient();
  const cleanMime = mimeType.split(";")[0].trim().toLowerCase();
  const encoding = (GOOGLE_ENCODINGS[cleanMime] ?? "WEBM_OPUS") as AudioEncoding;
  // The client defaults sample rate to 48000 and cannot sniff OGG Opus;
  // read the true rate from WAV/Opus headers instead.
  const sampleRateHertz =
    config.sttSampleRate ?? (encoding === "LINEAR16" ? wavSampleRate(audio) : encoding === "OGG_OPUS" ? oggOpusSampleRate(audio) : undefined);
  const [op] = (await client.longRunningRecognize({
    audio: { content: audio.toString("base64") },
    config: {
      encoding,
      languageCode: config.sttLanguage,
      model: config.sttModel,
      ...(sampleRateHertz ? { sampleRateHertz } : {}),
    },
  })) as unknown as [LrOp];
  const [res] = await op.promise();
  return (res.results ?? []).map((r) => r.alternatives?.[0]?.transcript ?? "").join("\n");
}

export async function transcribeBuffer(audio: Buffer, mimeType = "audio/webm"): Promise<string> {
  const mime = mimeType.split(";")[0].trim().toLowerCase();
  if (config.sttProvider === "openai") {
    const client = new OpenAI({ apiKey: config.sttApiKey, baseURL: config.sttBaseUrl });
    const file = await toFile(audio, `audio${EXT_FOR_MIME[mime] ?? ".webm"}`, { type: mime || "audio/webm" });
    const res = await client.audio.transcriptions.create({ file, model: config.sttModel });
    return res.text ?? "";
  }
  return transcribeGoogle(audio, mime);
}
