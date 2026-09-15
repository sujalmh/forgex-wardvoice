import { NextResponse } from "next/server";
import { transcribeBuffer } from "@/lib/ai/transcribe";

export const runtime = "nodejs";

const ALLOWED_TYPES = new Set(["audio/webm", "audio/ogg", "audio/wav", "audio/x-wav", "audio/mpeg", "audio/mp3", "audio/mp4"]);
const MAX_BYTES = 8 * 1024 * 1024;

// Transcribe-only: no DB row, no block. Used for voice feedback.
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof File)) return NextResponse.json({ error: "No audio file" }, { status: 400 });
  const mime = (audio.type || "audio/webm").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_TYPES.has(mime)) return NextResponse.json({ error: "Unsupported audio type" }, { status: 400 });
  if (audio.size > MAX_BYTES) return NextResponse.json({ error: "Audio too large. Keep clips under 8 MB." }, { status: 413 });
  try {
    const text = await transcribeBuffer(Buffer.from(await audio.arrayBuffer()), mime);
    return NextResponse.json({ text });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Transcription failed" }, { status: 500 });
  }
}
