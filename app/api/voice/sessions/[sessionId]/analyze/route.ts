import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { caseSourceText } from "@/lib/case-source";
import { getCase } from "@/lib/cases";
import { DEFAULT_TEMPLATE_ID, getTemplate, hasTemplate } from "@/lib/templates/registry";
import { analyzeCase } from "@/lib/voice/analyze";
import { getVoiceSessionView, setVoiceAnalysis } from "@/lib/voice/sessions";

function tokenMatches(expected: string | undefined, provided: string): boolean {
  if (!expected || !provided || expected.length !== provided.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
}

export async function POST(req: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const session = await getVoiceSessionView(sessionId);
  if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const url = new URL(req.url, "http://localhost");
  const token = url.searchParams.get("token") ?? req.headers.get("x-analyze-token") ?? "";
  if (!tokenMatches(session.summary.analyzeToken, token)) {
    return NextResponse.json({ error: "Invalid session token" }, { status: 401 });
  }
  if (session.mode === "note") {
    return NextResponse.json({ error: "Note rooms do not use case analysis" }, { status: 400 });
  }
  if (session.status !== "active") {
    return NextResponse.json({ error: "Voice session is not active" }, { status: 409 });
  }

  const kase = await getCase(session.caseId);
  if (!kase) return NextResponse.json({ error: "Case not found" }, { status: 404 });
  const report = kase.reports[0];
  const templateId =
    session.mode === "section" && report && hasTemplate(report.templateId)
      ? report.templateId
      : hasTemplate(kase.templateId)
        ? kase.templateId
        : DEFAULT_TEMPLATE_ID;
  const template = getTemplate(templateId);
  const sectionKey = session.mode === "section" ? session.sectionKey : null;
  const sectionField = sectionKey
    ? template.fields.find((field) => field.key === sectionKey)
    : undefined;
  if (sectionKey && !sectionField) {
    return NextResponse.json({ error: "Unknown section" }, { status: 400 });
  }

  try {
    const source = await caseSourceText(session.caseId, session.id);
    const currentValue =
      sectionKey && session.mode === "section"
        ? session.summary.currentValue ??
          (report?.data as Record<string, string | null> | undefined)?.[sectionKey] ??
          null
        : null;
    const analysis = await analyzeCase({
      template,
      mode: session.mode,
      sectionKey,
      sectionLabel: sectionField?.label,
      currentValue,
      source,
      sessionId: session.id,
    });
    await setVoiceAnalysis(session.id, analysis);
    console.info("voice case analysis", session.id, {
      complete: analysis.complete,
      missing: analysis.missing.length,
      questionable: analysis.questionable.length,
    });
    const labels = new Map(template.fields.map((field) => [field.key, field.label]));
    return NextResponse.json({
      complete: analysis.complete,
      next_question: analysis.next_question,
      missing: analysis.missing.map((key) => labels.get(key) ?? key),
      questionable: analysis.questionable.map((item) => ({
        field: labels.get(item.field) ?? item.field,
        value: item.value,
        reason: item.reason,
      })),
    });
  } catch (e) {
    console.error("voice case analysis failed", e instanceof Error ? e.message : "unknown error");
    return NextResponse.json({ error: "Case analysis failed" }, { status: 502 });
  }
}
