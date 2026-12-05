import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { caseSourceText } from "@/lib/case-source";
import { getCase } from "@/lib/cases";
import { DEFAULT_TEMPLATE_ID, getTemplate, hasTemplate } from "@/lib/templates/registry";
import { analyzeCase } from "@/lib/voice/analyze";
import { isAcceptance, isHardStop } from "@/lib/voice/stop";
import { normalizeSpeech } from "@/lib/voice/echo";
import { tokenMatches } from "@/lib/voice/tool-token";
import {
  getVoiceSessionView,
  setVoiceAnalysis,
  setVoiceEndRequested,
  setVoiceTranscript,
} from "@/lib/voice/sessions";

export const maxDuration = 60;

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
  const scoped =
    sectionKey && session.mode === "section"
      ? template.fields.filter((field) => field.key === sectionKey)
      : template.fields;
  const recentClinician = session.transcript
    .filter((entry) => entry.role === "clinician")
    .slice(-2);
  const lastClinician = recentClinician[recentClinician.length - 1]?.text ?? "";

  // The clinician asked to stop: accept everything outstanding, request the end,
  // and let the client close the call after the goodbye.
  if (recentClinician.some((entry) => isHardStop(entry.text))) {
    const previous = session.summary.analysis;
    const accepted = [
      ...new Set([...(previous?.accepted ?? []), ...scoped.map((field) => field.key)]),
    ];
    const analysis = {
      fields: previous?.fields ?? Object.fromEntries(scoped.map((field) => [field.key, null])),
      missing: [],
      questionable: [],
      accepted,
      complete: true,
      next_question: "",
    };
    await setVoiceAnalysis(session.id, analysis);
    await setVoiceEndRequested(session.id);
    console.info("voice case analysis", session.id, { complete: true, missing: 0, questionable: 0, endRequested: true });
    return NextResponse.json({ complete: true, next_question: "", missing: [], questionable: [] });
  }

  try {
    const source = await caseSourceText(session.caseId, session.id);
    const conversation = session.transcript
      .map((entry) => `${entry.role === "agent" ? "Assistant" : "Clinician"}: ${entry.text}`)
      .join("\n");
    const lastQuestion =
      [...session.transcript].reverse().find((entry) => entry.role === "agent")?.text ?? "";
    const currentValue =
      sectionKey && session.mode === "section"
        ? session.summary.currentValue ??
          (report?.data as Record<string, string | null> | undefined)?.[sectionKey] ??
          null
        : null;
    const previousAccepted = new Set(session.summary.analysis?.accepted ?? []);
    if (isAcceptance(lastClinician)) {
      const previous = session.summary.analysis;
      const target = previous?.questionable[0]?.field ?? previous?.missing[0];
      if (target) previousAccepted.add(target);
    }
    const analysis = await analyzeCase({
      template,
      mode: session.mode,
      sectionKey,
      sectionLabel: sectionField?.label,
      currentValue,
      source,
      conversation,
      lastQuestion,
      previousAccepted: [...previousAccepted],
      sessionId: session.id,
    });
    await setVoiceAnalysis(session.id, analysis);

    // Persist the question the agent is about to ask so the next analysis has
    // the question context for short answers.
    if (!analysis.complete && analysis.next_question) {
      const latest = await getVoiceSessionView(session.id);
      const transcript = latest?.transcript ?? session.transcript;
      const lastAgent = [...transcript].reverse().find((entry) => entry.role === "agent")?.text ?? "";
      if (normalizeSpeech(lastAgent) !== normalizeSpeech(analysis.next_question)) {
        await setVoiceTranscript(session.id, [
          ...transcript,
          {
            role: "agent",
            text: analysis.next_question,
            at: new Date().toISOString(),
            segmentId: `analyze-${randomUUID()}`,
          },
        ]);
      }
    }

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
