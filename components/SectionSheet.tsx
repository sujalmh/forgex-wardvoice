"use client";
import { useState } from "react";
import { useRecorder } from "@/components/useRecorder";
import { RecorderWaves } from "@/components/RecorderWaves";

export function SectionSheet({
  number,
  title,
  value,
  approved,
  busy,
  hasNext,
  onChange,
  onToggle,
  onImprove,
  onApproveNext,
  onClose,
}: {
  number: number;
  title: string;
  value: string;
  approved: boolean;
  busy: boolean;
  hasNext: boolean;
  onChange: (v: string | null) => void;
  onToggle: () => void;
  onImprove: (feedback: string) => void;
  onApproveNext: () => void;
  onClose: () => void;
}) {
  const [feedback, setFeedback] = useState("");
  const [transcribing, setTranscribing] = useState(false);
  const [speechError, setSpeechError] = useState("");
  const mic = useRecorder(async (file) => {
    setSpeechError("");
    setTranscribing(true);
    try {
      const fd = new FormData();
      fd.append("audio", file);
      const res = await fetch("/api/transcribe", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Transcription failed");
      setFeedback((f) => (f ? f + " " : "") + json.text);
    } catch (e) {
      setSpeechError(e instanceof Error ? e.message : "Transcription failed");
    } finally {
      setTranscribing(false);
    }
  });

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="sheet-head">
          <div>
            <div className="muted">Section {number}</div>
            <div className="sheet-title">{title}</div>
          </div>
          <button type="button" className="btn" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <textarea
          className="textarea sheet-text"
          rows={8}
          value={value}
          onChange={(e) => onChange(e.target.value || null)}
          placeholder="Not completed — add details or describe the fix below."
        />
        <div className="fb-block">
          <div className="label-title">Feedback for AI</div>
          <textarea
            className="textarea"
            rows={3}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Type what's wrong, or dictate it — e.g. BP was 150/90, add diabetes to history."
          />
          <div className="row" style={{ marginTop: 8 }}>
            {!mic.recording && !mic.stopped ? (
              <button type="button" className="btn" onClick={mic.start} disabled={transcribing}>
                🎙 Dictate feedback
              </button>
            ) : mic.stopped ? (
              <>
                <span className="muted">● Recorded ({mic.seconds}s)</span>
                <button type="button" className="btn" onClick={mic.retry} disabled={transcribing}>↺ Retry</button>
                <button type="button" className="btn btn-primary" onClick={mic.submit} disabled={transcribing}>✓ Submit</button>
              </>
            ) : mic.paused ? (
              <>
                <span className="muted">⏸ Paused ({mic.seconds}s)</span>
                <button type="button" className="btn" onClick={mic.resume}>⏵ Resume</button>
                <button type="button" className="btn btn-primary" onClick={mic.submit} disabled={transcribing}>✓ Submit</button>
              </>
            ) : (
              <>
                <span className="rec-indicator">
                  <span className="rec-dot" />
                  <span className="rec-timer">{mic.seconds}s</span>
                  <RecorderWaves levels={mic.levels} active={mic.recording && !mic.paused} />
                </span>
                <button type="button" className="btn" onClick={mic.pause}>⏸ Pause</button>
                <button type="button" className="btn btn-primary" onClick={mic.stop}>⏹ Stop</button>
              </>
            )}
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onImprove(feedback)}
              disabled={busy || !feedback.trim()}
            >
              {busy ? "Improving…" : "Improve"}
            </button>
          </div>
          {transcribing && <p className="muted" style={{ margin: "6px 0 0" }}>Transcribing feedback…</p>}
          {(speechError || mic.error) && <p className="banner banner-error">{speechError || mic.error}</p>}
        </div>
        <div className="sheet-actions">
          <button type="button" className={approved ? "btn" : "btn btn-primary"} onClick={onToggle}>
            {approved ? "Unapprove" : "Approve"}
          </button>
          <button type="button" className="btn btn-primary" onClick={onApproveNext}>
            {hasNext ? "Approve & Next" : "Approve & Done"}
          </button>
        </div>
      </div>
    </div>
  );
}
