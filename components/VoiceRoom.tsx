"use client";
import { useEffect, useRef, useState } from "react";
import { HeyKoalaCall, type CallStatus, type TranscriptSegment } from "@heykoalaai/client";
import { useBodyScrollLock } from "@/components/useBodyScrollLock";
import { isEcho, normalizeSpeech, shouldMuteForStatus, shouldReleaseMicForStatus, SPEAK_GUARD_MS } from "@/lib/voice/echo";

type VoiceMode = "intake" | "section" | "note";
type Phase = "starting" | "active" | "finishing" | "failed";
type Turn = { role: "agent" | "clinician"; text: string; segmentId?: string };
type ReportPayload = { id: string; data: Record<string, string | null>; approvals: Record<string, boolean>; updatedAt: string };
type VoiceNote = { id: string; kind: string; title: string; text: string; audioPath: string | null; imagePath: string | null; position: number; createdAt: string };
type VoiceResult = { report?: ReportPayload; value?: string | null; note?: VoiceNote };
type StartResponse = { sessionId: string; provider: "heykhoala"; token?: string; roomName?: string; agentName?: string; firstMessage?: string; error?: string };
type ServerTranscriptEntry = { role: "agent" | "clinician"; text: string; segmentId?: string; at?: string };
type SessionSnapshot = { transcript?: ServerTranscriptEntry[]; summary?: { endRequested?: boolean } };
type PendingTranscript = { role: "agent" | "clinician"; text: string; at: string; segmentId?: string };

async function fetchWithRetry(url: string, init: RequestInit, attempts = 4): Promise<Response> {
  let last: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const res = await fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(10_000) });
      if (res.status < 500) return res;
      last = new Error(`HTTP ${res.status}`);
    } catch (e) {
      last = e;
    }
    if (attempt < attempts - 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 400 * 2 ** attempt));
    }
  }
  throw last instanceof Error ? last : new Error("Network request failed");
}

const IN_FLIGHT_STARTS = new Map<string, number>();
const START_GUARD_MS = 8_000;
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
  const [autoMuted, setAutoMuted] = useState(false);
  const [micBlocked, setMicBlocked] = useState(false);
  const [connectionLost, setConnectionLost] = useState(false);
  const [finishRetry, setFinishRetry] = useState(false);
  const [error, setError] = useState("");
  const [elapsed, setElapsed] = useState(0);

  const aliveRef = useRef(true);
  const startedAtRef = useRef(Date.now());
  const startedRef = useRef(false);
  const activeRef = useRef(false);
  const endingRef = useRef(false);
  const sessionRef = useRef<string | null>(null);
  const reportedErrorRef = useRef("");
  const startingRef = useRef(false);
  const callStatusRef = useRef<CallStatus>("idle");
  const manualMutedRef = useRef(false);
  const autoMutedRef = useRef(false);
  const guardRef = useRef<number | null>(null);
  const lastAgentRef = useRef<{ text: string; at: number } | null>(null);
  const autoEndRef = useRef(false);
  const autoEndTimerRef = useRef<number | null>(null);
  const pendingTranscriptsRef = useRef<PendingTranscript[]>([]);
  const transcriptFlushRef = useRef<Promise<boolean>>(Promise.resolve(true));
  const listRef = useRef<HTMLDivElement | null>(null);

  const active = phase === "active";
  const roomHeading = mode === "intake" ? "Full report" : mode === "section" ? "Section" : "New note";
  const roomTitle = mode === "section" ? sectionLabel ?? "Section" : mode === "note" ? "New note" : caseTitle;

  function clearGuard() {
    if (guardRef.current !== null) {
      window.clearTimeout(guardRef.current);
      guardRef.current = null;
    }
  }

  function muteWhileAgentSpeaks() {
    clearGuard();
    autoMutedRef.current = true;
    setAutoMuted(true);
    if (!manualMutedRef.current) {
      void call.setMuted(true).catch((e) => {
        if (aliveRef.current) setError(e instanceof Error ? e.message : "Could not mute the microphone");
      });
    }
  }

  function releaseMicAfterGuard() {
    clearGuard();
    if (manualMutedRef.current) {
      autoMutedRef.current = false;
      setAutoMuted(false);
      return;
    }
    guardRef.current = window.setTimeout(() => {
      guardRef.current = null;
      if (!aliveRef.current || manualMutedRef.current || callStatusRef.current === "speaking") {
        if (manualMutedRef.current) {
          autoMutedRef.current = false;
          setAutoMuted(false);
        }
        return;
      }
      void call
        .setMuted(false)
        .then(() => {
          if (!aliveRef.current) return;
          autoMutedRef.current = false;
          setAutoMuted(false);
        })
        .catch((e) => {
          if (aliveRef.current) setError(e instanceof Error ? e.message : "Could not unmute the microphone");
        });
    }, SPEAK_GUARD_MS);
  }

  function holdMicMuted() {
    if (manualMutedRef.current) return;
    autoMutedRef.current = true;
    setAutoMuted(true);
    void call.setMuted(true).catch(() => {});
    releaseMicAfterGuard();
  }

  async function flushTranscripts(): Promise<boolean> {
    const job = transcriptFlushRef.current.then(
      async () => {
        const sessionId = sessionRef.current;
        if (!sessionId) return false;
        while (pendingTranscriptsRef.current.length) {
          const batch = pendingTranscriptsRef.current.slice(0, 50);
          try {
            const res = await fetchWithRetry(`/api/voice/sessions/${sessionId}/transcript`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ segments: batch }),
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
          } catch {
            if (aliveRef.current) setConnectionLost(true);
            return false;
          }
          pendingTranscriptsRef.current.splice(0, batch.length);
        }
        if (aliveRef.current) setConnectionLost(false);
        return true;
      },
      async () => false
    );
    transcriptFlushRef.current = job;
    return job;
  }

  function appendSegment(segment: TranscriptSegment) {
    const text = segment.text.trim();
    if (!text) return;
    if (segment.speaker === "agent") {
      lastAgentRef.current = { text, at: Date.now() };
      console.info("voice agent transcript", segment.final, segment.id);
      if (!segment.final) return;
    } else if (segment.final) {
      const lastAgent = lastAgentRef.current;
      if (lastAgent && isEcho(text, lastAgent.text, Date.now() - lastAgent.at)) {
        console.info("echo_suppressed", {
          sessionId: sessionRef.current,
          words: text.split(/\s+/).length,
          elapsedMs: Date.now() - lastAgent.at,
        });
        holdMicMuted();
        return;
      }
    }
    if (!segment.final) return;
    const role = segment.speaker === "user" ? "clinician" : "agent";
    const entry: Turn = { role, text, segmentId: segment.id };
    setTranscript((turns) => {
      const next = [...turns];
      let index = next.findIndex((turn) => turn.segmentId === entry.segmentId);
      if (index < 0) {
        index = next.findIndex(
          (turn) => turn.role === entry.role && normalizeSpeech(turn.text) === normalizeSpeech(entry.text)
        );
      }
      if (index >= 0) next[index] = entry;
      else next.push(entry);
      return next;
    });
    pendingTranscriptsRef.current.push({
      role,
      text,
      at: new Date().toISOString(),
      ...(entry.segmentId ? { segmentId: entry.segmentId } : {}),
    });
    void flushTranscripts();
  }

  function mergeServerTranscript(entries: ServerTranscriptEntry[]) {
    if (!entries.length) return;
    setTranscript((turns) => {
      const result: Turn[] = [];
      const seenIds = new Set<string>();
      const seenText = new Set<string>();
      for (const entry of entries) {
        const text = entry.text.trim();
        if (!text) continue;
        const key = `${entry.role}|${normalizeSpeech(text)}`;
        if ((entry.segmentId && seenIds.has(entry.segmentId)) || seenText.has(key)) continue;
        result.push({ role: entry.role, text, segmentId: entry.segmentId });
        if (entry.segmentId) seenIds.add(entry.segmentId);
        seenText.add(key);
      }
      for (const turn of turns) {
        const text = turn.text.trim();
        if (!text) continue;
        const key = `${turn.role}|${normalizeSpeech(text)}`;
        if ((turn.segmentId && seenIds.has(turn.segmentId)) || seenText.has(key)) continue;
        result.push(turn);
        if (turn.segmentId) seenIds.add(turn.segmentId);
        seenText.add(key);
      }
      return result;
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
    if (startingRef.current) return;
    const startKey = `${caseId}:${mode}`;
    const now = Date.now();
    const prior = IN_FLIGHT_STARTS.get(startKey);
    if (prior !== undefined && now - prior < START_GUARD_MS) {
      setError("A voice room start is already in progress. Wait for it to open.");
      setPhase("failed");
      return;
    }
    startingRef.current = true;
    IN_FLIGHT_STARTS.set(startKey, now);
    setPhase("starting");
    setCallStatus("idle");
    callStatusRef.current = "idle";
    setMuted(false);
    setAutoMuted(false);
    setError("");
    setMicBlocked(false);
    setConnectionLost(false);
    setFinishRetry(false);
    pendingTranscriptsRef.current = [];
    transcriptFlushRef.current = Promise.resolve(true);
    reportedErrorRef.current = "";
    manualMutedRef.current = false;
    autoMutedRef.current = false;
    lastAgentRef.current = null;
    autoEndRef.current = false;
    if (autoEndTimerRef.current !== null) {
      window.clearTimeout(autoEndTimerRef.current);
      autoEndTimerRef.current = null;
    }
    clearGuard();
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
      if (json.firstMessage) {
        lastAgentRef.current = { text: json.firstMessage, at: Date.now() };
      }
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
    } finally {
      startingRef.current = false;
      IN_FLIGHT_STARTS.delete(startKey);
    }
  }

  async function retryMic() {
    if (phase === "failed") {
      void startCall();
      return;
    }
    try {
      await call.setMuted(false);
      manualMutedRef.current = false;
      setMicBlocked(false);
      setError("");
    } catch (e) {
      setMicBlocked(true);
      setError(e instanceof Error ? e.message : "Microphone access is blocked");
    }
  }

  async function toggleMute() {
    const next = !manualMutedRef.current;
    try {
      await call.setMuted(next);
      manualMutedRef.current = next;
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
    const saved = await flushTranscripts();
    if (!saved) {
      if (!aliveRef.current) return;
      endingRef.current = false;
      setFinishRetry(true);
      setPhase("failed");
      return;
    }
    try {
      const res = await fetchWithRetry(`/api/voice/sessions/${sessionId}/end`, { method: "POST" });
      const json = (await res.json().catch(() => null)) as EndResponse | null;
      if (!aliveRef.current) return;
      if (!res.ok) throw new Error(json?.error ?? "Could not finish the voice room");
      if (json?.status !== "completed") throw new Error("Could not finish the voice room");
      setConnectionLost(false);
      setFinishRetry(false);
      if (mode === "note") {
        if (!json.note) {
          endingRef.current = false;
          setError("No speech was captured. Try again to create the note.");
          setPhase("failed");
          return;
        }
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
    } catch {
      if (!aliveRef.current) return;
      endingRef.current = false;
      setFinishRetry(true);
      setConnectionLost(true);
      setPhase("failed");
    }
  }

  function scheduleAutoEnd() {
    if (autoEndRef.current) return;
    autoEndRef.current = true;
    if (callStatusRef.current === "speaking") {
      console.info("end_call_while_speaking", sessionRef.current);
    }
    const requestedAt = Date.now();
    const check = () => {
      if (!aliveRef.current) return;
      if (callStatusRef.current === "speaking") {
        autoEndTimerRef.current = window.setTimeout(check, 250);
        return;
      }
      const remaining = 2_000 - (Date.now() - requestedAt);
      if (remaining > 0) {
        autoEndTimerRef.current = window.setTimeout(check, remaining);
        return;
      }
      autoEndTimerRef.current = null;
      void endSession();
    };
    autoEndTimerRef.current = window.setTimeout(check, 2_000);
  }

  async function retryConnection() {
    setError("");
    setConnectionLost(false);
    const saved = await flushTranscripts();
    if (!saved) return;
    if (finishRetry) {
      setFinishRetry(false);
      await endSession();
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
        if (!aliveRef.current) return;
        callStatusRef.current = status;
        setCallStatus(status);
        if (shouldMuteForStatus(status)) muteWhileAgentSpeaks();
        else if (shouldReleaseMicForStatus(status)) releaseMicAfterGuard();
        else if (status === "ended") clearGuard();
      }),
      call.on("transcript", (segment) => {
        if (aliveRef.current) appendSegment(segment);
      }),
      call.on("muted", (isMuted) => {
        if (!aliveRef.current) return;
        setMuted(isMuted);
        if (!isMuted) {
          autoMutedRef.current = false;
          setAutoMuted(false);
          setMicBlocked(false);
        }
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
        clearGuard();
        autoMutedRef.current = false;
        setAutoMuted(false);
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
      clearGuard();
      if (autoEndTimerRef.current !== null) {
        window.clearTimeout(autoEndTimerRef.current);
        autoEndTimerRef.current = null;
      }
      offs.forEach((off) => off());
      void call.end();
    };
    // The call owns one room for its whole lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call]);

  useEffect(() => {
    if (!active) return;
    const sessionId = sessionRef.current;
    if (!sessionId) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const res = await fetch(`/api/voice/sessions/${sessionId}`, { cache: "no-store" });
        if (!res.ok) return;
        const snapshot = (await res.json()) as SessionSnapshot;
        if (cancelled || !aliveRef.current) return;
        if (snapshot.transcript?.length) mergeServerTranscript(snapshot.transcript);
        if (snapshot.summary?.endRequested) scheduleAutoEnd();
      } catch {
        // A missed poll is harmless; the next one retries.
      }
    };
    const id = window.setInterval(() => void tick(), 1000);
    void tick();
    return () => {
      cancelled = true;
      window.clearInterval(id);
      if (autoEndTimerRef.current !== null) {
        window.clearTimeout(autoEndTimerRef.current);
        autoEndTimerRef.current = null;
      }
    };
    // The poll follows this room's session for its lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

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
    if (connectionLost) return { tone: "warning", label: "Connection lost - retry" };
    if (phase === "failed") return { tone: "failed", label: "Session failed" };
    if (phase === "starting") return { tone: "processing", label: "Opening the voice room" };
    if (phase === "finishing") return { tone: "processing", label: mode === "note" ? "Creating the note from the call" : mode === "section" ? "Updating the section from the call" : "Generating the report from the call" };
    if (micBlocked) return { tone: "warning", label: "Microphone blocked — allow access, then retry" };
    if (callStatus === "speaking") return { tone: "speaking", label: "Agent speaking — mic muted" };
    if (autoMuted) return { tone: "connected", label: "Mic muted while agent speaks" };
    if (muted) return { tone: "connected", label: "Muted" };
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
          {connectionLost ? (
            <div className="banner banner-error voice-mic-notice" role="alert">
              <span>Connection lost - retry</span>
              <button type="button" className="btn btn-sm" onClick={() => void retryConnection()}>Retry</button>
            </div>
          ) : (
            error && <p className="banner banner-error" role="alert">{error}</p>
          )}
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
              finishRetry ? (
                <button type="button" className="btn btn-sm btn-primary" onClick={() => void retryConnection()}>Retry finish</button>
              ) : (
                <button type="button" className="btn btn-sm btn-primary" onClick={() => void startCall()}>Try again</button>
              )
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void toggleMute()}
                  disabled={!active || callStatus === "speaking" || autoMuted}
                  aria-pressed={autoMuted || muted}
                  title={autoMuted ? "The mic is muted while the agent speaks" : undefined}
                >
                  {autoMuted ? "Mic muted" : muted ? "Unmute" : "Mute"}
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
