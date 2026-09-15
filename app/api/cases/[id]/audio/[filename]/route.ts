import { NextResponse } from "next/server";
import { getAudio } from "@/lib/storage";

export const runtime = "nodejs";

const TYPES: Record<string, string> = {
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".webm": "audio/webm",
};

export async function GET(_: Request, { params }: { params: Promise<{ id: string; filename: string }> }) {
  const { filename } = await params;
  const ext = "." + (filename.split(".").pop() || "").toLowerCase();
  // Strict name shape (server-generated uuids) rules out path traversal.
  if (!/^[A-Za-z0-9_-]+\.[a-z0-9]+$/.test(filename) || !TYPES[ext]) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const buf = await getAudio(filename);
  if (!buf) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new Response(new Uint8Array(buf), { headers: { "Content-Type": TYPES[ext] } });
}
