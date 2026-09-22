import OpenAI, { toFile } from "openai";
import { randomUUID } from "node:crypto";
import { SpeechClient } from "@google-cloud/speech";
import { Storage } from "@google-cloud/storage";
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

function opusHeadOffset(audio: Buffer): number {
  const at = audio.subarray(0, 4096).indexOf(Buffer.from("OpusHead"));
  return at >= 0 && audio.length > at + 16 ? at : -1;
}

function oggOpusSampleRate(audio: Buffer): number | undefined {
  const at = opusHeadOffset(audio);
  if (at < 0) return undefined;
  const rate = audio.readUInt32LE(at + 12);
  return OPUS_RATES.has(rate) ? rate : undefined;
}

// Chrome records stereo Opus (header declares 2 channels) but Google defaults
// the channel count to 1, rejecting the file unless the count matches.
function opusChannelCount(audio: Buffer): number | undefined {
  const at = opusHeadOffset(audio);
  if (at < 0) return undefined;
  const channels = audio[at + 9];
  return channels >= 1 && channels <= 8 ? channels : undefined;
}

function wavChannelCount(audio: Buffer): number | undefined {
  if (audio.length > 28 && audio.toString("ascii", 0, 4) === "RIFF" && audio.toString("ascii", 8, 12) === "WAVE") {
    const channels = audio.readUInt16LE(22);
    return channels >= 1 && channels <= 8 ? channels : undefined;
  }
  return undefined;
}

function audioParams(audio: Buffer, mimeType: string) {
  const cleanMime = mimeType.split(";")[0].trim().toLowerCase();
  const encoding = (GOOGLE_ENCODINGS[cleanMime] ?? "WEBM_OPUS") as AudioEncoding;
  // The client defaults sample rate to 48000 and cannot sniff OGG Opus;
  // read the true rate from WAV/Opus headers instead.
  const sampleRateHertz =
    config.sttSampleRate ?? (encoding === "LINEAR16" ? wavSampleRate(audio) : encoding === "OGG_OPUS" ? oggOpusSampleRate(audio) : undefined);
  // Chrome records stereo Opus (header declares 2 channels) but Google defaults
  // the channel count to 1, rejecting the file unless the count matches.
  const audioChannelCount =
    encoding === "LINEAR16"
      ? wavChannelCount(audio)
      : encoding === "WEBM_OPUS" || encoding === "OGG_OPUS"
        ? opusChannelCount(audio)
        : undefined;
  return { encoding, sampleRateHertz, audioChannelCount };
}

type GoogleCreds = { client_email: string; private_key: string; project_id: string };

function googleCreds(): GoogleCreds | null {
  const raw = process.env.GOOGLE_CREDENTIALS_JSON;
  if (!raw) return null;
  try {
    return JSON.parse(raw) as GoogleCreds;
  } catch {
    // dotenv unescapes \n inside .env.local, leaving raw newlines that break JSON.parse.
    return JSON.parse(raw.replace(/\n/g, "\\n").replace(/\r/g, "\\r")) as GoogleCreds;
  }
}

function googleClient(): SpeechClient {
  const c = googleCreds();
  if (c) {
    // Bind quota/billing checks to the key's project, not stale machine ADC.
    process.env.GOOGLE_CLOUD_QUOTA_PROJECT ??= c.project_id;
    return new SpeechClient({
      credentials: { client_email: c.client_email, private_key: c.private_key },
      projectId: c.project_id,
    });
  }
  return new SpeechClient();
}

function storageClient(): Storage {
  const c = googleCreds();
  if (c) {
    return new Storage({
      credentials: { client_email: c.client_email, private_key: c.private_key },
      projectId: c.project_id,
    });
  }
  return new Storage();
}

// Inline content is capped at ~60s. Longer clips must go via a gs:// URI.
async function transcribeGoogleViaGcs(
  client: SpeechClient,
  audio: Buffer,
  mime: string,
  encoding: AudioEncoding,
  sampleRateHertz: number | undefined,
  audioChannelCount: number | undefined,
): Promise<string> {
  if (!config.gcsBucket) {
    throw new Error("Audio longer than ~60s needs a GCS bucket for transcription. Set GCS_BUCKET (gs:// bucket the service account can write) and retry.");
  }
  const key = `stt-${randomUUID()}${EXT_FOR_MIME[mime] ?? ".webm"}`;
  const bucket = storageClient().bucket(config.gcsBucket);
  await bucket.file(key).save(audio, { metadata: { contentType: mime } });
  try {
    const [op] = (await client.longRunningRecognize({
      audio: { uri: `gs://${config.gcsBucket}/${key}` },
      config: {
        encoding,
        languageCode: config.sttLanguage,
        model: config.sttModel,
        ...(sampleRateHertz ? { sampleRateHertz } : {}),
        ...(audioChannelCount ? { audioChannelCount } : {}),
      },
    })) as unknown as [LrOp];
    const [res] = await op.promise();
    return (res.results ?? []).map((r) => r.alternatives?.[0]?.transcript ?? "").join("\n");
  } finally {
    await bucket.file(key).delete().catch(() => {});
  }
}

// Google rejects inline audio longer than ~60s ("use a GCS URI"). Split such
// files into frame-aligned chunks and transcribe each chunk instead.
const CHUNK_SECONDS = 50;

function isDurationLimitError(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e);
  return /exceeds duration limit|GCS URI/i.test(m);
}

const MP3_BITRATES: Record<number, number[]> = {
  3: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0],
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0],
  0: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0],
};

const MP3_RATES: Record<number, number[]> = {
  3: [44100, 48000, 32000],
  2: [22050, 24000, 16000],
  0: [11025, 12000, 8000],
};

function isMp3Sync(b: Buffer, i: number): boolean {
  return i + 1 < b.length && b[i] === 0xff && (b[i + 1] & 0xe0) === 0xe0;
}

export function splitMp3(audio: Buffer, maxSeconds = CHUNK_SECONDS, overlapSeconds = 5): Buffer[] | null {
  let base = 0;
  if (audio.length > 10 && audio[0] === 0x49 && audio[1] === 0x44 && audio[2] === 0x33) {
    base = 10 + (((audio[6] & 0x7f) << 21) | ((audio[7] & 0x7f) << 14) | ((audio[8] & 0x7f) << 7) | (audio[9] & 0x7f));
  }
  const fStart: number[] = [];
  const fEnd: number[] = [];
  const fEndTime: number[] = [];
  let t = 0;
  let i = base;
  while (i + 4 <= audio.length) {
    if (!isMp3Sync(audio, i)) {
      i += 1;
      continue;
    }
    const ver = (audio[i + 1] >> 3) & 0x03;
    const layer = (audio[i + 1] >> 1) & 0x03;
    const bri = (audio[i + 2] >> 4) & 0x0f;
    const sri = (audio[i + 2] >> 2) & 0x03;
    const pad = (audio[i + 2] >> 1) & 0x01;
    if (ver === 1 || layer !== 1 || bri === 0 || bri === 15 || sri === 3) {
      i += 1;
      continue;
    }
    const len = Math.floor((((ver === 3 ? 144 : 72) * MP3_BITRATES[ver][bri] * 1000) / MP3_RATES[ver][sri])) + pad;
    if (len < 21 || i + len > audio.length) {
      i += 1;
      continue;
    }
    const end = i + len;
    const rest = audio.length - end;
    if (rest > 256 && !isMp3Sync(audio, end)) {
      i += 1;
      continue;
    }
    fStart.push(i);
    fEnd.push(end);
    t += (ver === 3 ? 1152 : 576) / MP3_RATES[ver][sri];
    fEndTime.push(t);
    i = end;
    if (rest <= 256) break; // trailing tag bytes; stop framing here
  }
  const n = fStart.length;
  if (n === 0) return null;
  if (fEndTime[n - 1] <= maxSeconds) return [audio.subarray(base)];
  // Windows of maxSeconds stepped by (maxSeconds - overlap) so a word cut at
  // one boundary is whole inside the neighboring chunk.
  const ranges: Array<[number, number]> = [];
  let wStart = 0;
  let fi = 0;
  for (;;) {
    while (fi < n && fEndTime[fi] <= wStart) fi++;
    if (fi >= n) break;
    let fj = fi;
    while (fj + 1 < n && fEndTime[fj + 1] <= wStart + maxSeconds) fj++;
    ranges.push([fStart[fi], fEnd[fj]]);
    if (fj === n - 1) break;
    const wEnd = fEndTime[fj];
    wStart = wEnd - overlapSeconds <= wStart ? wEnd : wEnd - overlapSeconds;
  }
  ranges[ranges.length - 1][1] = audio.length; // include trailing tag bytes
  return ranges.map(([a, b]) => audio.subarray(a, b));
}

function splitAudio(audio: Buffer, mimeType: string): Buffer[] | null {
  const clean = mimeType.split(";")[0].trim().toLowerCase();
  if (clean === "audio/mpeg" || clean === "audio/mp3") return splitMp3(audio);
  return null;
}

const normWord = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, "");

// Merge chunk transcripts across their audio overlap: find the longest run of
// trailing words from a that reappears near the start of b, so a word cut at
// the boundary (dropped or mangled in one chunk) survives from the other.
function stitchPair(a: string, b: string): string {
  const aw = a.split(/\s+/);
  const bw = b.split(/\s+/);
  const an = aw.map(normWord);
  const bn = bw.map(normWord);
  const maxL = Math.min(15, aw.length, bw.length);
  for (let L = maxL; L >= 4; L--) {
    const suffix = an.slice(aw.length - L);
    if (suffix.some((w) => !w)) continue;
    const limit = Math.min(20, bw.length - L);
    for (let j = 0; j <= limit; j++) {
      let ok = true;
      for (let m = 0; m < L; m++) {
        if (!bn[j + m] || bn[j + m] !== suffix[m]) {
          ok = false;
          break;
        }
      }
      if (ok) return [...aw, ...bw.slice(j + L)].join(" ");
    }
  }
  return `${a}\n${b}`;
}

export function stitchTranscripts(parts: string[]): string {
  const clean = parts.map((p) => p.trim()).filter(Boolean);
  if (clean.length === 0) return "";
  let merged = clean[0];
  for (let k = 1; k < clean.length; k++) merged = stitchPair(merged, clean[k]);
  return merged;
}

async function recognizeOnce(client: SpeechClient, audio: Buffer, mimeType: string): Promise<string> {
  const { encoding, sampleRateHertz, audioChannelCount } = audioParams(audio, mimeType);
  const [op] = (await client.longRunningRecognize({
    audio: { content: audio.toString("base64") },
    config: {
      encoding,
      languageCode: config.sttLanguage,
      model: config.sttModel,
      ...(sampleRateHertz ? { sampleRateHertz } : {}),
      ...(audioChannelCount ? { audioChannelCount } : {}),
    },
  })) as unknown as [LrOp];
  const [res] = await op.promise();
  return (res.results ?? []).map((r) => r.alternatives?.[0]?.transcript ?? "").join("\n");
}

async function transcribeGoogle(audio: Buffer, mimeType: string): Promise<string> {
  const client = googleClient();
  try {
    return await recognizeOnce(client, audio, mimeType);
  } catch (e) {
    if (!isDurationLimitError(e)) throw e;
    // Prefer local chunk splitting (no GCS needed) for supported formats.
    const chunks = splitAudio(audio, mimeType);
    if (chunks && chunks.length >= 2) {
      const parts = await Promise.all(chunks.map((c) => recognizeOnce(client, c, mimeType)));
      return stitchTranscripts(parts);
    }
    // Fall back to a GCS URI for long audio we cannot split locally.
    const mime = mimeType.split(";")[0].trim().toLowerCase();
    const { encoding, sampleRateHertz, audioChannelCount } = audioParams(audio, mimeType);
    return transcribeGoogleViaGcs(client, audio, mime, encoding, sampleRateHertz, audioChannelCount);
  }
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
