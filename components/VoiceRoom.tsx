"use client";
import { useEffect, useRef, useState } from "react";
import type { Participant, Room, Track, TranscriptionSegment } from "livekit-client";
import { useBodyScrollLock } from "@/components/useBodyScrollLock";

type VoiceMode = "intake" | "section" | "note";
type Phase = "starting" | "active" | "finishing" | "failed";
type AgentState = "starting" | "connected" | "listening" | "speaking";
type Turn = { role: "agent" | "clinician"; text: string; segmentId?: string };
type ReportPayload = { id: string; data: Record<string, string | null>; approvals: Record<string, boolean>; updatedAt: string };
type VoiceNote = { id: string; kind: string; title: string; text: string; audioPath: string | null; imagePath: string | null; position: number; createdAt: string };
type VoiceResult = { report?: ReportPayload; value?: string | null; note?: VoiceNote };
type StartResponse = { sessionId: string; provider: "heykhoala"; token?: string; roomName?: string; agentName?: string; livekitUrl?: string; error?: string };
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
  const [phase, setPhase] = useState<Phase>("starting");
  const [agentState, setAgentState] = useState<AgentState>("starting");
  const [transcript, setTranscript] = useState<Turn[]>([]);
  const [muted, setMuted] = useState(false);
  const [micBlocked, setMicBlocked] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
  const [error, setError] = useState("");
  const [elapsed, setElapsed] = useState(0);

  const aliveRef = useRef(true);
  const startedAtRef = useRef(Date.now());
  const startedRef = useRef(false);
  const activeRef = useRef(false);
  const endingRef = useRef(false);
  const sessionRef = useRef<string | null>(null);
  const roomRef = useRef<Room | null>(null);
  const audioRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const transcriptQueue = useRef<Promise<void>>(Promise.resolve());

  const active = phase === "active";
  const roomHeading = mode === "intake" ? "Full report" : mode === "section" ? "Section" : "New note";
  const roomTitle = mode === "section" ? sectionLabel ?? "Section" : mode === "note" ? "New note" : caseTitle;

  function appendTranscript(segments: TranscriptionSegment[], participant: Participant | undefined, room: Room) {
    const role = participant?.identity === room.localParticipant.identity ? "clinician" : "agent";
    const entries = segments
      .filter((segment) => segment.final && segment.text.trim())
      .map((segment) => ({
        role,
        text: segment.text.trim(),
        segmentId: segment.id,
      }) as Turn);
    if (!entries.length) return;
    setTranscript((turns) => {
      const next = [...turns];
      for (const entry of entries) {
        const index = next.findIndex((turn) => turn.segmentId && turn.segmentId === entry.segmentId);
        if (index >= 0) next[index] = entry;
        else next.push(entry);
      }
      return next;
    });
    const sessionId = sessionRef.current;
    if (!sessionId) return;
    transcriptQueue.current = transcriptQueue.current
      .then(async () => {
        const res = await fetch(`/api/voice/sessions/${sessionId}/transcript`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            segments: entries.map((entry) => ({ ...entry, at: new Date().toISOString() })),
          }),
        });
        if (!res.ok) throw new Error("Could not save the live transcript");
      })
      .catch((e) => {
        if (aliveRef.current) setError(e instanceof Error ? e.message : "Could not save the live transcript");
      });
  }

  async function connectRoom(sessionId: string, token: string, livekitUrl: string) {
    const { Room: LiveKitRoom, RoomEvent, Track: LiveKitTrack } = await import("livekit-client");
    const room = new LiveKitRoom();
    roomRef.current = room;

    room.on(RoomEvent.TrackSubscribed, (track: Track) => {
      if (track.kind === LiveKitTrack.Kind.Audio) audioRef.current?.appendChild(track.attach());
    });
    room.on(RoomEvent.TrackUnsubscribed, (track: Track) => {
      track.detach().forEach((element) => element.remove());
    });
    room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
      if (!activeRef.current) return;
      const remote = speakers.some((participant) => participant.identity !== room.localParticipant.identity);
      if (remote) setAgentState("speaking");
      else setAgentState(room.localParticipant.isMicrophoneEnabled ? "listening" : "connected");
    });
    room.on(RoomEvent.TranscriptionReceived, (segments, participant) => {
      if (aliveRef.current) appendTranscript(segments, participant, room);
    });
    room.on(RoomEvent.Disconnected, () => {
      if (aliveRef.current && activeRef.current && !endingRef.current) void endSession();
    });

    await room.connect(livekitUrl, token);
    if (!aliveRef.current) {
      room.disconnect();
      return;
    }
    startedRef.current = true;
    activeRef.current = true;
    setPhase("active");
    setAgentState("connected");
    sessionRef.current = sessionId;
    void room.startAudio().catch(() => {});
    void room.localParticipant
      .setMicrophoneEnabled(true)
      .then(() => {
        if (!aliveRef.current) return;
        setMicBlocked(false);
        if (room.localParticipant.isMicrophoneEnabled) setAgentState("listening");
      })
      .catch(() => {
        if (aliveRef.current) setMicBlocked(true);
      });
  }

  async function start() {
    setPhase("starting");
    setAgentState("starting");
    setError("");
    setMicBlocked(false);
    setInterrupted(false);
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
      if (!res.ok || !json?.sessionId) throw new Error(json?.error || "Could not start the voice room");
      const livekitUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL || json.livekitUrl;
      if (!json.token || !livekitUrl) throw new Error("The voice room is missing its LiveKit configuration");
      sessionRef.current = json.sessionId;
      await connectRoom(json.sessionId, json.token, livekitUrl);
    } catch (e) {
      roomRef.current?.disconnect();
      roomRef.current = null;
      if (!aliveRef.current) return;
      setError(e instanceof Error ? e.message : "Could not start the voice room");
      setPhase("failed");
    }
  }

  async function retryMic() {
    const room = roomRef.current;
    if (!room) return;
    try {
      await room.localParticipant.setMicrophoneEnabled(true);
      setMicBlocked(false);
      setError("");
      setAgentState("listening");
    } catch {
      setMicBlocked(true);
      setError("Microphone access is blocked. Allow microphone access for this site, then retry.");
    }
  }

  async function toggleMute() {
    const room = roomRef.current;
    if (!room) return;
    const next = !muted;
    try {
      await room.localParticipant.setMicrophoneEnabled(!next);
      setMuted(next);
      setMicBlocked(false);
      setAgentState(next ? "connected" : "listening");
    } catch {
      setMicBlocked(true);
      setMuted(false);
    }
  }

  function toggleInterrupt() {
    const room = roomRef.current;
    if (!room) return;
    const next = !interrupted;
    room.remoteParticipants.forEach((participant) => {
      participant.audioTrackPublications.forEach((publication) => publication.setEnabled(!next));
    });
    setInterrupted(next);
  }

  async function endSession() {
    const sessionId = sessionRef.current;
    if (!sessionId || endingRef.current || !startedRef.current) return;
    endingRef.current = true;
    activeRef.current = false;
    setPhase("finishing");
    setAgentState("connected");
    roomRef.current?.disconnect();
    roomRef.current = null;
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
    void start();
    return () => {
      aliveRef.current = false;
      activeRef.current = false;
      roomRef.current?.disconnect();
      roomRef.current = null;
      audioRef.current?.replaceChildren();
    };
    // The room owns one call for its whole lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    if (interrupted) return { tone: "connected", label: "Agent audio paused" };
    if (agentState === "speaking") return { tone: "speaking", label: "Agent speaking" };
    if (agentState === "listening") return { tone: "listening", label: "Listening" };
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

        <div ref={audioRef} className="voice-audio" aria-hidden="true" />

        <div className="voice-foot">
          <div className="voice-controls">
            {phase === "failed" ? (
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void start()}>Try again</button>
            ) : (
              <>
                <button type="button" className="btn btn-sm" onClick={() => void toggleMute()} disabled={!active} aria-pressed={muted}>
                  {muted ? "Unmute" : "Mute"}
                </button>
                <button type="button" className="btn btn-sm" onClick={toggleInterrupt} disabled={!active}>
                  {interrupted ? "Resume agent" : "Interrupt"}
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
