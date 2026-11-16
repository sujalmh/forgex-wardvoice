import { NextResponse } from "next/server";
import { extname } from "node:path";
import { randomUUID } from "node:crypto";
import { createBlock } from "@/lib/blocks";
import { imageOcrEnabled, ocrImage, documentTitleFromOcr } from "@/lib/ai/ocr";
import { putObject } from "@/lib/storage";
import { isFinalized } from "@/lib/cases";
import { MAX_UPLOAD_BYTES, tooLargeMessage } from "@/lib/uploads";

export const runtime = "nodejs";

const ALLOWED = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const MAX_BYTES = MAX_UPLOAD_BYTES;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (await isFinalized(id)) {
    return NextResponse.json({ error: "Case is finalized. Reopen it to make changes." }, { status: 409 });
  }
  if (!imageOcrEnabled()) return NextResponse.json({ error: "Image OCR is not configured" }, { status: 503 });
  const form = await req.formData().catch(() => null);
  const image = form?.get("image");
  if (!(image instanceof File)) return NextResponse.json({ error: "No image file" }, { status: 400 });
  const ext = extname(image.name).toLowerCase();
  if (!ALLOWED.has(ext)) return NextResponse.json({ error: "Unsupported image type. Use jpg, png, or webp." }, { status: 400 });
  if (image.size > MAX_BYTES) return NextResponse.json({ error: tooLargeMessage("Image") }, { status: 413 });
  try {
    const buf = Buffer.from(await image.arrayBuffer());
    const mime = (image.type || "image/jpeg").split(";")[0].trim().toLowerCase() || "image/jpeg";
    const text = await ocrImage(buf, mime, id);
    const filename = `${randomUUID()}${ext}`;
    await putObject("image", filename, buf, mime);
    const block = await createBlock(id, {
      kind: "image",
      title: documentTitleFromOcr(text, image.name.replace(/\.[^.]+$/, "").slice(0, 200) || "Image note"),
      text,
      imagePath: filename,
    });
    return NextResponse.json(block, { status: 201 });
  } catch (e) {
    console.error("image block failed", e);
    return NextResponse.json({ error: "Image OCR failed" }, { status: 500 });
  }
}
