"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { BlockCard, type Block } from "@/components/BlockCard";
import { RecorderWaves } from "@/components/RecorderWaves";
import { timeAgo } from "@/components/CasesClient";

type KindFilter = "all" | "text" | "audio" | "image";

export type Recorder = {
  recording: boolean;
  paused: boolean;
  stopped: boolean;
  seconds: number;
  levels: number[];
  start: () => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  submit: () => void;
  retry: () => void;
};

export type ProcessingJob = { fileName: string };

function noteMeta(b: Block): string {
  const parts: string[] = [];
  parts.push(b.kind === "audio" ? "Voice" : b.kind === "image" ? "Image" : "Text");
  if (b.createdAt) parts.push(timeAgo(b.createdAt));
  const len = b.text.trim().length;
  parts.push(len === 0 ? "Empty" : `${len} chars`);
  return parts.join(" · ");
}

export function NotesPanel({
  blocks,
  caseId,
  audioJob,
  imageJob,
  imageEnabled,
  recorder,
  onAdd,
  onUploadFiles,
  onImportTxt,
  onDelete,
  onMove,
}: {
  blocks: Block[];
  caseId: string | null;
  audioJob: ProcessingJob | null;
  imageJob: ProcessingJob | null;
  imageEnabled: boolean;
  recorder: Recorder;
  onAdd: () => void;
  onUploadFiles: (files: File[]) => void;
  onImportTxt: (f: File) => void;
  onDelete: (id: string) => void;
  onMove: (fullIndex: number, dir: -1 | 1) => void;
}) {
  const [kind, setKind] = useState<KindFilter>("all");
  const [newestFirst, setNewestFirst] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const uploadRef = useRef<HTMLInputElement | null>(null);
  const txtRef = useRef<HTMLInputElement | null>(null);

  const countOf = (k: string) => blocks.filter((b) => b.kind === k).length;
  const textCount = countOf("text");
  const audioCount = countOf("audio");
  const imageCount = countOf("image");

  const visible = useMemo(() => {
    const rows = blocks.filter((b) => (kind === "all" ? true : b.kind === kind));
    const sorted = [...rows].sort((a, b) =>
      newestFirst
        ? +new Date(b.createdAt ?? 0) - +new Date(a.createdAt ?? 0) || b.position - a.position
        : a.position - b.position || +new Date(a.createdAt ?? 0) - +new Date(b.createdAt ?? 0)
    );
    return sorted;
  }, [blocks, kind, newestFirst]);

  const busy = !!audioJob || !!imageJob;
  const gallery = useMemo(() => blocks.filter((b) => b.kind === "image" && b.imagePath), [blocks]);
  const lbIndex = lightbox === null || gallery.length === 0 ? null : lightbox % gallery.length;

  useEffect(() => {
    if (lbIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightbox(null);
      else if (e.key === "ArrowRight") setLightbox((lbIndex + 1) % gallery.length);
      else if (e.key === "ArrowLeft") setLightbox((lbIndex - 1 + gallery.length) % gallery.length);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lbIndex, gallery.length]);

  function openLightbox(id: string) {
    const i = gallery.findIndex((g) => g.id === id);
    if (i >= 0) setLightbox(i);
  }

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

      {recorder.recording || recorder.stopped ? (
        <div className="rec-bar">
          {recorder.stopped ? (
            <>
              <span className="rec-state">Recorded · {recorder.seconds}s</span>
              <button type="button" className="btn btn-sm" onClick={recorder.retry} disabled={!!audioJob}>Retry</button>
              <button type="button" className="btn btn-sm btn-primary" onClick={recorder.submit} disabled={!!audioJob}>Submit</button>
            </>
          ) : recorder.paused ? (
            <>
              <span className="rec-state">Paused · {recorder.seconds}s</span>
              <button type="button" className="btn btn-sm" onClick={recorder.resume}>Resume</button>
              <button type="button" className="btn btn-sm btn-primary" onClick={recorder.submit} disabled={!!audioJob}>Submit</button>
            </>
          ) : (
            <>
              <span className="rec-indicator">
                <span className="rec-dot" aria-hidden="true" />
                <span className="rec-timer">{recorder.seconds}s</span>
                <RecorderWaves levels={recorder.levels} active />
              </span>
              <button type="button" className="btn btn-sm" onClick={recorder.pause}>Pause</button>
              <button type="button" className="btn btn-sm" onClick={recorder.stop}>Stop</button>
            </>
          )}
        </div>
      ) : (
        <div className="notes-actions">
          <button type="button" className="btn" onClick={recorder.start} disabled={!!audioJob}>
            Dictate
          </button>
          <button type="button" className="btn" onClick={onAdd}>
            + Note
          </button>
          <button type="button" className="btn" onClick={() => uploadRef.current?.click()} disabled={busy}>
            Upload
          </button>
        </div>
      )}
      <div className="notes-sub-actions">
        <div className="seg" role="group" aria-label="Filter notes by type">
          {(
            [
              ["all", `All (${blocks.length})`],
              ["text", `Text (${textCount})`],
              ["audio", `Voice (${audioCount})`],
              ...(imageEnabled ? [["image", `Image (${imageCount})`]] : []),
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
        accept={imageEnabled ? ".mp3,.wav,.ogg,.webm,.jpg,.jpeg,.png,.webp" : ".mp3,.wav,.ogg,.webm"}
        multiple
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          if (e.target.files?.length) onUploadFiles(Array.from(e.target.files));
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
        {audioJob && <p className="muted" style={{ margin: "2px 0 6px" }} role="status">Transcribing {audioJob.fileName} with medical dictation…</p>}
        {imageJob && <p className="muted" style={{ margin: "2px 0 6px" }} role="status">Reading {imageJob.fileName}… extracting text + document context…</p>}
        {blocks.length === 0 ? (
          <div className="notes-empty">
            No notes yet. Dictate, write a note, or upload files to begin.
          </div>
        ) : visible.length === 0 ? (
          <div className="notes-empty">
            No notes of this type. Change the filter to see the rest.
          </div>
        ) : (
          visible.map((b) => {
            const open = openId === b.id;
            const fullIndex = blocks.findIndex((x) => x.id === b.id);
            const preview = b.text.trim().replace(/\s+/g, " ");
            return (
              <div key={b.id} className="note-row" data-open={open}>
                <div className="note-head-wrap">
                  {b.kind === "image" && b.imagePath && caseId && (
                    <button type="button" className="thumb-btn" onClick={() => openLightbox(b.id)} aria-label={`Preview ${b.title}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/api/cases/${caseId}/images/${b.imagePath}`} alt="" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="note-head"
                    aria-expanded={open}
                    onClick={() => setOpenId(open ? null : b.id)}
                    aria-label={`${b.title}, ${noteMeta(b)}${open ? ", collapse" : ", expand"}`}
                  >
                    <span className={`kind-chip kind-${b.kind}`} aria-hidden="true">
                      {b.kind === "audio" ? "VOICE" : b.kind === "image" ? "IMAGE" : "TEXT"}
                    </span>
                    <span className="note-head-main">
                      <span className="note-title">{b.title}</span>
                      <span className="note-meta">{noteMeta(b)}</span>
                      {!open && preview && <span className="note-preview">{preview}</span>}
                    </span>
                    <span className="note-chev" aria-hidden="true">›</span>
                  </button>
                </div>
                {open && (
                  <div className="note-editor">
                    <BlockCard
                      caseId={caseId ?? ""}
                      block={b}
                      first={fullIndex <= 0}
                      last={fullIndex >= blocks.length - 1}
                      onMove={(d) => onMove(fullIndex, d)}
                      onPreview={() => openLightbox(b.id)}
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
      {lbIndex !== null && (
        <div className="lb-backdrop" onClick={() => setLightbox(null)} role="dialog" aria-label={`Image preview ${gallery[lbIndex].title}`}>
          <span className="lb-count" aria-hidden="true">{lbIndex + 1} of {gallery.length}</span>
          <button type="button" className="lb-x" onClick={() => setLightbox(null)} aria-label="Close preview">✕</button>
          {gallery.length > 1 && (
            <button
              type="button"
              className="lb-nav"
              onClick={(e) => {
                e.stopPropagation();
                setLightbox((lbIndex - 1 + gallery.length) % gallery.length);
              }}
              aria-label="Previous image"
            >
              ‹
            </button>
          )}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="lb-img"
            src={`/api/cases/${caseId}/images/${gallery[lbIndex].imagePath}`}
            alt={gallery[lbIndex].title}
            onClick={(e) => e.stopPropagation()}
          />
          {gallery.length > 1 && (
            <button
              type="button"
              className="lb-nav"
              onClick={(e) => {
                e.stopPropagation();
                setLightbox((lbIndex + 1) % gallery.length);
              }}
              aria-label="Next image"
            >
              ›
            </button>
          )}
        </div>
      )}
    </section>
  );
}
