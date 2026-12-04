"use client";
import { useState } from "react";
import { CloseIcon } from "@/components/icons";
import { useRecorder } from "@/components/useRecorder";
import { RecorderWaves } from "@/components/RecorderWaves";
import { Elapsed } from "@/components/RunStatus";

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
  onDiscuss,
  discussDisabled,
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
  onDiscuss: () => void;
  discussDisabled?: boolean;
  onApproveNext: () => void;
  onClose: () => void;
}) {
  const [feedback, setFeedback] = useState("");
  const hasFeedback = feedback.trim().length > 0;
  const [transcribing, setTranscribing] = useState(false);
  const [transcribeStarted, setTranscribeStarted] = useState(0);
  const [speechError, setSpeechError] = useState("");
  const mic = useRecorder(async (file) => {
    setSpeechError("");
    setTranscribing(true);
    setTranscribeStarted(Date.now());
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
    <div className="sheet-backdrop drawer-backdrop" onClick={onClose}>
      <div className="sheet drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-labelledby="section-sheet-title">
        <div className="sheet-head">
          <div>
            <div className="muted">Section {number}</div>
            <div className="sheet-title" id="section-sheet-title">{title}</div>
          </div>
          <button type="button" className="btn" onClick={onClose} aria-label="Close"><CloseIcon /></button>
        </div>
        <div className="sheet-body">
          <label className="eyebrow" htmlFor="section-value">Current value</label>
          <textarea
            id="section-value"
            className="textarea sheet-text"
            rows={8}
            value={value}
            onChange={(e) => onChange(e.target.value || null)}
            placeholder="Not completed — add details or describe the fix below."
            autoFocus
          />
          <div className="fb-block">
            <label className="eyebrow" htmlFor="section-feedback">Feedback for AI</label>
            <textarea
              id="section-feedback"
              className="textarea"
              rows={3}
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="Type what's wrong, or dictate it — e.g. BP was 150/90, add diabetes to history."
            />
            <div className="row fb-actions">
              {!mic.recording && !mic.stopped ? (
                <button type="button" className="btn" onClick={mic.start} disabled={transcribing}>
                  Dictate feedback
                </button>
              ) : mic.stopped ? (
                <>
                  <span className="rec-state">Recorded · {mic.seconds}s</span>
                  <button type="button" className="btn" onClick={mic.retry} disabled={transcribing}>Retry</button>
                  <button type="button" className="btn" onClick={mic.submit} disabled={transcribing}>Submit</button>
                </>
              ) : mic.paused ? (
                <>
                  <span className="rec-state">Paused · {mic.seconds}s</span>
                  <button type="button" className="btn" onClick={mic.resume}>Resume</button>
                  <button type="button" className="btn" onClick={mic.submit} disabled={transcribing}>Submit</button>
                </>
              ) : (
                <>
                  <span className="rec-indicator">
                    <span className="rec-dot" aria-hidden="true" />
                    <span className="rec-timer">{mic.seconds}s</span>
                    <RecorderWaves levels={mic.levels} active />
                  </span>
                  <button type="button" className="btn" onClick={mic.pause}>Pause</button>
                  <button type="button" className="btn" onClick={mic.stop}>Stop</button>
                </>
              )}
              <button
                type="button"
                className={`btn fb-improve${hasFeedback ? " btn-primary" : ""}`}
                onClick={() => onImprove(feedback)}
                disabled={busy || !hasFeedback}
              >
                {busy ? <><span className="spin" aria-hidden="true" /> Improving…</> : "Improve"}
              </button>
            </div>
            {transcribing && (
              <p className="run-line" role="status">
                <span className="spin" aria-hidden="true" />
                <span>Transcribing feedback</span>
                <Elapsed since={transcribeStarted} />
              </p>
            )}
            {(speechError || mic.error) && <p className="banner banner-error">{speechError || mic.error}</p>}
          </div>
        </div>
        <div className="sheet-actions">
          <div className="sheet-actions-quiet">
            <button type="button" className="link-btn" onClick={onDiscuss} disabled={busy || discussDisabled}>
              Discuss this section
            </button>
            {approved && (
              <button type="button" className="link-btn" onClick={onToggle}>
                Undo review
              </button>
            )}
          </div>
          <button type="button" className={`btn${hasFeedback ? "" : " btn-primary"}`} onClick={onApproveNext}>
            {approved
              ? hasNext ? "Next section" : "Done"
              : hasNext ? "Mark reviewed & next" : "Mark reviewed & done"}
          </button>
        </div>
      </div>
    </div>
  );
}
