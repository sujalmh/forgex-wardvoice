import { NextResponse } from "next/server";
import { transcribeAudio } from "@/lib/ai/stt";
import { MAX_UPLOAD_BYTES, tooLargeMessage } from "@/lib/uploads";

export const runtime = "nodejs";

const ALLOWED_TYPES = new Set([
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
const MAX_BYTES = MAX_UPLOAD_BYTES;

// Transcribe-only: no DB row, no block. Used for voice feedback.
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof File)) return NextResponse.json({ error: "No audio file" }, { status: 400 });
  const mime = (audio.type || "audio/wav").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_TYPES.has(mime)) return NextResponse.json({ error: "Unsupported audio type" }, { status: 400 });
  if (audio.size > MAX_BYTES) return NextResponse.json({ error: tooLargeMessage("Audio") }, { status: 413 });
  try {
    const text = await transcribeAudio(Buffer.from(await audio.arrayBuffer()), mime, "transcribe");
    return NextResponse.json({ text });
  } catch (e) {
    console.error("transcribe failed", e);
    return NextResponse.json({ error: "Transcription failed" }, { status: 500 });
  }
}
