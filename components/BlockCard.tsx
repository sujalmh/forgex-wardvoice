"use client";
import { useState } from "react";
import { timeAgo } from "@/components/CasesClient";

export type Block = {
  id: string;
  kind: string;
  title: string;
  text: string;
  audioPath: string | null;
  position: number;
  createdAt?: string;
};

export function BlockCard({
  caseId,
  block,
  onMove,
  onDelete,
  first,
  last,
}: {
  caseId: string;
  block: Block;
  onMove: (dir: -1 | 1) => void;
  onDelete: () => void;
  first: boolean;
  last: boolean;
}) {
  const [title, setTitle] = useState(block.title);
  const [text, setText] = useState(block.text);
  const [base, setBase] = useState({ title: block.title, text: block.text });
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const dirty = title !== base.title || text !== base.text;

  async function save() {
    if (!dirty || saving) return;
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
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="spread" style={{ marginBottom: 8 }}>
        <span className="muted">
          {block.kind === "audio" ? "Voice note" : "Text note"}
          {block.createdAt ? ` · ${timeAgo(block.createdAt)}` : ""}
          {dirty ? " · Unsaved changes" : ""}
          {failed ? " · Save failed" : ""}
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
        rows={6}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={block.kind === "audio" ? "Transcript…" : "Type or paste notes…"}
        aria-label="Note text"
      />
      {block.kind === "audio" && block.audioPath && (
        <audio controls preload="none" src={`/api/cases/${caseId}/audio/${block.audioPath}`} />
      )}
      <div className="note-editor-tools">
        <button type="button" className="btn btn-sm btn-primary" onClick={save} disabled={!dirty || saving}>
          {saving ? "Saving…" : "Save note"}
        </button>
      </div>
    </div>
  );
}
