import { NextResponse } from "next/server";
import { extname } from "node:path";
import { randomUUID } from "node:crypto";
import { createBlock } from "@/lib/blocks";
import { transcribeAudio } from "@/lib/ai/stt";
import { putObject } from "@/lib/storage";
import { isFinalized } from "@/lib/cases";
import { MAX_UPLOAD_BYTES, tooLargeMessage } from "@/lib/uploads";

export const runtime = "nodejs";

const ALLOWED = new Set([".mp3", ".wav", ".ogg", ".m4a", ".mp4", ".flac"]);
const MAX_BYTES = MAX_UPLOAD_BYTES;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (await isFinalized(id)) {
    return NextResponse.json({ error: "Case is finalized. Reopen it to make changes." }, { status: 409 });
  }
  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof File)) return NextResponse.json({ error: "No audio file" }, { status: 400 });
  const ext = extname(audio.name).toLowerCase();
  if (!ALLOWED.has(ext)) return NextResponse.json({ error: "Unsupported audio type. Use wav, mp3, ogg, m4a, or flac." }, { status: 400 });
  if (audio.size > MAX_BYTES) return NextResponse.json({ error: tooLargeMessage("Audio") }, { status: 413 });
  try {
    const buf = Buffer.from(await audio.arrayBuffer());
    const mime = (audio.type || "audio/wav").split(";")[0].trim().toLowerCase() || "audio/wav";
    const text = await transcribeAudio(buf, mime, id);
    const filename = `${randomUUID()}${ext}`;
    await putObject("audio", filename, buf, mime);
    const block = await createBlock(id, {
      kind: "audio",
      title: audio.name.replace(/\.[^.]+$/, "").slice(0, 200) || "Audio note",
      text,
      audioPath: filename,
    });
    return NextResponse.json(block, { status: 201 });
  } catch (e) {
    console.error("audio block failed", e);
    return NextResponse.json({ error: "Transcription failed" }, { status: 500 });
  }
}
