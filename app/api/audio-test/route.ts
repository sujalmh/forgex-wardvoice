import { NextResponse } from "next/server";
import { testSttModel } from "@/lib/ai/stt";

export const runtime = "nodejs";

const MAX_BYTES = 10 * 1024 * 1024;

export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  const model = form?.get("model");
  if (!(audio instanceof File)) return NextResponse.json({ error: "No audio file" }, { status: 400 });
  if (typeof model !== "string" || !model.trim()) return NextResponse.json({ error: "No model selected" }, { status: 400 });
  if (!audio.type.startsWith("audio/")) return NextResponse.json({ error: "Unsupported audio type" }, { status: 400 });
  if (audio.size > MAX_BYTES) return NextResponse.json({ error: "Audio too large. Keep files under 10 MB." }, { status: 413 });
  try {
    const text = await testSttModel(model, Buffer.from(await audio.arrayBuffer()), audio.type, "audio-test");
    return NextResponse.json({ text });
  } catch (e) {
    console.error("audio test failed", e);
    return NextResponse.json({ error: "Audio test failed" }, { status: 500 });
  }
}
