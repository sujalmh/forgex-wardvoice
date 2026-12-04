"use client";
import { useEffect, useRef, useState } from "react";
import type { Room } from "livekit-client";
import { useBodyScrollLock } from "@/components/useBodyScrollLock";

type VoiceMode = "intake" | "section" | "note";
type Provider = "heykhoala_mock" | "heykhoala";
type ReportPayload = { id: string; data: Record<string, string | null>; approvals: Record<string, boolean>; updatedAt: string };
type VoiceNote = { id: string; kind: string; title: string; text: string; audioPath: string | null; imagePath: string | null; position: number; createdAt: string };
type VoiceResult = { report?: ReportPayload; value?: string | null; note?: VoiceNote };
type Phase = "starting" | "active" | "finishing" | "failed";
type AgentState = "starting" | "connected" | "listening" | "thinking" | "speaking";
type Turn = { role: "agent" | "clinician"; text: string };
type SessionSummary = { reportId?: string; value?: string | null; noteId?: string; error?: string; currentValue?: string | null };
type SessionState = {
  id: string;
  caseId: string;
  provider: Provider;
  mode: VoiceMode;
  sectionKey: string | null;
  status: "active" | "processing" | "analyzing" | "completed" | "failed";
  transcript: Turn[];
  summary: SessionSummary;
  createdAt: string;
  endedAt: string | null;
};
type StartResponse = {
  sessionId: string;
  provider: Provider;
  firstMessage?: string;
  callId?: string;
  roomName?: string;
  agentName?: string;
  token?: string;
  livekitUrl?: string;
  error?: string;
};
type EndResponse = {
  status?: "active" | "processing" | "analyzing" | "completed" | "failed";
  report?: ReportPayload;
  value?: string | null;
  note?: VoiceNote;
  error?: string;
};

type SpeechAlternative = { transcript: string };
type SpeechResult = { isFinal: boolean; [index: number]: SpeechAlternative };
type SpeechResultList = { length: number; [index: number]: SpeechResult };
type SpeechEvent = { resultIndex: number; results: SpeechResultList };
type Recognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
};
type RecognitionCtor = new () => Recognition;

const POLL_INTERVAL_MS = 3000;
const POLL_LIMIT_MS = 5 * 60 * 1000;

// StrictMode replays mount effects in development; share the in-flight start so
// one opening never creates two rooms (or two Hey Koala calls).
const startRequests = new Map<string, Promise<StartResponse>>();

function pageLang(): string {
  return document.documentElement.lang || "en";
}

function recognitionCtor(): RecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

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
  const [phase, setPhase] = useState<Phase>("starting");
  const [provider, setProvider] = useState<Provider | null>(null);
  const [agentState, setAgentState] = useState<AgentState>("starting");
  const [transcript, setTranscript] = useState<Turn[]>([]);
  const [interim, setInterim] = useState("");
  const [input, setInput] = useState("");
  const [muted, setMuted] = useState(false);
  const [micBlocked, setMicBlocked] = useState(false);
  const [speechUnsupported, setSpeechUnsupported] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [elapsed, setElapsed] = useState(0);

  const aliveRef = useRef(true);
  const genRef = useRef(0);
  const startedRef = useRef(false);
  const activeRef = useRef(false);
  const mutedRef = useRef(false);
  const busyRef = useRef(false);
  const speakingRef = useRef(false);
  const blockedRef = useRef(false);
  const endingRef = useRef(false);
  const endedRef = useRef(false);
  const sessionRef = useRef<string | null>(null);
  const sendSeqRef = useRef(0);
  const recRef = useRef<Recognition | null>(null);
  const recRunningRef = useRef(false);
  const restartTimerRef = useRef<number | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const pollStartedRef = useRef(0);
  const roomRef = useRef<Room | null>(null);
  const audioRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const startedAtRef = useRef(Date.now());

  function cancelSpeech() {
    speakingRef.current = false;
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }

  function speak(text: string): Promise<void> {
    const line = text.trim();
    if (!line || typeof window === "undefined" || !("speechSynthesis" in window)) return Promise.resolve();
    return new Promise((resolve) => {
      if (!aliveRef.current || !activeRef.current || mutedRef.current) {
        resolve();
        return;
      }
      const utter = new SpeechSynthesisUtterance(line);
      utter.lang = pageLang();
      speakingRef.current = true;
      setAgentState("speaking");
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        speakingRef.current = false;
        resolve();
      };
      utter.onend = finish;
      utter.onerror = finish;
      try {
        window.speechSynthesis.speak(utter);
      } catch {
        finish();
      }
    });
  }

  function startListening() {
    if (!aliveRef.current || !activeRef.current) return;
    if (mutedRef.current || blockedRef.current || busyRef.current || speakingRef.current) return;
    if (recRunningRef.current) return;
    const recognition = recRef.current ?? createRecognition();
    if (!recognition) return;
    try {
      recognition.start();
      recRunningRef.current = true;
      setAgentState("listening");
    } catch {
      recRunningRef.current = false;
    }
  }

  function stopListening() {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    const recognition = recRef.current;
    if (!recognition) return;
    try {
      recognition.abort();
    } catch {
      // abort throws when recognition is already stopped
    }
    recRunningRef.current = false;
  }

  function createRecognition(): Recognition | null {
    const Ctor = recognitionCtor();
    if (!Ctor) {
      setSpeechUnsupported(true);
      setAgentState("connected");
      return null;
    }
    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = pageLang();
    recognition.onresult = (event) => {
      let finalText = "";
      let interimText = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result[0]?.transcript ?? "";
        if (result.isFinal) finalText += text;
        else interimText += text;
      }
      setInterim(interimText);
      if (finalText.trim()) {
        setInterim("");
        void sendTurn(finalText);
      }
    };
    recognition.onerror = (event) => {
      recRunningRef.current = false;
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        blockedRef.current = true;
        setMicBlocked(true);
        setAgentState("connected");
      }
    };
    recognition.onend = () => {
      recRunningRef.current = false;
      if (!aliveRef.current || !activeRef.current) return;
      if (mutedRef.current || blockedRef.current || busyRef.current || speakingRef.current) return;
      restartTimerRef.current = window.setTimeout(() => {
        restartTimerRef.current = null;
        startListening();
      }, 300);
    };
    recRef.current = recognition;
    return recognition;
  }

  async function sendTurn(text: string) {
    const message = text.trim();
    const sessionId = sessionRef.current;
    if (!message || !sessionId || !activeRef.current || busyRef.current) return;
    const seq = ++sendSeqRef.current;
    busyRef.current = true;
    stopListening();
    cancelSpeech();
    setInterim("");
    setInput("");
    setError("");
    setDone(false);
    setAgentState("thinking");
    setTranscript((turns) => [...turns, { role: "clinician", text: message }]);
    try {
      const res = await fetch(`/api/voice/sessions/${sessionId}/turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: message }),
      });
      const json = await res.json().catch(() => null);
      if (!aliveRef.current) return;
      if (!res.ok) throw new Error(json?.error ?? "The agent could not reply");
      const reply = typeof json?.reply === "string" ? json.reply : "";
      if (reply) setTranscript((turns) => [...turns, { role: "agent", text: reply }]);
      if (json?.done === true) setDone(true);
      await speak(reply);
    } catch (e) {
      if (!aliveRef.current) return;
      setError(e instanceof Error ? e.message : "The agent could not reply");
    } finally {
      if (seq !== sendSeqRef.current) return;
      busyRef.current = false;
      if (aliveRef.current && activeRef.current) {
        if (!mutedRef.current && !blockedRef.current) startListening();
        else setAgentState("connected");
      }
    }
  }

  function toggleMute() {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (provider === "heykhoala") {
      void roomRef.current?.localParticipant
        .setMicrophoneEnabled(!next)
        .catch(() => setError("Could not change the microphone."));
      return;
    }
    if (next) {
      stopListening();
      cancelSpeech();
      setInterim("");
      setAgentState("connected");
    } else {
      startListening();
    }
  }

  function interrupt() {
    cancelSpeech();
    busyRef.current = false;
    startListening();
  }

  function applyResult(result: VoiceResult) {
    if (!aliveRef.current) return;
    activeRef.current = false;
    endingRef.current = true;
    onApplied(result);
    onClose();
  }

  async function applySessionResult(session: { mode: VoiceMode; summary?: SessionSummary }) {
    if (session.mode === "section") {
      applyResult({ value: session.summary?.value ?? null });
      return;
    }
    if (session.mode === "note") {
      const noteId = session.summary?.noteId;
      if (!noteId) {
        applyResult({});
        return;
      }
      const res = await fetch(`/api/blocks/${noteId}`);
      const note = (await res.json().catch(() => null)) as VoiceNote | null;
      if (!res.ok || !note?.id) throw new Error("The note could not be loaded");
      applyResult({ note });
      return;
    }
    const res = await fetch(`/api/cases/${caseId}/reports/latest`);
    const json = await res.json().catch(() => null);
    const report = (json?.report ?? json) as ReportPayload | null;
    if (!res.ok || !report?.id) throw new Error("The report could not be loaded");
    applyResult({ report });
  }

  function pollSession(sessionId: string, pollStartedAt: number) {
    if (!aliveRef.current) return;
    pollTimerRef.current = window.setTimeout(async () => {
      pollTimerRef.current = null;
      if (!aliveRef.current) return;
      try {
        const res = await fetch(`/api/voice/sessions/${sessionId}`);
        const session = (await res.json().catch(() => null)) as SessionState | null;
        if (!aliveRef.current) return;
        if (!res.ok || !session) throw new Error("Could not check the voice session");
        if (session.status === "completed") {
          await applySessionResult(session);
          return;
        }
        if (session.status === "failed") {
          setError(session.summary?.error ?? "The voice session failed.");
          setPhase("failed");
          return;
        }
        if (Date.now() - pollStartedAt > POLL_LIMIT_MS) {
          setError("The voice session is taking longer than expected. Check the case for the result.");
          setPhase("failed");
          return;
        }
        pollSession(sessionId, pollStartedAt);
      } catch (e) {
        if (!aliveRef.current) return;
        if (Date.now() - pollStartedAt <= POLL_LIMIT_MS) {
          pollSession(sessionId, pollStartedAt);
          return;
        }
        setError(e instanceof Error ? e.message : "Could not check the voice session");
        setPhase("failed");
      }
    }, POLL_INTERVAL_MS);
  }

  async function endSession() {
    const sessionId = sessionRef.current;
    if (!sessionId || !startedRef.current || endingRef.current) return;
    endingRef.current = true;
    activeRef.current = false;
    stopListening();
    cancelSpeech();
    setInterim("");
    setError("");
    setPhase("finishing");
    setAgentState("thinking");
    try {
      const res = await fetch(`/api/voice/sessions/${sessionId}/end`, { method: "POST" });
      const json = (await res.json().catch(() => null)) as EndResponse | null;
      if (!aliveRef.current) return;
      if (!res.ok) throw new Error(json?.error ?? "Could not finish the voice room");
      endedRef.current = true;
      if (json?.status === "completed") {
        if (mode === "note") {
          applyResult(json.note ? { note: json.note } : {});
          return;
        }
        if (mode === "section") {
          applyResult({ value: json.value ?? null });
          return;
        }
        if (json.report) {
          applyResult({ report: json.report });
          return;
        }
        await applySessionResult({ mode, summary: { value: json.value ?? null } });
        return;
      }
      pollStartedRef.current = Date.now();
      pollSession(sessionId, pollStartedRef.current);
    } catch (e) {
      if (!aliveRef.current) return;
      endingRef.current = false;
      const message = e instanceof Error ? e.message : "Could not finish the voice room";
      const session = await fetch(`/api/voice/sessions/${sessionId}`)
        .then((r) => (r.ok ? (r.json() as Promise<SessionState>) : null))
        .catch(() => null);
      if (!aliveRef.current) return;
      if (session?.status === "failed") {
        endedRef.current = session.provider === "heykhoala";
        setError(session.summary?.error ?? message);
        setPhase("failed");
        return;
      }
      setError(message);
      setPhase("failed");
    }
  }

  function retry() {
    if (!startedRef.current) {
      sessionRef.current = null;
      setError("");
      setDone(false);
      setTranscript([]);
      setInterim("");
      setPhase("starting");
      void start(genRef.current);
      return;
    }
    setError("");
    setPhase("finishing");
    if (!endedRef.current) {
      endingRef.current = false;
      void endSession();
      return;
    }
    pollStartedRef.current = pollStartedRef.current || Date.now();
    pollSession(sessionRef.current!, pollStartedRef.current);
  }

  function leave() {
    if (!startedRef.current || endingRef.current) return;
    activeRef.current = false;
    const room = roomRef.current;
    roomRef.current = null;
    if (room) room.disconnect();
    void endSession();
  }

  function closeRoom() {
    if (phase === "starting" || phase === "finishing") return;
    if (phase === "active" && startedRef.current) {
      if (!window.confirm("Leave the voice room and generate from what was said so far?")) return;
      if (provider === "heykhoala") leave();
      else void endSession();
      return;
    }
    onClose();
  }

  async function connectRoom(url: string, token: string) {
    const { Room: LiveKitRoom, RoomEvent } = await import("livekit-client");
    if (!aliveRef.current) return;
    const room = new LiveKitRoom();
    roomRef.current = room;
    room.on(RoomEvent.TrackSubscribed, (track) => {
      audioRef.current?.appendChild(track.attach());
    });
    room.on(RoomEvent.TrackUnsubscribed, (track) => {
      track.detach().forEach((el) => el.remove());
    });
    room.on(RoomEvent.Disconnected, () => {
      // The agent can end the call itself (duration/silence limits). Treat that
      // as a normal end and wait for the analysis webhook instead of failing.
      if (!aliveRef.current || !activeRef.current) return;
      void endSession();
    });
    await room.connect(url, token);
    if (!aliveRef.current) {
      room.disconnect();
      return;
    }
    try {
      await room.localParticipant.setMicrophoneEnabled(true);
    } catch {
      if (aliveRef.current) setError("Microphone access is blocked. The call can continue, but the agent cannot hear you.");
    }
  }

  function requestStart(): Promise<StartResponse> {
    const key = `${caseId}|${mode}|${sectionKey ?? ""}|${currentValue ?? ""}`;
    const existing = startRequests.get(key);
    if (existing) return existing;
    const request = fetch(`/api/cases/${caseId}/voice`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, sectionKey, currentValue }),
    }).then(async (res) => {
      const json = (await res.json().catch(() => null)) as StartResponse | null;
      if (!res.ok) throw new Error(json?.error ?? "Could not start the voice room");
      if (!json?.sessionId) throw new Error("Could not start the voice room");
      return json;
    });
    startRequests.set(key, request);
    void request.finally(() => startRequests.delete(key)).catch(() => {});
    return request;
  }

  async function start(gen: number) {
    const live = () => aliveRef.current && genRef.current === gen;
    setError("");
    setPhase("starting");
    setAgentState("starting");
    try {
      const json = await requestStart();
      if (!live()) return;
      sessionRef.current = json.sessionId;
      setProvider(json.provider);
      if (json.provider === "heykhoala_mock") {
        startedRef.current = true;
        activeRef.current = true;
        setPhase("active");
        const firstMessage = typeof json.firstMessage === "string" ? json.firstMessage : "";
        if (firstMessage) setTranscript([{ role: "agent", text: firstMessage }]);
        await speak(firstMessage);
        if (live() && activeRef.current) startListening();
        return;
      }
      if (!json.token || !json.livekitUrl) throw new Error("The voice room is missing its connection details");
      await connectRoom(json.livekitUrl, json.token);
      if (!live()) return;
      startedRef.current = true;
      activeRef.current = true;
      setPhase("active");
      setAgentState("connected");
    } catch (e) {
      if (!aliveRef.current || genRef.current !== gen) return;
      const room = roomRef.current;
      roomRef.current = null;
      if (room) room.disconnect();
      setError(e instanceof Error ? e.message : "Could not start the voice room");
      setPhase("failed");
    }
  }

  useEffect(() => {
    const gen = ++genRef.current;
    aliveRef.current = true;
    startedAtRef.current = Date.now();
    void start(gen);
    return () => {
      aliveRef.current = false;
      if (genRef.current === gen) genRef.current += 1;
      activeRef.current = false;
      stopListening();
      if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
      if (pollTimerRef.current !== null) window.clearTimeout(pollTimerRef.current);
      const recognition = recRef.current;
      recRef.current = null;
      if (recognition) {
        recognition.onresult = null;
        recognition.onerror = null;
        recognition.onend = null;
      }
      cancelSpeech();
      const room = roomRef.current;
      roomRef.current = null;
      if (room) room.disconnect();
      audioRef.current?.replaceChildren();
    };
    // The room owns one session for its whole lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      closeRoom();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeRoom]);

  useEffect(() => {
    const id = window.setInterval(() => setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [transcript, interim]);

  const state = (() => {
    if (phase === "failed") return { tone: "failed", label: "Session failed" };
    if (phase === "starting") return { tone: "processing", label: "Opening the voice room" };
    if (phase === "finishing") {
      return { tone: "processing", label: mode === "intake" ? "Generating the report from the call" : "Updating the section from the call" };
    }
    if (provider === "heykhoala") return { tone: "connected", label: "Connected. The full transcript is produced after the call." };
    if (micBlocked) return { tone: "warning", label: "Microphone blocked — type your answers below." };
    if (speechUnsupported) return { tone: "warning", label: "Speech input unavailable — type your answers below." };
    if (muted) return { tone: "connected", label: "Muted" };
    if (agentState === "thinking") return { tone: "processing", label: "Thinking" };
    if (agentState === "speaking") return { tone: "speaking", label: "Speaking" };
    if (agentState === "listening") return { tone: "listening", label: "Listening" };
    return { tone: "connected", label: "Connected" };
  })();

  const active = phase === "active";
  const sending = agentState === "thinking" && phase === "active";

  return (
    <div className="sheet-backdrop" onClick={closeRoom}>
      <div
        ref={dialogRef}
        className="sheet voice-room"
        role="dialog"
        aria-modal="true"
        aria-labelledby="voice-room-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="voice-head">
          <div className="voice-head-main">
            <div className="eyebrow">
              Voice room · {mode === "intake" ? "Full report" : mode === "section" ? "Section" : "New note"}
            </div>
            <h2 className="voice-title" id="voice-room-title">
              {mode === "section" ? sectionLabel ?? "Section" : mode === "note" ? "New note" : caseTitle}
            </h2>
            {(mode === "section" || mode === "note") && <div className="voice-sub">{caseTitle}</div>}
          </div>
          <div className="voice-head-side">
            <span className="voice-timer" aria-label="Elapsed time">{clock(elapsed)}</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={closeRoom}
              aria-label="Close voice room"
              disabled={phase === "starting" || phase === "finishing"}
            >
              Close
            </button>
          </div>
        </div>

        <div className="voice-state" data-tone={state.tone} role="status" aria-live="polite">
          {state.tone === "processing" ? <span className="spin" aria-hidden="true" /> : <span className="dot" aria-hidden="true" />}
          <span>{state.label}</span>
        </div>

        <div className="voice-notices">
          {error && <p className="banner banner-error" role="alert">{error}</p>}
          {done && phase === "active" && <p className="banner banner-info" role="status">The agent has enough detail. Finish to generate.</p>}
        </div>

        <div className="voice-transcript" ref={listRef} role="log" aria-live="polite" aria-relevant="additions text">
          {transcript.map((turn, index) => (
            <div key={index} className={`voice-line voice-${turn.role}`} aria-label={turn.role === "agent" ? "Agent" : "You"}>
              <p>{turn.text}</p>
            </div>
          ))}
          {interim && (
            <div className="voice-line voice-clinician voice-interim" aria-label="You">
              <p>{interim}</p>
            </div>
          )}
          {transcript.length === 0 && !interim && (
            <p className="voice-empty">
              {provider === "heykhoala"
                ? "No live transcript in this mode."
                : phase === "starting"
                  ? "Opening the voice room…"
                  : phase === "failed"
                    ? "The room is not connected."
                    : "Waiting for the agent…"}
            </p>
          )}
        </div>

        <div ref={audioRef} className="voice-audio" aria-hidden="true" />

        <div className="voice-foot">
          {provider !== "heykhoala" && (
            <div className="voice-compose">
              <input
                className="input"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  void sendTurn(input);
                }}
                placeholder="Type instead of speaking"
                aria-label="Type a reply to the agent"
                disabled={!active}
              />
              <button type="button" className="btn" onClick={() => void sendTurn(input)} disabled={!active || sending}>
                Send
              </button>
            </div>
          )}
          <div className="voice-controls">
            {phase === "failed" ? (
              <button type="button" className="btn btn-sm btn-primary" onClick={retry}>Try again</button>
            ) : provider === "heykhoala" ? (
              <>
                <button type="button" className="btn btn-sm" onClick={toggleMute} disabled={!active} aria-pressed={muted}>
                  {muted ? "Unmute" : "Mute"}
                </button>
                <button type="button" className="btn btn-sm btn-primary" onClick={leave} disabled={!active}>
                  {phase === "finishing" ? "Ending…" : "Leave"}
                </button>
              </>
            ) : (
              <>
                <button type="button" className="btn btn-sm" onClick={toggleMute} disabled={!active} aria-pressed={muted}>
                  {muted ? "Unmute" : "Mute"}
                </button>
                {agentState === "speaking" && active && (
                  <button type="button" className="btn btn-sm" onClick={interrupt}>Interrupt</button>
                )}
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
