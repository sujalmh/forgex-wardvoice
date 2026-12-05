"use client";
import { useState } from "react";
import { CloseIcon, MicIcon } from "@/components/icons";
import { useBodyScrollLock } from "@/components/useBodyScrollLock";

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
  voiceAvailable,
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
  voiceAvailable: boolean;
  discussDisabled?: boolean;
  onApproveNext: () => void;
  onClose: () => void;
}) {
  useBodyScrollLock();
  const [feedback, setFeedback] = useState("");
  const hasFeedback = feedback.trim().length > 0;

  return (
    <div className="sheet-backdrop drawer-backdrop" onClick={onClose}>
      <div
        className="sheet drawer"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="section-sheet-title"
      >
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
            rows={4}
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
              placeholder="Type what's wrong — e.g. BP was 150/90, add diabetes to history."
            />
            <div className="row fb-actions">
              <button
                type="button"
                className={`btn fb-improve${hasFeedback ? " btn-primary" : ""}`}
                onClick={() => onImprove(feedback)}
                disabled={busy || !hasFeedback}
              >
                {busy ? <><span className="spin" aria-hidden="true" /> Improving…</> : "Improve"}
              </button>
            </div>
            <div className="voice-entry">
              <div className="voice-entry-main">
                <span className="voice-entry-title">Voice room</span>
                <span className="muted">Discuss this section with the agent. Only this section updates.</span>
              </div>
              {voiceAvailable ? (
                <button type="button" className="btn" onClick={onDiscuss} disabled={busy || discussDisabled}>
                  <MicIcon /> Discuss this section
                </button>
              ) : (
                <span className="muted voice-unavailable-inline">Voice unavailable - Hey Koala is not configured</span>
              )}
            </div>
          </div>
        </div>
        <div className="sheet-actions">
          {approved && (
            <div className="sheet-actions-quiet">
              <button type="button" className="link-btn" onClick={onToggle}>
                Undo review
              </button>
            </div>
          )}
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
