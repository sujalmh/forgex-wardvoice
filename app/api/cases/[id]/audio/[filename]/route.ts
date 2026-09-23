import { NextResponse } from "next/server";
import { getObject, getObjectSize, getObjectSlice } from "@/lib/storage";

export const runtime = "nodejs";

const TYPES: Record<string, string> = {
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".webm": "audio/webm",
  ".m4a": "audio/mp4",
  ".mp4": "audio/mp4",
  ".flac": "audio/flac",
};

export async function GET(req: Request, { params }: { params: Promise<{ id: string; filename: string }> }) {
  const { filename } = await params;
  const ext = "." + (filename.split(".").pop() || "").toLowerCase();
  // Strict name shape (server-generated uuids) rules out path traversal.
  if (!/^[A-Za-z0-9_-]+\.[a-z0-9]+$/.test(filename) || !TYPES[ext]) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const total = await getObjectSize("audio", filename);
  if (total === null) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const type = TYPES[ext];
  const range = req.headers.get("range");
  if (!range) {
    const buf = await getObject("audio", filename);
    if (!buf) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return new Response(new Uint8Array(buf), {
      headers: { "Content-Type": type, "Content-Length": String(total), "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=31536000, immutable" },
    });
  }
  const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  let start = 0;
  let end = total - 1;
  if (!m || (m[1] === "" && m[2] === "")) {
    return new Response("Range Not Satisfiable", { status: 416, headers: { "Content-Range": `bytes */${total}` } });
  } else if (m[1] === "") {
    start = Math.max(0, total - parseInt(m[2], 10));
  } else {
    start = parseInt(m[1], 10);
    if (m[2] !== "") end = parseInt(m[2], 10);
  }
  end = Math.min(end, total - 1);
  if (start >= total || end < start) {
    return new Response("Range Not Satisfiable", { status: 416, headers: { "Content-Range": `bytes */${total}` } });
  }
  const slice = await getObjectSlice("audio", filename, start, end);
  if (!slice) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new Response(new Blob([slice as BlobPart], { type }), {
    status: 206,
    headers: {
      "Content-Type": type,
      "Content-Length": String(end - start + 1),
      "Content-Range": `bytes ${start}-${end}/${total}`,
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
