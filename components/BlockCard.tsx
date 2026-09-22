"use client";
import { useEffect, useRef, useState } from "react";

export type Block = { id: string; kind: string; title: string; text: string; audioPath: string | null; imagePath: string | null; position: number };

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
  const [state, setState] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (title === block.title && text === block.text) return;
    if (timer.current) clearTimeout(timer.current);
    setState("Saving…");
    timer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/blocks/${block.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title, text }),
        });
        setState(res.ok ? "" : "Save failed");
      } catch {
        setState("Save failed");
      }
    }, 800);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, text]);

  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <div className="spread" style={{ marginBottom: 8 }}>
        <div className="row">
          <span className="pill pill-draft">{block.kind === "audio" ? "🎙 audio" : block.kind === "image" ? "🖼 image" : "📝 text"}</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} style={{ width: 260 }} aria-label="Block title" />
        </div>
        <div className="row">
          <span className="muted">{state}</span>
          <button type="button" className="btn" onClick={() => onMove(-1)} disabled={first} aria-label="Move up">↑</button>
          <button type="button" className="btn" onClick={() => onMove(1)} disabled={last} aria-label="Move down">↓</button>
          <button type="button" className="btn btn-danger" onClick={onDelete}>Delete</button>
        </div>
      </div>
      <textarea className="textarea" rows={block.kind === "text" ? 6 : 4} value={text} onChange={(e) => setText(e.target.value)} placeholder={block.kind === "audio" ? "Transcript…" : block.kind === "image" ? "OCR text…" : "Type or paste notes…"} />
      {block.kind === "audio" && block.audioPath && (
        <audio controls preload="metadata" src={`/api/cases/${caseId}/audio/${block.audioPath}`} style={{ width: "100%", marginTop: 8 }} />
      )}
      {block.kind === "image" && block.imagePath && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/cases/${caseId}/images/${block.imagePath}`} alt={block.title} style={{ width: "100%", marginTop: 8, borderRadius: 8 }} />
      )}
    </div>
  );
}
