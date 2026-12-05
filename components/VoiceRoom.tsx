"use client";
import { useEffect, useRef, useState } from "react";
import { HeyKoalaCall, type CallStatus, type TranscriptSegment } from "@heykoalaai/client";
import { useBodyScrollLock } from "@/components/useBodyScrollLock";

type VoiceMode = "intake" | "section" | "note";
type Phase = "starting" | "active" | "finishing" | "failed";
type Turn = { role: "agent" | "clinician"; text: string; segmentId?: string };
type ReportPayload = { id: string; data: Record<string, string | null>; approvals: Record<string, boolean>; updatedAt: string };
type VoiceNote = { id: string; kind: string; title: string; text: string; audioPath: string | null; imagePath: string | null; position: number; createdAt: string };
type VoiceResult = { report?: ReportPayload; value?: string | null; note?: VoiceNote };
type StartResponse = { sessionId: string; provider: "heykhoala"; token?: string; roomName?: string; agentName?: string; error?: string };
type EndResponse = { status?: "completed"; report?: ReportPayload; value?: string | null; note?: VoiceNote; error?: string };

function clock(total: number): string {
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function VoiceRoom({
  caseId,
  caseTitle,
  mode,
  sectionKey,
  sectionLabel,
  currentValue,
  onClose,
  onApplied,
}: {
  caseId: string;
  caseTitle: string;
  mode: VoiceMode;
  sectionKey?: string;
  sectionLabel?: string;
  currentValue?: string | null;
  onClose: () => void;
  onApplied: (result: VoiceResult) => void;
}) {
  useBodyScrollLock();
  const [call] = useState(() => new HeyKoalaCall());
  const [phase, setPhase] = useState<Phase>("starting");
  const [callStatus, setCallStatus] = useState<CallStatus>("idle");
  const [transcript, setTranscript] = useState<Turn[]>([]);
  const [muted, setMuted] = useState(false);
  const [micBlocked, setMicBlocked] = useState(false);
  const [error, setError] = useState("");
  const [elapsed, setElapsed] = useState(0);

  const aliveRef = useRef(true);
  const startedAtRef = useRef(Date.now());
  const startedRef = useRef(false);
  const activeRef = useRef(false);
  const endingRef = useRef(false);
  const sessionRef = useRef<string | null>(null);
  const reportedErrorRef = useRef("");
  const listRef = useRef<HTMLDivElement | null>(null);
  const transcriptQueue = useRef<Promise<void>>(Promise.resolve());

  const active = phase === "active";
  const roomHeading = mode === "intake" ? "Full report" : mode === "section" ? "Section" : "New note";
  const roomTitle = mode === "section" ? sectionLabel ?? "Section" : mode === "note" ? "New note" : caseTitle;

  function appendSegment(segment: TranscriptSegment) {
    if (!segment.final || !segment.text.trim()) return;
    const role = segment.speaker === "user" ? "clinician" : "agent";
    const entry: Turn = { role, text: segment.text.trim(), segmentId: segment.id };
    setTranscript((turns) => {
      const next = [...turns];
      const index = next.findIndex((turn) => turn.segmentId === entry.segmentId);
      if (index >= 0) next[index] = entry;
      else next.push(entry);
      return next;
    });
    const sessionId = sessionRef.current;
    if (!sessionId) return;
    transcriptQueue.current = transcriptQueue.current
      .then(async () => {
        const res = await fetch(`/api/voice/sessions/${sessionId}/transcript`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ segments: [{ ...entry, at: new Date().toISOString() }] }),
        });
        if (!res.ok) throw new Error("Could not save the live transcript");
      })
      .catch((e) => {
        if (aliveRef.current) setError(e instanceof Error ? e.message : "Could not save the live transcript");
      });
  }

  function reportVoiceError(code: string, message: string) {
    const sessionId = sessionRef.current;
    const text = `${code}: ${message}`;
    if (!sessionId || reportedErrorRef.current === text) return;
    reportedErrorRef.current = text;
    void fetch(`/api/voice/sessions/${sessionId}/error`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, message }),
    }).catch(() => {});
  }

  async function startCall() {
    setPhase("starting");
    setCallStatus("idle");
    setError("");
    setMicBlocked(false);
    reportedErrorRef.current = "";
    startedRef.current = false;
    activeRef.current = false;
    endingRef.current = false;
    startedAtRef.current = Date.now();
    try {
      const res = await fetch(`/api/cases/${caseId}/voice`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, sectionKey, currentValue }),
      });
      const json = (await res.json().catch(() => null)) as StartResponse | null;
      if (!res.ok || !json?.sessionId || !json.token) {
        throw new Error(json?.error || "Could not start the voice room");
      }
      sessionRef.current = json.sessionId;
      await call.start({ token: json.token });
      if (!aliveRef.current) {
        await call.end().catch(() => {});
        return;
      }
      if (!call.isActive) {
        const message = "The call ended before it started. Try again.";
        setPhase("failed");
        setError((current) => current || `ended_before_start: ${message}`);
        reportVoiceError("ended_before_start", message);
        return;
      }
      startedRef.current = true;
      activeRef.current = true;
      setPhase("active");
    } catch (e) {
      if (!aliveRef.current) return;
      const code = (e as { code?: string }).code;
      const message = e instanceof Error ? e.message : "Could not start the voice room";
      if (code === "microphone_failed") setMicBlocked(true);
      setError(code ? `${code}: ${message}` : message);
      setPhase("failed");
      reportVoiceError(code ?? "start_failed", message);
    }
  }

  async function retryMic() {
    if (phase === "failed") {
      void startCall();
      return;
    }
    try {
      await call.setMuted(false);
      setMicBlocked(false);
      setError("");
    } catch (e) {
      setMicBlocked(true);
      setError(e instanceof Error ? e.message : "Microphone access is blocked");
    }
  }

  async function toggleMute() {
    try {
      await call.toggleMute();
      setMicBlocked(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not change the microphone");
    }
  }

  async function endSession() {
    const sessionId = sessionRef.current;
    if (!sessionId || endingRef.current || !startedRef.current) return;
    endingRef.current = true;
    activeRef.current = false;
    setPhase("finishing");
    await call.end().catch(() => {});
    await transcriptQueue.current;
    try {
      const res = await fetch(`/api/voice/sessions/${sessionId}/end`, { method: "POST" });
      const json = (await res.json().catch(() => null)) as EndResponse | null;
      if (!aliveRef.current) return;
      if (!res.ok) throw new Error(json?.error ?? "Could not finish the voice room");
      if (json?.status !== "completed") throw new Error("Could not finish the voice room");
      if (mode === "note") {
        if (!json.note) throw new Error("No speech was captured. Try again to create the note.");
        onApplied({ note: json.note });
        return;
      }
      if (mode === "section") {
        onApplied({ value: json.value ?? null });
        return;
      }
      if (json.report) {
        onApplied({ report: json.report });
        return;
      }
      const latestRes = await fetch(`/api/cases/${caseId}/reports/latest`);
      const latestJson = await latestRes.json().catch(() => null);
      const report = (latestJson?.report ?? latestJson) as ReportPayload | null;
      if (!latestRes.ok || !report?.id) throw new Error("The report could not be loaded");
      onApplied({ report });
    } catch (e) {
      if (!aliveRef.current) return;
      endingRef.current = false;
      setError(e instanceof Error ? e.message : "Could not finish the voice room");
      setPhase("failed");
    }
  }

  function closeRoom() {
    if (phase === "starting" || phase === "finishing") return;
    if (phase === "active" && startedRef.current) {
      if (!window.confirm("Leave the voice room and finish the call?")) return;
      void endSession();
      return;
    }
    onClose();
  }

  useEffect(() => {
    aliveRef.current = true;
    const offs = [
      call.on("status", (status) => {
        if (aliveRef.current) setCallStatus(status);
      }),
      call.on("transcript", (segment) => {
        if (aliveRef.current) appendSegment(segment);
      }),
      call.on("muted", (isMuted) => {
        if (!aliveRef.current) return;
        setMuted(isMuted);
        if (!isMuted) setMicBlocked(false);
      }),
      call.on("error", (err) => {
        if (!aliveRef.current) return;
        setError(`${err.code}: ${err.message}`);
        if (err.code === "microphone_failed") setMicBlocked(true);
        if (!endingRef.current) setPhase("failed");
        reportVoiceError(err.code, err.message);
      }),
      call.on("ended", () => {
        if (!aliveRef.current) return;
        setCallStatus("ended");
        if (endingRef.current) return;
        if (activeRef.current && startedRef.current) {
          void endSession();
          return;
        }
        if (!startedRef.current) {
          const message = "The call ended before it started. Check the config webhook and retry.";
          setError(`ended_before_start: ${message}`);
          setPhase("failed");
          reportVoiceError("ended_before_start", message);
        }
      }),
    ];
    void startCall();
    return () => {
      aliveRef.current = false;
      activeRef.current = false;
      offs.forEach((off) => off());
      void call.end();
    };
    // The call owns one room for its whole lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      closeRoom();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, startedRef]);

  useEffect(() => {
    const id = window.setInterval(() => setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [transcript]);

  const status = (() => {
    if (phase === "failed") return { tone: "failed", label: "Session failed" };
    if (phase === "starting") return { tone: "processing", label: "Opening the voice room" };
    if (phase === "finishing") return { tone: "processing", label: mode === "note" ? "Creating the note from the call" : mode === "section" ? "Updating the section from the call" : "Generating the report from the call" };
    if (micBlocked) return { tone: "warning", label: "Microphone blocked — allow access, then retry" };
    if (muted) return { tone: "connected", label: "Muted" };
    if (callStatus === "speaking") return { tone: "speaking", label: "Agent speaking" };
    if (callStatus === "thinking") return { tone: "processing", label: "Agent thinking" };
    if (callStatus === "listening") return { tone: "listening", label: "Listening" };
    if (callStatus === "connecting") return { tone: "processing", label: "Connecting" };
    if (callStatus === "ended") return { tone: "connected", label: "Call ended" };
    return { tone: "connected", label: "Connected" };
  })();

  return (
    <div className="sheet-backdrop" onClick={closeRoom}>
      <div
        className="sheet voice-room"
        role="dialog"
        aria-modal="true"
        aria-labelledby="voice-room-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="voice-head">
          <div className="voice-head-main">
            <div className="eyebrow">Voice room · {roomHeading}</div>
            <h2 className="voice-title" id="voice-room-title">{roomTitle}</h2>
            {(mode === "section" || mode === "note") && <div className="voice-sub">{caseTitle}</div>}
          </div>
          <div className="voice-head-side">
            <span className="voice-timer" aria-label="Elapsed time">{clock(elapsed)}</span>
            <button type="button" className="btn btn-sm" onClick={closeRoom} aria-label="Close voice room" disabled={phase === "starting" || phase === "finishing"}>
              Close
            </button>
          </div>
        </div>

        <div className="voice-state" data-tone={status.tone} role="status" aria-live="polite">
          {status.tone === "processing" ? <span className="spin" aria-hidden="true" /> : <span className="dot" aria-hidden="true" />}
          <span>{status.label}</span>
        </div>

        <div className="voice-notices">
          {error && <p className="banner banner-error" role="alert">{error}</p>}
          {micBlocked && (
            <div className="banner banner-info voice-mic-notice">
              <span>Microphone access is blocked. Allow microphone access, then retry.</span>
              <button type="button" className="btn btn-sm" onClick={() => void retryMic()}>Retry mic</button>
            </div>
          )}
        </div>

        <div className="voice-transcript" ref={listRef} role="log" aria-live="polite" aria-relevant="additions text">
          {transcript.map((turn, index) => (
            <div key={`${turn.segmentId ?? index}-${index}`} className={`voice-line voice-${turn.role}`} aria-label={turn.role === "agent" ? "Agent" : "You"}>
              <p>{turn.text}</p>
            </div>
          ))}
          {transcript.length === 0 && (
            <p className="voice-empty">
              {phase === "starting" ? "Opening the voice room…" : phase === "failed" ? "The room is not connected." : "Waiting for the agent…"}
            </p>
          )}
        </div>

        <div className="voice-foot">
          <div className="voice-controls">
            {phase === "failed" ? (
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void startCall()}>Try again</button>
            ) : (
              <>
                <button type="button" className="btn btn-sm" onClick={() => void toggleMute()} disabled={!active} aria-pressed={muted}>
                  {muted ? "Unmute" : "Mute"}
                </button>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => void endSession()} disabled={!active}>
                  {phase === "finishing" ? "Finishing…" : "Finish"}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
