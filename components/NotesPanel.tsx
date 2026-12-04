"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BlockCard, type Block } from "@/components/BlockCard";
import { RecorderWaves } from "@/components/RecorderWaves";
import { TimeAgo } from "@/components/CasesClient";
import { BackIcon, ChevronRightIcon, CloseIcon } from "@/components/icons";
import { Elapsed } from "@/components/RunStatus";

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

export type ProcessingJob = { fileName: string; startedAt: number; label?: string };

type StagedFile = { id: number; file: File; preview: string | null };

function formatSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function kindLabel(kind: string): string {
  return kind === "audio" ? "Voice" : kind === "image" ? "Image" : "Text";
}

function noteLabel(b: Block): string {
  const len = b.text.trim().length;
  return `${kindLabel(b.kind)} · ${len === 0 ? "Empty" : `${len} chars`}`;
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
  onDelete,
  onMove,
  onSaveBlock,
  onVoiceRoom,
}: {
  blocks: Block[];
  caseId: string | null;
  audioJob: ProcessingJob | null;
  imageJob: ProcessingJob | null;
  imageEnabled: boolean;
  recorder: Recorder;
  onAdd: () => void;
  onUploadFiles: (files: File[]) => void;
  onDelete: (id: string) => void;
  onMove: (fullIndex: number, dir: -1 | 1) => void;
  onSaveBlock: (id: string, patch: { title: string; text: string }) => void;
  onVoiceRoom?: () => void;
}) {
  const [kind, setKind] = useState<KindFilter>("all");
  const [newestFirst, setNewestFirst] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [pending, setPending] = useState<StagedFile[]>([]);
  const idRef = useRef(0);
  const uploadRef = useRef<HTMLInputElement | null>(null);
  const pendingRef = useRef<StagedFile[]>([]);
  pendingRef.current = pending;

  useEffect(() => () => {
    pendingRef.current.forEach((p) => {
      if (p.preview) URL.revokeObjectURL(p.preview);
    });
  }, []);

  // Drop selection state that points at blocks which no longer exist
  // (e.g. after delete while a note or preview is open).
  useEffect(() => {
    if (openId !== null && !blocks.some((b) => b.id === openId)) setOpenId(null);
  }, [blocks, openId]);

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
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [lbIndex, gallery.length]);

  function openLightbox(id: string) {
    const i = gallery.findIndex((g) => g.id === id);
    if (i >= 0) setLightbox(i);
  }

  // Uploads are staged for review; nothing leaves the browser until Submit.
  function stageFiles(list: FileList | null) {
    if (!list?.length) return;
    const next: StagedFile[] = [];
    for (const f of Array.from(list)) {
      if (!f.size) continue;
      next.push({ id: ++idRef.current, file: f, preview: f.type.startsWith("image/") ? URL.createObjectURL(f) : null });
    }
    if (next.length) setPending((p) => [...p, ...next]);
  }

  function dropStaged(id: number) {
    setPending((p) => {
      const item = p.find((x) => x.id === id);
      if (item?.preview) URL.revokeObjectURL(item.preview);
      return p.filter((x) => x.id !== id);
    });
  }

  function submitStaged(id: number) {
    const item = pending.find((p) => p.id === id);
    if (!item || busy) return;
    dropStaged(id);
    onUploadFiles([item.file]);
  }

  return (
    <section className="panel" aria-label="Clinical notes">
      <div className="panel-head">
        <h2>Notes{blocks.length > 0 ? ` (${blocks.length})` : ""}</h2>
        {onVoiceRoom && (
          <button type="button" className="link-btn" onClick={onVoiceRoom}>
            Voice room
          </button>
        )}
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
      </div>
      <input
        ref={uploadRef}
        type="file"
        accept={imageEnabled ? ".mp3,.wav,.ogg,.m4a,.mp4,.flac,.jpg,.jpeg,.png,.webp,.pdf,.txt" : ".mp3,.wav,.ogg,.m4a,.mp4,.flac,.txt"}
        multiple
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          stageFiles(e.target.files);
          e.target.value = "";
        }}
      />
      {pending.length > 0 && (
        <div className="pending-list" aria-label="Attachments to review">
          {pending.map((p) => (
            <div key={p.id} className="pending-row">
              {p.preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="pending-thumb" src={p.preview} alt="" />
              ) : (
                <span className={`kind-chip${p.file.type.startsWith("audio/") ? " kind-audio" : ""}`} aria-hidden="true">
                  {p.file.type.startsWith("audio/") ? "Voice" : p.file.name.toLowerCase().endsWith(".pdf") ? "PDF" : "File"}
                </span>
              )}
              <span className="pending-main">
                <span className="note-title">{p.file.name || "unnamed"}</span>
                <span className="note-meta">{formatSize(p.file.size)}</span>
              </span>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => submitStaged(p.id)} disabled={busy}>
                Submit
              </button>
              <button type="button" className="btn btn-sm" onClick={() => dropStaged(p.id)} aria-label={`Remove ${p.file.name || "unnamed"}`}>
                Remove
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="notes-scroll">
          {audioJob && (
            <p className="run-line" role="status">
              <span className="spin" aria-hidden="true" />
              <span>Transcribing {audioJob.fileName}</span>
              <Elapsed since={audioJob.startedAt} />
            </p>
          )}
        {imageJob && (
          <p className="run-line" role="status">
            <span className="spin" aria-hidden="true" />
            <span>{imageJob.label ?? `Reading ${imageJob.fileName}`}</span>
            <Elapsed since={imageJob.startedAt} />
          </p>
        )}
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
                      <img src={`/api/cases/${caseId}/images/${b.imagePath}`} alt="" loading="lazy" decoding="async" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="note-head"
                    aria-expanded={open}
                    onClick={() => setOpenId(open ? null : b.id)}
                    aria-label={`${b.title}, ${noteLabel(b)}${open ? ", collapse" : ", expand"}`}
                  >
                    <span className="note-head-main">
                      <span className="note-title">{b.title}</span>
                      <span className="note-meta">
                        {kindLabel(b.kind)}
                        {b.createdAt ? (
                          <>
                            {" · "}
                            <TimeAgo iso={b.createdAt} />
                          </>
                        ) : null}
                        {" · "}
                        {b.text.trim().length === 0 ? "Empty" : `${b.text.trim().length} chars`}
                      </span>
                      {!open && preview && <span className="note-preview">{preview}</span>}
                    </span>
                    <ChevronRightIcon className="note-chev" />
                  </button>
                </div>
                {open && (
                  <div className="note-editor">
                    <BlockCard
                      key={b.id}
                      caseId={caseId ?? ""}
                      block={b}
                      first={fullIndex <= 0}
                      last={fullIndex >= blocks.length - 1}
                      onMove={(d) => onMove(fullIndex, d)}
                      onPreview={() => openLightbox(b.id)}
                      onSave={(patch) => onSaveBlock(b.id, patch)}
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
      {lbIndex !== null &&
        createPortal(
          <div className="lb-backdrop" onClick={() => setLightbox(null)} role="dialog" aria-label={`Image preview ${gallery[lbIndex].title}`}>
            <span className="lb-count" aria-hidden="true">{lbIndex + 1} of {gallery.length}</span>
            <button type="button" className="lb-x" onClick={() => setLightbox(null)} aria-label="Close preview"><CloseIcon /></button>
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
                <BackIcon />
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
                <ChevronRightIcon />
              </button>
            )}
          </div>,
          document.body
        )}
    </section>
  );
}
