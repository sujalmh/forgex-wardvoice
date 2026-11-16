// Chrome records webm/opus but the transcription model only takes wav, mp3,
// ogg, m4a, and flac, so convert anything else to 16-bit PCM wav in the
// browser before upload. No dependencies.
const PASSTHROUGH = new Set([
  "audio/wav",
  "audio/x-wav",
  "audio/mpeg",
  "audio/mp3",
  "audio/ogg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/flac",
  "audio/x-flac",
]);

export async function toTranscribableFile(blob: Blob, name: string): Promise<File> {
  const clean = blob.type.split(";")[0].trim().toLowerCase();
  if (PASSTHROUGH.has(clean)) return new File([blob], name, { type: clean || "audio/wav" });
  const decoded = await decode(blob);
  return new File([encodeWav(await resampleTo16k(decoded))], name.replace(/\.[^.]+$/, "") + ".wav", { type: "audio/wav" });
}

const TARGET_SAMPLE_RATE = 16000;

// Speech models do not need 48 kHz, and Vercel rejects bodies over 4.5 MB:
// 16 kHz mono is ~3x smaller and keeps ~2.5 min under the upload cap.
async function resampleTo16k(buf: AudioBuffer): Promise<AudioBuffer> {
  if (buf.sampleRate === TARGET_SAMPLE_RATE && buf.numberOfChannels === 1) return buf;
  const Offline =
    window.OfflineAudioContext ??
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!Offline) return buf;
  const ctx = new Offline(1, Math.ceil(buf.duration * TARGET_SAMPLE_RATE), TARGET_SAMPLE_RATE);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
  return ctx.startRendering();
}

async function decode(blob: Blob): Promise<AudioBuffer> {
  const AC =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) throw new Error("Audio conversion is not supported in this browser. Upload a wav or mp3 instead.");
  const ctx = new AC();
  try {
    return await ctx.decodeAudioData(await blob.arrayBuffer());
  } finally {
    ctx.close().catch(() => {});
  }
}

// Mix to mono and write 16-bit PCM at the buffer sample rate.
function encodeWav(buf: AudioBuffer): Blob {
  const n = buf.length;
  const mono = new Float32Array(n);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) mono[i] += d[i] / buf.numberOfChannels;
  }
  const view = new DataView(new ArrayBuffer(44 + n * 2));
  const wstr = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
  };
  wstr(0, "RIFF");
  view.setUint32(4, 36 + n * 2, true);
  wstr(8, "WAVE");
  wstr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, buf.sampleRate, true);
  view.setUint32(28, buf.sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  wstr(36, "data");
  view.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, mono[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([view], { type: "audio/wav" });
}
