import { NextResponse } from "next/server";
import { getObject } from "@/lib/storage";

export const runtime = "nodejs";

const TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export async function GET(_: Request, { params }: { params: Promise<{ id: string; filename: string }> }) {
  const { filename } = await params;
  const ext = "." + (filename.split(".").pop() || "").toLowerCase();
  // Strict name shape (server-generated uuids) rules out path traversal.
  if (!/^[A-Za-z0-9_-]+\.[a-z0-9]+$/.test(filename) || !TYPES[ext]) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const buf = await getObject("image", filename);
  if (!buf) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": TYPES[ext],
      "Content-Length": String(buf.length),
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
