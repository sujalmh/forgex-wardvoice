"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BlockCard, type Block } from "@/components/BlockCard";
import { SectionRow, type RowStatus } from "@/components/SectionRow";
import { SectionSheet } from "@/components/SectionSheet";
import { OverflowMenu } from "@/components/OverflowMenu";
import { useRecorder } from "@/components/useRecorder";
import { RecorderWaves } from "@/components/RecorderWaves";
import { ReportPrint } from "@/lib/pdf/pdf-engine";
import type { TemplateDefinition } from "@/lib/templates/registry";

type ReportRow = { id: string; data: Record<string, string | null>; approvals: Record<string, boolean>; createdAt: string };

const STATUS_TEXT: Record<string, { text: string; cls: string }> = {
  draft: { text: "Draft", cls: "m-status-idle" },
  ready: { text: "Ready to finalize", cls: "m-status-ok" },
  finalized: { text: "Finalized", cls: "m-status-ok" },
};

function shortLabel(label: string): string {
  return label.replace(/^\d+\.\s*/, "");
}

function previewOf(value: string | null | undefined): string {
  const t = (value ?? "").trim().replace(/\s+/g, " ");
  return t ? (t.length > 70 ? t.slice(0, 70) + "…" : t) : "Not completed";
}

function rowStatus(approved: boolean, value: string | null | undefined): RowStatus {
  if (approved) return "approved";
  return (value ?? "").trim() ? "needs" : "todo";
}

export function CaseClient({
  id,
  hospitalName,
  imageEnabled,
  initialTitle,
  initialBlocks,
  initialStatus,
  initialReport,
  template,
}: {
  id: string | null;
  hospitalName: string;
  imageEnabled: boolean;
  initialTitle: string;
  initialBlocks: Block[];
  initialStatus: string;
  initialReport: ReportRow | null;
  template: TemplateDefinition;
}) {
  const router = useRouter();
  const [caseId, setCaseId] = useState(id);
  const creating = useRef<Promise<string> | null>(null);
  const [title, setTitle] = useState(initialTitle);
  const [blocks, setBlocks] = useState(initialBlocks);
  const [report, setReport] = useState<ReportRow | null>(initialReport);
  const [draft, setDraft] = useState(initialReport?.data ?? {});
  const [approvals, setApprovals] = useState<Record<string, boolean>>(initialReport?.approvals ?? {});
  const [improveKey, setImproveKey] = useState<string | null>(null);
  const [status, setStatus] = useState(initialStatus);
  const [loading, setLoading] = useState(false);
  const [busyAudio, setBusyAudio] = useState(false);
  const [busyImage, setBusyImage] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mic = useRecorder(postAudio);
  const uploadRef = useRef<HTMLInputElement | null>(null);
  const imageRef = useRef<HTMLInputElement | null>(null);
  const txtRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!caseId) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      fetch(`/api/cases/${caseId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      }).catch(() => {});
    }, 800);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [title, caseId]);

  // No DB row exists until the first real input; creation is lazy and deduped.
  async function ensureCase(): Promise<string> {
    if (caseId) return caseId;
    if (!creating.current) {
      creating.current = (async () => {
        const res = await fetch("/api/cases", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Could not create case");
        setCaseId(json.id);
        router.replace(`/cases/${json.id}`);
        return json.id as string;
      })().finally(() => {
        creating.current = null;
      });
    }
    return creating.current;
  }

  async function addText() {
    setError("");
    try {
      const cid = await ensureCase();
      const res = await fetch(`/api/cases/${cid}/blocks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: `Note ${blocks.length + 1}` }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not add note");
      setBlocks((b) => [...b, json]);
      setNotesOpen(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add note");
    }
  }

  async function postAudio(file: File) {
    setError("");
    setBusyAudio(true);
    try {
      const cid = await ensureCase();
      const fd = new FormData();
      fd.append("audio", file);
      const res = await fetch(`/api/cases/${cid}/blocks/audio`, { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Transcription failed");
      setBlocks((b) => [...b, json]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Transcription failed");
    } finally {
      setBusyAudio(false);
    }
  }

  async function postImage(file: File) {
    setError("");
    setBusyImage(true);
    try {
      const cid = await ensureCase();
      const fd = new FormData();
      fd.append("image", file);
      const res = await fetch(`/api/cases/${cid}/blocks/image`, { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Image OCR failed");
      setBlocks((b) => [...b, json]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Image OCR failed");
    } finally {
      setBusyImage(false);
    }
  }

  async function importTxt(file: File) {
    setError("");
    try {
      const cid = await ensureCase();
      const res = await fetch(`/api/cases/${cid}/blocks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: file.name.replace(/\.[^.]+$/, ""), text: await file.text() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Import failed");
      setBlocks((b) => [...b, json]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
    }
  }

  async function removeBlock(blockId: string) {
    setBlocks((b) => b.filter((x) => x.id !== blockId));
    await fetch(`/api/blocks/${blockId}`, { method: "DELETE" }).catch(() => setError("Delete failed on server; reload to confirm"));
  }

  async function moveBlock(index: number, dir: -1 | 1) {
    const j = index + dir;
    if (j < 0 || j >= blocks.length) return;
    const next = [...blocks];
    [next[index], next[j]] = [next[j], next[index]];
    setBlocks(next);
    await Promise.all([next[index], next[j]].map((b, k) =>
      fetch(`/api/blocks/${b.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ position: index + (k === 0 ? 0 : dir) }),
      })
    )).catch(() => setError("Reorder failed to save; reload to confirm"));
  }

  async function generate() {
    if (!caseId) return;
    setLoading(true);
    setError("");
    setSaved("");
    try {
      const res = await fetch(`/api/cases/${caseId}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateId: template.id }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Generate failed");
      setReport(json);
      setDraft(json.data);
      setApprovals(json.approvals ?? {});
      setSaved("Report generated. Review each section, then Save.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Generate failed");
    } finally {
      setLoading(false);
    }
  }

  async function save() {
    if (!caseId) return;
    setError("");
    setSaved("");
    const res = await fetch(`/api/cases/${caseId}/reports`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: draft, approvals, templateId: template.id }),
    });
    const json = await res.json();
    if (!res.ok) return setError(json.error || "Save failed");
    setReport(json);
    setSaved("Saved as a new version.");
  }

  async function finalize() {
    if (!caseId) return;
    setError("");
    const res = await fetch(`/api/cases/${caseId}/finalize`, { method: "POST" });
    const json = await res.json();
    if (!res.ok) return setError(json.error || "Finalize failed");
    setStatus(json.status);
    setSaved("Finalized. Ready to print.");
  }

  async function removeCase() {
    if (!caseId) return;
    if (!window.confirm("Delete this case with all notes and the report? This cannot be undone.")) return;
    setError("");
    const res = await fetch(`/api/cases/${caseId}`, { method: "DELETE" });
    if (!res.ok) return setError("Delete failed");
    router.replace("/");
  }

  function changeField(key: string, v: string | null) {
    setDraft((d) => ({ ...d, [key]: v }));
    setApprovals((a) => (a[key] ? { ...a, [key]: false } : a));
  }

  function toggleApprove(key: string) {
    setApprovals((a) => ({ ...a, [key]: !(a[key] === true) }));
  }

  function approveAll() {
    setApprovals(Object.fromEntries(template.fields.map((f) => [f.key, true])));
  }

  async function improveField(key: string, feedback: string) {
    if (!report || !caseId || improveKey) return;
    setImproveKey(key);
    setError("");
    try {
      const res = await fetch(`/api/cases/${caseId}/reports/${report.id}/fields/${key}/improve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feedback, current: draft[key] ?? null }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Improve failed");
      setDraft((d) => ({ ...d, [key]: json.value }));
      setApprovals((a) => ({ ...a, [key]: false }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Improve failed");
    } finally {
      setImproveKey(null);
    }
  }

  const approvedCount = template.fields.filter((f) => approvals[f.key] === true).length;
  const completion = Math.round((approvedCount / template.fields.length) * 100);
  const dirty =
    report &&
    (JSON.stringify(draft) !== JSON.stringify(report.data) ||
      JSON.stringify(approvals) !== JSON.stringify(report.approvals ?? {}));
  const nextKey = template.fields.find((f) => approvals[f.key] !== true)?.key ?? null;
  const openField = openKey ? template.fields.find((f) => f.key === openKey) ?? null : null;
  const openIndex = openField ? template.fields.indexOf(openField) : -1;
  const nextAfter = (key: string) => template.fields.find((f) => f.key !== key && approvals[f.key] !== true)?.key ?? null;
  const st = STATUS_TEXT[status] ?? { text: status, cls: "m-status-idle" };
  const firstNote = blocks.find((b) => b.text.trim());
  const notePreview = (() => {
    const t = (firstNote?.text ?? "").trim().replace(/\s+/g, " ");
    return t.length > 100 ? t.slice(0, 100) + "…" : t;
  })();
  const visibleFields = showAll ? template.fields : template.fields.slice(0, 8);

  function approveAndNext(key: string) {
    setApprovals((a) => ({ ...a, [key]: true }));
    const n = nextAfter(key);
    setOpenKey(n);
  }

  const menuItems = [
    ...(report ? [{ label: "Preview report", action: () => setPreviewOpen(true) }] : []),
    ...(report ? [{ label: "Approve all sections", action: approveAll }] : []),
    ...(report ? [{ label: "Print / PDF", action: () => window.print() }] : []),
    { label: "Import .txt", action: () => txtRef.current?.click() },
    ...(caseId ? [{ label: "Delete case", danger: true, action: removeCase }] : []),
  ];

  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenuOpen(false);
      setOpenKey(null);
      setPreviewOpen(false);
      setNotesOpen(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);

  return (
    <div className="m-wrap">
      <div className="app-screen">
        <header className="m-header">
          <a href="/" className="m-back" aria-label="Back">‹</a>
          <div className="m-head-main">
            <div className="m-title">Discharge Report</div>
            <div className="m-case-row">
              <input className="m-case-input" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Case name" />
              <span className={`m-status ${st.cls}`}>{st.text}</span>
            </div>
          </div>
          <button type="button" className="m-menu-btn" onClick={() => setMenuOpen((v) => !v)} aria-label="Menu">⋮</button>
        </header>
        {menuOpen && <OverflowMenu items={menuItems} onClose={() => setMenuOpen(false)} />}

        {report && (
          <>
            <div className="m-progress-row">
              <span>{approvedCount} of {template.fields.length} sections reviewed</span>
              <strong>{completion}%</strong>
            </div>
            <div className="m-progress"><div style={{ width: `${completion}%` }} /></div>
            {dirty && <p className="muted" style={{ margin: "0 0 12px" }}>Unsaved changes</p>}
            {nextKey ? (
              <button type="button" className="btn m-review-next" onClick={() => setOpenKey(nextKey)}>
                Review next: {shortLabel(template.fields.find((f) => f.key === nextKey)!.label)}
              </button>
            ) : (
              <p className="m-done-note">✓ All sections reviewed</p>
            )}
          </>
        )}

        <section className="notes-card">
          <div className="notes-head">
            <h3>Notes{blocks.length > 0 ? ` (${blocks.length})` : ""}</h3>
            {blocks.length > 0 && <button type="button" className="link-btn" onClick={() => setNotesOpen(true)}>See all</button>}
          </div>
          <p className="notes-preview">{notePreview || "No notes yet — dictate, add, or upload."}</p>
          <div className="action-row">
            {!mic.recording && !mic.stopped ? (
              <>
                <button type="button" className="btn btn-primary" onClick={mic.start} disabled={busyAudio}>
                  🎙 Dictate
                </button>
                <button type="button" className="btn" onClick={addText}>+ Add note</button>
                <button type="button" className="btn" onClick={() => uploadRef.current?.click()} disabled={busyAudio}>↑ Upload</button>
                {imageEnabled && <button type="button" className="btn" onClick={() => imageRef.current?.click()} disabled={busyImage}>🖼 Image</button>}
              </>
            ) : mic.stopped ? (
              <>
                <span className="muted">● Recorded ({mic.seconds}s)</span>
                <button type="button" className="btn" onClick={mic.retry} disabled={busyAudio}>↺ Retry</button>
                <button type="button" className="btn btn-primary" onClick={mic.submit} disabled={busyAudio}>✓ Submit</button>
              </>
            ) : mic.paused ? (
              <>
                <span className="muted">⏸ Paused ({mic.seconds}s)</span>
                <button type="button" className="btn" onClick={mic.resume}>⏵ Resume</button>
                <button type="button" className="btn btn-primary" onClick={mic.submit} disabled={busyAudio}>✓ Submit</button>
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
          </div>
          {busyAudio && <p className="muted" style={{ margin: "8px 0 0" }}>Transcribing with medical dictation…</p>}
          {busyImage && <p className="muted" style={{ margin: "8px 0 0" }}>Reading image…</p>}
        </section>
        <input ref={uploadRef} type="file" accept=".mp3,.wav,.ogg,.webm" hidden onChange={(e) => e.target.files?.[0] && postAudio(e.target.files[0])} />
        {imageEnabled && <input ref={imageRef} type="file" accept=".jpg,.jpeg,.png,.webp" hidden onChange={(e) => e.target.files?.[0] && postImage(e.target.files[0])} />}
        <input ref={txtRef} type="file" accept=".txt" hidden onChange={(e) => e.target.files?.[0] && importTxt(e.target.files[0])} />

        {error && <p className="banner banner-error">{error}</p>}
        {mic.error && <p className="banner banner-error">{mic.error}</p>}
        {saved && <p className="banner banner-ok">{saved}</p>}

        {!report && (
          <button type="button" className="btn btn-primary m-review-next" onClick={generate} disabled={loading || !blocks.some((b) => b.text.trim())}>
            {loading ? "Generating…" : "Generate Report"}
          </button>
        )}

        {report && (
          <section>
            <div className="sec-head">
              <h2>Report Sections</h2>
              <span className="muted">{template.fields.length} sections</span>
            </div>
            <div className="sec-list">
              {visibleFields.map((f) => {
                return (
                  <SectionRow
                    key={f.key}
                    index={template.fields.indexOf(f)}
                    title={shortLabel(f.label)}
                    preview={previewOf(draft[f.key])}
                    status={rowStatus(approvals[f.key] === true, draft[f.key])}
                    onOpen={() => setOpenKey(f.key)}
                  />
                );
              })}
            </div>
            {template.fields.length > 8 && (
              <button type="button" className="sec-more" onClick={() => setShowAll((v) => !v)}>
                {showAll ? "Show fewer sections ↑" : `Show more sections (${template.fields.length - 8} more) ↓`}
              </button>
            )}
          </section>
        )}
      </div>

      {notesOpen && (
        <div className="sheet-backdrop" onClick={() => setNotesOpen(false)}>
          <div className="sheet wide" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="All notes">
            <div className="sheet-head">
              <div className="sheet-title">Notes ({blocks.length})</div>
              <button type="button" className="btn" onClick={() => setNotesOpen(false)} aria-label="Close">✕</button>
            </div>
            {blocks.map((b, i) => (
              <BlockCard key={b.id} caseId={caseId ?? ""} block={b} first={i === 0} last={i === blocks.length - 1} onMove={(d) => moveBlock(i, d)} onDelete={() => removeBlock(b.id)} />
            ))}
          </div>
        </div>
      )}

      {openField && (
        <SectionSheet
          key={openField.key}
          number={openIndex + 1}
          title={shortLabel(openField.label)}
          value={draft[openField.key] ?? ""}
          approved={approvals[openField.key] === true}
          busy={improveKey === openField.key}
          hasNext={nextAfter(openField.key) !== null}
          onChange={(v) => changeField(openField.key, v)}
          onToggle={() => toggleApprove(openField.key)}
          onImprove={(fb) => improveField(openField.key, fb)}
          onApproveNext={() => approveAndNext(openField.key)}
          onClose={() => setOpenKey(null)}
        />
      )}

      {previewOpen && report && (
        <div className="sheet-backdrop" onClick={() => setPreviewOpen(false)}>
          <div className="sheet wide" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Report preview">
            <div className="sheet-head">
              <div className="sheet-title">Final report preview</div>
              <div className="row">
                <button type="button" className="btn" onClick={() => setPreviewOpen(false)}>Close</button>
                <button type="button" className="btn btn-primary" onClick={() => window.print()}>Print / PDF</button>
              </div>
            </div>
            <ReportPrint template={template} data={draft} hospitalName={hospitalName} />
          </div>
        </div>
      )}

      {report && (
        <div className="print-only">
          <ReportPrint template={template} data={draft} hospitalName={hospitalName} />
        </div>
      )}

      {report && (
        <div className="m-bottombar">
          <div className="m-bottombar-inner">
            <button type="button" className="btn" onClick={save}>🗎 Save version</button>
            <button type="button" className="btn btn-primary" onClick={finalize} disabled={status === "finalized"}>
              ✓ {status === "finalized" ? "Finalized" : "Finalize Report"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
