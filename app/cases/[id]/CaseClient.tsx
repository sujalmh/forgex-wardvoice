"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MAX_UPLOAD_BYTES, tooLargeMessage } from "@/lib/uploads";
import Link from "next/link";
import type { Block } from "@/components/BlockCard";
import { NotesPanel, type ProcessingJob } from "@/components/NotesPanel";
import { SectionRow, type RowStatus } from "@/components/SectionRow";
import { SectionSheet } from "@/components/SectionSheet";
import { BackIcon, CheckIcon, ChevronRightIcon, MoreIcon } from "@/components/icons";
import { caseStatusMeta } from "@/lib/case-status";
import { VoiceRoom } from "@/components/VoiceRoom";
import { Elapsed } from "@/components/RunStatus";
import { OverflowMenu } from "@/components/OverflowMenu";
import { useRecorder } from "@/components/useRecorder";
import { TimeAgo } from "@/components/CasesClient";
import { ReportPrint } from "@/lib/pdf/pdf-engine";
import type { TemplateDefinition } from "@/lib/templates/registry";

type ReportRow = { id: string; data: Record<string, string | null>; approvals: Record<string, boolean>; updatedAt: string };
type ReviewFlag = { kind: "value" | "missing" | "negative"; section?: string; detail: string };

// JSONB does not preserve key order, so compare objects key-insensitively.
function stableJson(v: Record<string, unknown>): string {
  return JSON.stringify(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)));
}
type SecFilter = "all" | "needs" | "todo" | "approved";

function shortLabel(label: string): string {
  return label.replace(/^\d+\.\s*/, "");
}

function previewOf(value: string | null | undefined): string {
  const t = (value ?? "").trim().replace(/\s+/g, " ");
  return t ? (t.length > 80 ? t.slice(0, 80) + "…" : t) : "Not completed";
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
  templates,
  initialTemplateId,
}: {
  id: string | null;
  hospitalName: string;
  imageEnabled: boolean;
  initialTitle: string;
  initialBlocks: Block[];
  initialStatus: string;
  initialReport: ReportRow | null;
  templates: TemplateDefinition[];
  initialTemplateId: string;
}) {
  const router = useRouter();
  const [caseId, setCaseId] = useState(id);
  const [templateId, setTemplateId] = useState(initialTemplateId);
  const template = templates.find((t) => t.id === templateId) ?? templates[0];
  const caseIdRef = useRef(id);
  const creating = useRef<Promise<string> | null>(null);
  const [title, setTitle] = useState(initialTitle);
  const [titleBase, setTitleBase] = useState(initialTitle);
  const [savingTitle, setSavingTitle] = useState(false);
  const titleDirty = title !== titleBase;
  const [blocks, setBlocks] = useState(initialBlocks);
  const [report, setReport] = useState<ReportRow | null>(initialReport);
  const [draft, setDraft] = useState(initialReport?.data ?? {});
  const [approvals, setApprovals] = useState<Record<string, boolean>>(initialReport?.approvals ?? {});
  const [improveKey, setImproveKey] = useState<string | null>(null);
  const [status, setStatus] = useState(initialStatus);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [audioJob, setAudioJob] = useState<ProcessingJob | null>(null);
  const [imageJob, setImageJob] = useState<ProcessingJob | null>(null);
  const [runSince, setRunSince] = useState<Record<string, number>>({});
  function beginRun(key: string) {
    setRunSince((m) => ({ ...m, [key]: Date.now() }));
  }
  function endRun(key: string) {
    setRunSince((m) => {
      const next = { ...m };
      delete next[key];
      return next;
    });
  }
  const busyAudio = audioJob !== null;
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState("");
  const [savedAt, setSavedAt] = useState<string | null>(initialReport ? initialReport.updatedAt : null);
  const [flags, setFlags] = useState<ReviewFlag[]>([]);
  const [showAllFlags, setShowAllFlags] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [voice, setVoice] = useState<{ mode: "intake" } | { mode: "section"; sectionKey: string } | null>(null);
  const [secFilter, setSecFilter] = useState<SecFilter>("all");
  const mic = useRecorder(postAudio);

  // Template is fixed once a report exists; switch it on the draft before generating.
  async function changeTemplate(nextId: string) {
    if (finalized || nextId === templateId) return;
    if (report && !window.confirm("Changing the template deletes the current report. You can regenerate it with the new template. Continue?")) return;
    setError("");
    if (!caseId) {
      setTemplateId(nextId);
      setDraft({});
      setApprovals({});
      return;
    }
    const res = await fetch(`/api/cases/${caseId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ templateId: nextId, discardReport: true }),
    }).catch(() => null);
    const json = res ? await res.json().catch(() => null) : null;
    if (!res || !res.ok) {
      setError(json?.error ?? "Could not change template");
      return;
    }
    setTemplateId(nextId);
    setReport(null);
    setDraft({});
    setApprovals({});
    setSavedAt(null);
    setFlags([]);
    setStatus("draft");
  }

  async function saveTitle() {
    if (!caseId || !titleDirty || savingTitle) return;
    setSavingTitle(true);
    setError("");
    beginRun("title");
    try {
      const res = await fetch(`/api/cases/${caseId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not save case name");
      setTitleBase(title);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save case name");
    } finally {
      setSavingTitle(false);
      endRun("title");
    }
  }

  // No DB row exists until the first real input; creation is lazy and deduped.
  // Navigation stays out of here on purpose: replacing /cases/new mid-flight
  // remounts this component with a server-fetched (still empty) block list,
  // wiping the just-transcribed note from view until refresh. Callers navigate
  // via syncUrl only after their block is stored.
  async function ensureCase(): Promise<string> {
    if (caseIdRef.current) return caseIdRef.current;
    if (!creating.current) {
      creating.current = (async () => {
        const res = await fetch("/api/cases", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title, templateId }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Could not create case");
        caseIdRef.current = json.id as string;
        setCaseId(json.id);
        return json.id as string;
      })().finally(() => {
        creating.current = null;
      });
    }
    return creating.current;
  }

  // After the first block lands, move from /cases/new to the real URL. The
  // server fetch for the new URL then includes the block, so the remount
  // shows it instead of dropping it.
  function syncUrl(cid: string) {
    if (typeof window !== "undefined" && window.location.pathname.endsWith("/cases/new")) {
      router.replace(`/cases/${cid}`);
    }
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
      syncUrl(cid);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add note");
    }
  }

  async function postAudio(file: File) {
    setError("");
    if (file.size > MAX_UPLOAD_BYTES) {
      setError(tooLargeMessage("Audio"));
      return;
    }
    setAudioJob({ fileName: file.name || "audio", startedAt: Date.now() });
    try {
      const cid = await ensureCase();
      const fd = new FormData();
      fd.append("audio", file);
      const res = await fetch(`/api/cases/${cid}/blocks/audio`, { method: "POST", body: fd });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error ?? `Transcription failed (${res.status})`);
      if (!json) throw new Error("Transcription failed");
      setBlocks((b) => [...b, json]);
      syncUrl(cid);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Transcription failed");
    } finally {
      setAudioJob(null);
    }
  }

  async function uploadImageBlob(blob: Blob, filename: string) {
    if (blob.size > MAX_UPLOAD_BYTES) throw new Error(tooLargeMessage("Image"));
    const cid = await ensureCase();
    const fd = new FormData();
    fd.append("image", blob, filename);
    const res = await fetch(`/api/cases/${cid}/blocks/image`, { method: "POST", body: fd });
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error(json?.error ?? `Image OCR failed (${res.status})`);
    if (!json) throw new Error("Image OCR failed");
    setBlocks((b) => [...b, json]);
    syncUrl(cid);
  }

  async function postImage(file: File) {
    setError("");
    setImageJob({ fileName: file.name || "image", startedAt: Date.now() });
    try {
      await uploadImageBlob(file, file.name || "image.png");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Image OCR failed");
    } finally {
      setImageJob(null);
    }
  }

  // PDFs never reach the server: pages are rendered in the browser and each
  // page goes through the normal image OCR endpoint as its own block.
  async function postPdf(file: File) {
    setError("");
    try {
      const { renderPdfPages } = await import("@/lib/pdf-pages");
      const pages = await renderPdfPages(file, (done, total) =>
        setImageJob({ fileName: file.name, label: `Rendering page ${done}/${total}`, startedAt: Date.now() })
      );
      // Previews are only used by vision-test; nothing here displays them.
      pages.forEach((p) => URL.revokeObjectURL(p.preview));
      const base = file.name.replace(/\.pdf$/i, "") || "pdf";
      for (let i = 0; i < pages.length; i++) {
        setImageJob({ fileName: file.name, label: `Reading page ${i + 1}/${pages.length}`, startedAt: Date.now() });
        await uploadImageBlob(pages[i].blob, `${base}-p${i + 1}.png`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Image OCR failed");
    } finally {
      setImageJob(null);
    }
  }

  const AUDIO_EXTS = new Set([".mp3", ".wav", ".ogg", ".m4a", ".mp4", ".flac"]);
  const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

  // Single upload entry: route each file to transcription or OCR by type.
  async function postFiles(files: File[]) {
    const targets = files.filter((f) => f.size > 0);
    if (targets.length === 0) return;
    for (const f of targets) {
      const ext = `.${(f.name.split(".").pop() ?? "").toLowerCase()}`;
      if (AUDIO_EXTS.has(ext)) await postAudio(f);
      else if (IMAGE_EXTS.has(ext)) {
        if (!imageEnabled) {
          setError("Image OCR is not configured");
          continue;
        }
        await postImage(f);
      } else if (ext === ".txt") {
        await importTxt(f);
      } else if (ext === ".pdf") {
        if (!imageEnabled) {
          setError("Image OCR is not configured");
          continue;
        }
        await postPdf(f);
      } else {
        setError(`Unsupported file type: ${f.name || "unnamed"}. Use audio (wav, mp3, ogg, m4a, flac), image (jpg, png, webp), pdf, or .txt.`);
      }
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
      syncUrl(cid);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
    }
  }

  async function removeBlock(blockId: string) {
    setBlocks((b) => b.filter((x) => x.id !== blockId));
    await fetch(`/api/blocks/${blockId}`, { method: "DELETE" }).catch(() => setError("Delete failed on server; reload to confirm"));
  }

  // A note save only touched the editor's local copy; mirror it into the
  // list state so the collapsed row shows the new title/preview immediately.
  function saveBlock(blockId: string, patch: { title: string; text: string }) {
    setBlocks((prev) => prev.map((x) => (x.id === blockId ? { ...x, ...patch } : x)));
  }

  async function moveBlock(index: number, dir: -1 | 1) {
    // Functional update: the index prop can be stale after rapid reorders.
    const moved: { pair: { b0: Block; b1: Block; i: number } | null } = { pair: null };
    setBlocks((prev) => {
      const j = index + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[j]] = [next[j], next[index]];
      moved.pair = { b0: next[index], b1: next[j], i: index };
      return next;
    });
    if (!moved.pair) return;
    const { b0, b1, i } = moved.pair;
    await Promise.all(
      [
        { b: b0, position: i },
        { b: b1, position: i + dir },
      ].map(({ b, position }) =>
        fetch(`/api/blocks/${b.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ position }),
        })
      )
    ).catch(() => setError("Reorder failed to save; reload to confirm"));
  }

  async function generate() {
    if (!caseId) return;
    setLoading(true);
    setError("");
    beginRun("generate");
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
      setStatus("ready");
      setSavedAt(json.updatedAt);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Generate failed");
    } finally {
      setLoading(false);
      endRun("generate");
    }
  }

  async function save(): Promise<boolean> {
    if (!caseId) return false;
    setError("");
    setSaving(true);
    beginRun("save");
    try {
      const res = await fetch(`/api/cases/${caseId}/reports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: draft, approvals, templateId: template.id }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Save failed");
      setReport(json);
      // The server persists only true approvals; mirror that shape so a
      // successful save does not leave a phantom dirty state.
      setApprovals((json.approvals ?? {}) as Record<string, boolean>);
      setSavedAt(json.updatedAt);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
      return false;
    } finally {
      setSaving(false);
      endRun("save");
    }
  }

  async function finalize() {
    if (!caseId) return;
    if (!report || completion < 100) {
      setError(`Review all sections first (${template.fields.length - approvedCount} left)`);
      return;
    }
    setError("");
    setFinalizing(true);
    beginRun("finalize");
    try {
      // Finalize checks saved approvals, so persist pending review first.
      if (dirty && !(await save())) return;
      const res = await fetch(`/api/cases/${caseId}/finalize`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Finalize failed");
      setStatus(json.status);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Finalize failed");
    } finally {
      setFinalizing(false);
      endRun("finalize");
    }
  }

  async function reopen() {
    if (!caseId) return;
    setError("");
    setReopening(true);
    beginRun("reopen");
    try {
      const res = await fetch(`/api/cases/${caseId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ready" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Reopen failed");
      setStatus(json.status);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Reopen failed");
    } finally {
      setReopening(false);
      endRun("reopen");
    }
  }

  async function exportPdf() {
    if (!caseId) return;
    setError("");
    setExporting(true);
    beginRun("pdf");
    try {
      const res = await fetch(`/api/cases/${caseId}/export-pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: draft, templateId: template.id }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || "Export failed");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${title.trim() || "discharge-report"}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExporting(false);
      endRun("pdf");
    }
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
    beginRun("improve");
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
      endRun("improve");
    }
  }

  function applyVoiceResult({ report: voiceReport, value }: { report?: ReportRow; value?: string | null }) {
    if (voiceReport) {
      setReport(voiceReport);
      setDraft(voiceReport.data);
      setApprovals(voiceReport.approvals ?? {});
      setStatus("ready");
      setSavedAt(voiceReport.updatedAt);
    }
    if (value !== undefined && voice?.mode === "section") {
      setDraft((d) => ({ ...d, [voice.sectionKey]: value }));
      setApprovals((a) => ({ ...a, [voice.sectionKey]: false }));
    }
    setVoice(null);
  }

  const counts = useMemo(() => {
    const c = { needs: 0, todo: 0, approved: 0 };
    for (const f of template.fields) {
      c[rowStatus(approvals[f.key] === true, draft[f.key])]++;
    }
    return c;
  }, [template, approvals, draft]);
  const approvedCount = counts.approved;
  const completion = Math.round((approvedCount / template.fields.length) * 100);
  const dirty = !!report && (stableJson(draft) !== stableJson(report.data) || stableJson(approvals) !== stableJson(report.approvals ?? {}));
  const nextKey = template.fields.find((f) => approvals[f.key] !== true)?.key ?? null;
  const nextField = nextKey ? template.fields.find((f) => f.key === nextKey)! : null;
  const openField = openKey ? template.fields.find((f) => f.key === openKey) ?? null : null;
  const openIndex = openField ? template.fields.indexOf(openField) : -1;
  const nextAfter = (key: string) => template.fields.find((f) => f.key !== key && approvals[f.key] !== true)?.key ?? null;
  const st = caseId
    ? caseStatusMeta({ status, reviewed: approvedCount, total: template.fields.length, hasReport: !!report })
    : { text: "Unsaved draft", cls: "status-draft" };
  const hasText = blocks.some((b) => b.text.trim());
  const finalized = status === "finalized";

  // Only operations that are actually in flight appear here, with the wall
  // clock since they started. No predicted progress.
  const runs = [
    loading && runSince.generate ? { key: "generate", label: "Generating report", since: runSince.generate } : null,
    improveKey && runSince.improve ? { key: "improve", label: "Improving section with AI", since: runSince.improve } : null,
    audioJob ? { key: "audio", label: `Transcribing ${audioJob.fileName}`, since: audioJob.startedAt } : null,
    imageJob ? { key: "image", label: imageJob.label ?? `Reading ${imageJob.fileName}`, since: imageJob.startedAt } : null,
    saving && runSince.save ? { key: "save", label: "Saving report", since: runSince.save } : null,
    finalizing && runSince.finalize ? { key: "finalize", label: "Finalizing report", since: runSince.finalize } : null,
    exporting && runSince.pdf ? { key: "pdf", label: "Rendering PDF", since: runSince.pdf } : null,
    savingTitle && runSince.title ? { key: "title", label: "Saving case name", since: runSince.title } : null,
    reopening && runSince.reopen ? { key: "reopen", label: "Reopening case", since: runSince.reopen } : null,
  ].filter((r): r is { key: string; label: string; since: number } => r !== null);

  const filteredFields = useMemo(
    () =>
      template.fields.filter((f) => {
        if (secFilter === "all") return true;
        return rowStatus(approvals[f.key] === true, draft[f.key]) === secFilter;
      }),
    [template, approvals, draft, secFilter]
  );

  function approveAndNext(key: string) {
    setApprovals((a) => ({ ...a, [key]: true }));
    setOpenKey(nextAfter(key));
  }

  const menuItems = [
    ...(titleDirty ? [{ label: "Save case name", action: () => void saveTitle() }] : []),
    ...(caseId && !finalized ? [{ label: "Voice room", action: () => setVoice({ mode: "intake" }) }] : []),
    ...(report ? [{ label: "Preview report", action: () => setPreviewOpen(true) }] : []),
    ...(report ? [{ label: "Export PDF", action: exportPdf }] : []),
    ...(report ? [{ label: "Mark all reviewed", action: approveAll }] : []),
    ...(report && !finalized ? [{ label: "Save", action: () => void save() }] : []),
    { label: "Print", action: () => window.print() },
    ...(caseId ? [{ label: "Delete case", danger: true, action: removeCase }] : []),
  ];

  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpenKey(null);
      setPreviewOpen(false);
      setMenuOpen(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);

  useEffect(() => {
    if (!caseId || !report) {
      setFlags([]);
      return;
    }
    let alive = true;
    fetch(`/api/cases/${caseId}/flags`)
      .then((r) => (r.ok ? r.json() : { flags: [] }))
      .then((j) => {
        if (alive) setFlags((j.flags ?? []) as ReviewFlag[]);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [caseId, report]);

  const secFilters: { key: SecFilter; label: string }[] = [
    { key: "all", label: `All (${template.fields.length})` },
    { key: "needs", label: `Needs review (${counts.needs})` },
    { key: "todo", label: `Not reviewed (${counts.todo})` },
    { key: "approved", label: `Reviewed (${counts.approved})` },
  ];

  return (
    <div>
      <div className="screen-only">
        <div className="review-bar">
          <div className="review-bar-inner">
            <Link href="/" className="back-link" aria-label="Back to all cases"><BackIcon /><span className="back-label">Cases</span></Link>
            <input className="case-title-input" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Case name" />
            <label className="template-pick hide-sm" title={report ? "Changing the template deletes the current report" : "Template used for this case"}>
              <select
                className="select"
                value={template.id}
                onChange={(e) => void changeTemplate(e.target.value)}
                disabled={finalized}
                aria-label="Template used for this case"
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} v{t.version}
                  </option>
                ))}
              </select>
            </label>
            {caseId && titleDirty && (
              <button type="button" className="btn btn-sm title-save" onClick={saveTitle} disabled={savingTitle}>
                {savingTitle ? "Saving…" : "Save"}
              </button>
            )}
            <span className={`case-status ${st.cls}`}>
              <span className="dot" style={{ background: "currentColor" }} aria-hidden="true" />
              {st.text}
            </span>
            {caseId && <span className="case-id">ID {caseId.slice(-6)}</span>}
            <span className={`save-state${dirty ? " dirty" : ""}`}>
              {saving ? (
                <><span className="spin" aria-hidden="true" /> Saving…</>
              ) : dirty ? (
                <><span className="dot" style={{ background: "var(--amber-dot)" }} aria-hidden="true" /> Unsaved changes</>
              ) : savedAt ? (
                <span className="hide-sm">
                  Saved <TimeAgo iso={savedAt} />
                </span>
              ) : null}
            </span>
            <div className="review-actions review-actions-desktop">
              {caseId && !finalized && !loading && (
                <button type="button" className="btn btn-sm" onClick={() => setVoice({ mode: "intake" })}>
                  Voice room
                </button>
              )}
              {report && (
                <>
                  <button type="button" className="btn btn-sm hide-sm" onClick={() => setPreviewOpen(true)}>Preview</button>
                  <button type="button" className="btn btn-sm" onClick={exportPdf} disabled={exporting}>
                    {exporting ? "Exporting…" : "Export PDF"}
                  </button>
                  <button type="button" className="btn btn-sm" onClick={save} disabled={saving}>
                    {saving ? "Saving…" : "Save"}
                  </button>
                </>
              )}
              {finalized ? (
                <button type="button" className="btn btn-sm" onClick={reopen} disabled={reopening}>
                  {reopening ? "Reopening…" : "Reopen"}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={finalize}
                  disabled={!report || finalizing || completion < 100}
                  title={
                    !report
                      ? "Generate the report first"
                      : completion < 100
                        ? `Review all sections first (${template.fields.length - approvedCount} left)`
                        : "Lock this report as final"
                  }
                >
                  <CheckIcon /> {finalizing ? "Finalizing…" : "Finalize"}
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setMenuOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label="More case actions"
              >
                <MoreIcon />
              </button>
            </div>
            <div className="review-actions-mobile">
              {finalized ? (
                <button type="button" className="btn btn-sm btn-primary" onClick={reopen} disabled={reopening}>
                  {reopening ? "Reopening…" : "Reopen"}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={finalize}
                  disabled={!report || finalizing || completion < 100}
                  title={
                    !report
                      ? "Generate the report first"
                      : completion < 100
                        ? `Review all sections first (${template.fields.length - approvedCount} left)`
                        : "Lock this report as final"
                  }
                >
                  <CheckIcon />
                  {finalizing ? "Finalizing…" : "Finalize"}
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="More case actions"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
              >
                <MoreIcon />
              </button>
            </div>
          </div>
        </div>
        {menuOpen && <OverflowMenu items={menuItems} onClose={() => setMenuOpen(false)} />}

        {runs.length > 0 && (
          <div className="run-strip" role="status" aria-live="polite">
            <div className="container-wide run-strip-inner">
              {runs.map((r) => (
                <span key={r.key} className="run-item">
                  <span className="spin" aria-hidden="true" />
                  <span>{r.label}</span>
                  <Elapsed since={r.since} />
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="container-wide">
          {error && <p className="banner banner-error" role="alert">{error}</p>}
          {finalized && (
            <p className="banner" role="status">
              This case is finalized. Reopen it to change notes or the report.
            </p>
          )}
          {mic.error && <p className="banner banner-error" role="alert">{mic.error}</p>}

          <div className={`review-grid${report ? " has-report" : ""}`}>
            <div className="review-main">
            <div className="review-top">
              {report ? (
                <section className="panel" aria-label="Review progress">
                  <div className="panel-body">
                    <div className="progress-meta">
                      <span className="eyebrow">Review progress</span>
                      <strong>{approvedCount} of {template.fields.length} reviewed · {completion}%</strong>
                    </div>
                    <div className="review-progress">
                      <div className={`progress${completion === 100 ? " done" : ""}`} role="progressbar" aria-valuenow={completion} aria-valuemin={0} aria-valuemax={100} aria-label="Sections reviewed">
                        <div style={{ width: `${completion}%` }} />
                      </div>
                    </div>
                  </div>
                </section>
              ) : null}

              {report && flags.length > 0 && (
                <section className="panel" aria-label="Report checks">
                  <div className="panel-body">
                    <div className="progress-meta">
                      <span className="eyebrow">Checks</span>
                      <strong>{flags.length} item{flags.length === 1 ? "" : "s"} to verify</strong>
                    </div>
                    <ul className="flag-list">
                      {(showAllFlags ? flags : flags.slice(0, 6)).map((f, i) => (
                        <li key={i} className={`flag flag-${f.kind}`}>
                          <span className="flag-tag">{f.kind === "value" ? "Value" : f.kind === "missing" ? "Missing" : "Negative"}</span>
                          <span>
                            {f.section && (
                              <span className="muted">
                                {template.fields.find((x) => x.key === f.section)?.label ?? f.section}:{" "}
                              </span>
                            )}
                            {f.detail}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {flags.length > 6 && (
                      <button type="button" className="btn btn-sm" onClick={() => setShowAllFlags((v) => !v)} style={{ marginTop: 8 }}>
                        {showAllFlags ? "Show less" : `Show all ${flags.length}`}
                      </button>
                    )}
                  </div>
                </section>
              )}

              <div className={`next-action${finalized || (!report ? false : !nextKey && !dirty) ? " done" : ""}`}>
                {finalized ? (
                  <>
                    <p><strong>Finalized.</strong> This report is locked and ready — export the PDF for the record.</p>
                    <button type="button" className="btn btn-sm" onClick={exportPdf} disabled={exporting}>
                      {exporting ? "Exporting…" : "Export PDF"}
                    </button>
                  </>
                ) : !report ? (
                  blocks.length === 0 ? (
                    <>
                      <p><strong>No notes yet.</strong> Add the first note to create this case, then generate the report.</p>
                      <button type="button" className="btn btn-sm btn-primary" onClick={addText}>+ Add note</button>
                    </>
                  ) : !hasText ? (
                    <>
                      <p><strong>Notes need content.</strong> Write, dictate or upload at least one note with text to enable Generate.</p>
                      <button type="button" className="btn btn-sm" onClick={mic.start} disabled={busyAudio}>
                        Dictate a note
                      </button>
                    </>
                  ) : (
                    <>
                      <p><strong>{blocks.length} note{blocks.length === 1 ? "" : "s"} ready.</strong> Generate the discharge report to begin section review.</p>
                      <button type="button" className="btn btn-sm btn-primary" onClick={generate} disabled={loading || !caseId}>
                        {loading ? <><span className="spin" aria-hidden="true" /> Generating…</> : "Generate report"}
                      </button>
                    </>
                  )
                ) : nextField ? (
                  <>
                    <p><strong>Next:</strong> review {shortLabel(nextField.label)} ({template.fields.indexOf(nextField) + 1} of {template.fields.length}).</p>
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => setOpenKey(nextField.key)}>
                      Review next <ChevronRightIcon />
                    </button>
                  </>
                ) : dirty ? (
                  <>
                    <p><strong>All sections reviewed.</strong> Save this version to keep the latest edits.</p>
                    <button type="button" className="btn btn-sm btn-primary" onClick={save} disabled={saving}>
                      {saving ? "Saving…" : "Save version"}
                    </button>
                  </>
                ) : (
                  <>
                    <p><strong>All reviewed and saved.</strong> Finalize the report when ready — this locks it for print.</p>
                    <button type="button" className="btn btn-sm btn-primary" onClick={finalize} disabled={finalizing}>
                      <CheckIcon /> {finalizing ? "Finalizing…" : "Finalize report"}
                    </button>
                  </>
                )}
              </div>
            </div>

            <section className="panel review-sections" aria-label="Report sections">
              <div className="panel-head">
                <h2>Report sections{report ? ` · ${template.fields.length}` : ""}</h2>
                {report && nextKey !== null && (
                  <button type="button" className="link-btn" style={{ marginLeft: "auto" }} onClick={approveAll}>
                    Mark all reviewed
                  </button>
                )}
              </div>
                <div className="panel-body">
                  {!report ? (
                    <p className="muted" style={{ margin: 0 }}>
                      {loading
                        ? `Extracting ${template.fields.length} sections — this can take a minute.`
                        : `No report generated yet. ${template.fields.length} sections will appear here after generation.`}
                    </p>
                  ) : (
                  <>
                    <div className="seg" role="group" aria-label="Filter sections by review status" style={{ marginBottom: 10 }}>
                      {secFilters.map((f) => (
                        <button key={f.key} type="button" aria-pressed={secFilter === f.key} onClick={() => setSecFilter(f.key)}>
                          {f.label}
                        </button>
                      ))}
                    </div>
                    {filteredFields.length === 0 ? (
                      <div className="notes-empty">
                        {secFilter === "approved"
                          ? "No reviewed sections yet — open a section to review it."
                          : secFilter === "needs"
                            ? "Nothing needs review. Every completed section is reviewed."
                            : "No unreviewed sections — everything has been started or reviewed."}
                      </div>
                    ) : (
                      <ul className="sec-list">
                        {filteredFields.map((f) => (
                          <li key={f.key}>
                            <SectionRow
                              index={template.fields.indexOf(f)}
                              title={shortLabel(f.label)}
                              preview={previewOf(draft[f.key])}
                              status={rowStatus(approvals[f.key] === true, draft[f.key])}
                              onOpen={() => setOpenKey(f.key)}
                            />
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </div>
            </section>
            </div>
            <aside className="review-side" aria-label="Notes column">
              <NotesPanel
                blocks={blocks}
                caseId={caseId}
                audioJob={audioJob}
                imageJob={imageJob}
                imageEnabled={imageEnabled}
                recorder={mic}
                onAdd={addText}
                onUploadFiles={postFiles}
                onDelete={removeBlock}
                onMove={moveBlock}
                onSaveBlock={saveBlock}
              />
            </aside>
          </div>
        </div>
      </div>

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
          onDiscuss={() => {
            setOpenKey(null);
            setVoice({ mode: "section", sectionKey: openField.key });
          }}
          discussDisabled={finalized}
          onApproveNext={() => approveAndNext(openField.key)}
          onClose={() => setOpenKey(null)}
        />
      )}

      {voice && caseId && (
        <VoiceRoom
          caseId={caseId}
          caseTitle={title}
          mode={voice.mode}
          sectionKey={voice.mode === "section" ? voice.sectionKey : undefined}
          sectionLabel={
            voice.mode === "section"
              ? shortLabel(template.fields.find((f) => f.key === voice.sectionKey)?.label ?? voice.sectionKey)
              : undefined
          }
          currentValue={voice.mode === "section" ? draft[voice.sectionKey] ?? null : null}
          onClose={() => setVoice(null)}
          onApplied={applyVoiceResult}
        />
      )}

      {previewOpen && report && (
        <div className="sheet-backdrop" onClick={() => setPreviewOpen(false)}>
          <div className="sheet wide" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Report preview">
            <div className="sheet-head">
              <div className="sheet-title">Final report preview</div>
              <div className="row">
                <button type="button" className="btn btn-sm" onClick={() => setPreviewOpen(false)}>Close</button>
                <button type="button" className="btn btn-sm" onClick={() => window.print()}>Print</button>
                <button type="button" className="btn btn-sm btn-primary" onClick={exportPdf} disabled={exporting}>
                  {exporting ? "Exporting…" : "Download PDF"}
                </button>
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
    </div>
  );
}
