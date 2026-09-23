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
  return new File([encodeWav(await decode(blob))], name.replace(/\.[^.]+$/, "") + ".wav", { type: "audio/wav" });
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

// Mix to mono; keep the source sample rate so the header stays truthful.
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
