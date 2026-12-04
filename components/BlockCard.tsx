"use client";
import { useEffect, useRef, useState } from "react";
import { TimeAgo } from "@/components/CasesClient";

export type Block = {
  id: string;
  kind: string;
  title: string;
  text: string;
  audioPath: string | null;
  imagePath: string | null;
  position: number;
  createdAt?: string;
};

export function BlockCard({
  caseId,
  block,
  onMove,
  onDelete,
  onPreview,
  onSave,
  first,
  last,
}: {
  caseId: string;
  block: Block;
  onMove: (dir: -1 | 1) => void;
  onDelete: () => void;
  onPreview: () => void;
  onSave: (patch: { title: string; text: string }) => void;
  first: boolean;
  last: boolean;
}) {
  const [title, setTitle] = useState(block.title);
  const [text, setText] = useState(block.text);
  const [base, setBase] = useState({ title: block.title, text: block.text });
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const saveInFlight = useRef(false);
  const dirty = title !== base.title || text !== base.text;

  // Resync when a different block lands in this slot or the saved values
  // change underneath us. New prop values only ever come from this editor's
  // own save (echoed back via the parent), so in-progress edits are safe.
  useEffect(() => {
    setTitle(block.title);
    setText(block.text);
    setBase({ title: block.title, text: block.text });
    setFailed(false);
  }, [block.id, block.title, block.text]);

  async function save() {
    if (!dirty || saveInFlight.current) return;
    saveInFlight.current = true;
    setSaving(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/blocks/${block.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, text }),
      });
      if (!res.ok) throw new Error();
      setBase({ title, text });
      // Push the saved values up so the collapsed row (preview, char count,
      // title) reflects them without needing a refresh.
      onSave({ title, text });
    } catch {
      setFailed(true);
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }

  useEffect(() => {
    if (!dirty || saveInFlight.current) return;
    const t = window.setTimeout(() => void save(), 800);
    return () => window.clearTimeout(t);
  }, [title, text, dirty]);

  return (
    <div>
      <div className="spread" style={{ marginBottom: 8 }}>
        <span className="muted">
          {block.kind === "audio" ? "Voice note" : block.kind === "image" ? "Image note" : "Text note"}
          {block.createdAt ? (
            <>
              {" · "}
              <TimeAgo iso={block.createdAt} />
            </>
          ) : (
            ""
          )}
          {failed ? " · Save failed" : dirty || saving ? " · Saving…" : ""}
        </span>
        <div className="note-editor-tools">
          <button type="button" className="btn btn-sm" onClick={() => onMove(-1)} disabled={first} aria-label="Move note earlier">↑</button>
          <button type="button" className="btn btn-sm" onClick={() => onMove(1)} disabled={last} aria-label="Move note later">↓</button>
          <button type="button" className="btn btn-sm btn-danger" onClick={onDelete}>Delete</button>
        </div>
      </div>
      <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Note title" />
      <textarea
        className="textarea"
        rows={block.kind === "text" ? 6 : 4}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={block.kind === "audio" ? "Transcript…" : block.kind === "image" ? "OCR text…" : "Type or paste notes…"}
        aria-label="Note text"
      />
      {block.kind === "audio" && block.audioPath && (
        <audio controls preload="metadata" src={`/api/cases/${caseId}/audio/${block.audioPath}`} />
      )}
      {block.kind === "image" && block.imagePath && (
        <button type="button" className="thumb-btn thumb-btn-lg" onClick={onPreview} aria-label={`Preview ${block.title}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/cases/${caseId}/images/${block.imagePath}`} alt="" loading="lazy" decoding="async" />
        </button>
      )}
    </div>
  );
}
