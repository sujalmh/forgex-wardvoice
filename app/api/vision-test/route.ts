import { NextResponse } from "next/server";
import { testVisionModel } from "@/lib/ai/ocr";

export const runtime = "nodejs";

const MAX_BYTES = 10 * 1024 * 1024;

export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const form = await req.formData().catch(() => null);
  const image = form?.get("image");
  const model = form?.get("model");
  if (!(image instanceof File)) return NextResponse.json({ error: "No image file" }, { status: 400 });
  if (typeof model !== "string" || !model.trim()) return NextResponse.json({ error: "No model selected" }, { status: 400 });
  if (!image.type.startsWith("image/")) return NextResponse.json({ error: "Unsupported image type" }, { status: 400 });
  if (image.size > MAX_BYTES) return NextResponse.json({ error: "Image too large. Keep files under 10 MB." }, { status: 413 });
  try {
    const text = await testVisionModel(model, Buffer.from(await image.arrayBuffer()), image.type, "vision-test");
    return NextResponse.json({ text });
  } catch (e) {
    console.error("vision test failed", e);
    return NextResponse.json({ error: "Vision test failed" }, { status: 500 });
  }
}
