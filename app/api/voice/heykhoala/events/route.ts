import { NextResponse } from "next/server";

// The call event schema is not part of the current OpenAPI document.
// Accept any JSON for observability; the app never depends on these fields.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (body && typeof body === "object" && !Array.isArray(body)) {
    const event = body as Record<string, unknown>;
    const type =
      typeof event.type === "string" ? event.type : typeof event.event === "string" ? event.event : "unknown";
    const sessionId = new URL(req.url, "http://localhost").searchParams.get("sessionId");
    const identity = typeof event.participant_identity === "string" ? event.participant_identity : "";
    console.info(
      "heykoala call event",
      type,
      sessionId ? `session=${sessionId}` : "session=unknown",
      identity ? `identity=${identity}` : "identity=unknown",
      Object.keys(event).join(",")
    );
  }
  return NextResponse.json({ ok: true });
}
