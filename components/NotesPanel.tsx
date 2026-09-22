"use client";
import { useMemo, useRef, useState } from "react";
import { BlockCard, type Block } from "@/components/BlockCard";
import { timeAgo } from "@/components/CasesClient";

type KindFilter = "all" | "text" | "audio";

function noteMeta(b: Block): string {
  const parts: string[] = [];
  parts.push(b.kind === "audio" ? "Voice" : "Text");
  if (b.createdAt) parts.push(timeAgo(b.createdAt));
  const len = b.text.trim().length;
  parts.push(len === 0 ? "Empty" : `${len} chars`);
  return parts.join(" · ");
}

export function NotesPanel({
  blocks,
  caseId,
  busyAudio,
  dictating,
  dictateSeconds,
  onDictate,
  onAdd,
  onUploadFile,
  onImportTxt,
  onDelete,
  onMove,
}: {
  blocks: Block[];
  caseId: string | null;
  busyAudio: boolean;
  dictating: boolean;
  dictateSeconds: number;
  onDictate: () => void;
  onAdd: () => void;
  onUploadFile: (f: File) => void;
  onImportTxt: (f: File) => void;
  onDelete: (id: string) => void;
  onMove: (fullIndex: number, dir: -1 | 1) => void;
}) {
  const [kind, setKind] = useState<KindFilter>("all");
  const [newestFirst, setNewestFirst] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const uploadRef = useRef<HTMLInputElement | null>(null);
  const txtRef = useRef<HTMLInputElement | null>(null);

  const textCount = blocks.filter((b) => b.kind !== "audio").length;
  const audioCount = blocks.length - textCount;

  const visible = useMemo(() => {
    const rows = blocks.filter((b) => (kind === "all" ? true : kind === "audio" ? b.kind === "audio" : b.kind !== "audio"));
    const sorted = [...rows].sort((a, b) =>
      newestFirst
        ? +new Date(b.createdAt ?? 0) - +new Date(a.createdAt ?? 0) || b.position - a.position
        : a.position - b.position || +new Date(a.createdAt ?? 0) - +new Date(b.createdAt ?? 0)
    );
    return sorted;
  }, [blocks, kind, newestFirst]);

  return (
    <section className="panel" aria-label="Clinical notes">
      <div className="panel-head">
        <h2>Notes{blocks.length > 0 ? ` (${blocks.length})` : ""}</h2>
        <span style={{ marginLeft: "auto" }} className="muted">
          {kind !== "all" || visible.length !== blocks.length ? `Showing ${visible.length} of ${blocks.length}` : newestFirst ? "Newest first" : "Oldest first"}
        </span>
        <button
          type="button"
          className="link-btn"
          onClick={() => setNewestFirst((v) => !v)}
          aria-label={newestFirst ? "Sort oldest first" : "Sort newest first"}
        >
          {newestFirst ? "Oldest first" : "Newest first"}
        </button>
      </div>

      <div className="notes-actions">
        <button
          type="button"
          className={`btn${dictating ? " btn-recording" : ""}`}
          onClick={onDictate}
          disabled={busyAudio}
          aria-label={dictating ? `Stop dictation, recording ${dictateSeconds} seconds` : "Dictate a note"}
        >
          {dictating ? (
            <>
              <span className="rec-dot" aria-hidden="true" />
              Stop · {dictateSeconds}s
            </>
          ) : (
            "Dictate"
          )}
        </button>
        <button type="button" className="btn" onClick={onAdd}>
          + Note
        </button>
        <button type="button" className="btn" onClick={() => uploadRef.current?.click()} disabled={busyAudio || dictating}>
          Upload
        </button>
      </div>
      <div className="notes-sub-actions">
        <div className="seg" role="group" aria-label="Filter notes by type">
          {(
            [
              ["all", `All (${blocks.length})`],
              ["text", `Text (${textCount})`],
              ["audio", `Voice (${audioCount})`],
            ] as [KindFilter, string][]
          ).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
              {label}
            </button>
          ))}
        </div>
        <button type="button" className="link-btn" onClick={() => txtRef.current?.click()}>
          Import .txt
        </button>
      </div>
      <input
        ref={uploadRef}
        type="file"
        accept=".mp3,.wav,.ogg,.webm"
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          if (e.target.files?.[0]) onUploadFile(e.target.files[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={txtRef}
        type="file"
        accept=".txt"
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          if (e.target.files?.[0]) onImportTxt(e.target.files[0]);
          e.target.value = "";
        }}
      />

      <div className="notes-scroll">
        {busyAudio && <p className="muted" style={{ margin: "2px 0 6px" }}>Transcribing with medical dictation…</p>}
        {blocks.length === 0 ? (
          <div className="notes-empty">
            No notes yet. Dictate, write a note, or upload audio or a .txt file to begin.
          </div>
        ) : visible.length === 0 ? (
          <div className="notes-empty">
            No {kind === "audio" ? "voice" : "text"} notes. Change the filter to see the rest.
          </div>
        ) : (
          visible.map((b) => {
            const open = openId === b.id;
            const fullIndex = blocks.findIndex((x) => x.id === b.id);
            const preview = b.text.trim().replace(/\s+/g, " ");
            return (
              <div key={b.id} className="note-row" data-open={open}>
                <button
                  type="button"
                  className="note-head"
                  aria-expanded={open}
                  onClick={() => setOpenId(open ? null : b.id)}
                  aria-label={`${b.title}, ${noteMeta(b)}${open ? ", collapse" : ", expand"}`}
                >
                  <span className={`kind-chip${b.kind === "audio" ? " kind-audio" : ""}`} aria-hidden="true">
                    {b.kind === "audio" ? "VOICE" : "TEXT"}
                  </span>
                  <span className="note-head-main">
                    <span className="note-title">{b.title}</span>
                    <span className="note-meta">{noteMeta(b)}</span>
                    {!open && preview && <span className="note-preview">{preview}</span>}
                  </span>
                  <span className="note-chev" aria-hidden="true">›</span>
                </button>
                {open && (
                  <div className="note-editor">
                    <BlockCard
                      caseId={caseId ?? ""}
                      block={b}
                      first={fullIndex <= 0}
                      last={fullIndex >= blocks.length - 1}
                      onMove={(d) => onMove(fullIndex, d)}
                      onDelete={() => {
                        setOpenId(null);
                        onDelete(b.id);
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
