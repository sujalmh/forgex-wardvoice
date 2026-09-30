"use client";
import { useEffect, useRef, useState } from "react";

type Result = {
  key: string;
  label: string;
  preview: string;
  status: "running" | "done" | "error";
  text: string;
  error: string;
};

function isPdf(f: File): boolean {
  return f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf");
}

async function postImage(blob: Blob, filename: string, model: string): Promise<string> {
  const fd = new FormData();
  fd.append("image", blob, filename);
  fd.append("model", model);
  const res = await fetch("/api/vision-test", { method: "POST", body: fd });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Vision test failed");
  return json.text ?? "";
}

async function renderPdfPages(pdfFile: File, onProgress: (done: number, total: number) => void): Promise<{ blob: Blob; preview: string }[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const data = new Uint8Array(await pdfFile.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  const pages: { blob: Blob; preview: string }[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available");
    await page.render({ canvas, viewport }).promise;
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(`Could not render page ${i}`))), "image/png")
    );
    pages.push({ blob, preview: URL.createObjectURL(blob) });
    onProgress(i, pdf.numPages);
  }
  await pdf.destroy();
  return pages;
}

export function VisionTestClient({ models }: { models: string[] }) {
  const [model, setModel] = useState(models[0] ?? "");
  const [files, setFiles] = useState<File[]>([]);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [error, setError] = useState("");
  const [phase, setPhase] = useState("");
  const [busy, setBusy] = useState(false);
  const live = useRef({ thumbs: [] as string[], results: [] as Result[] });
  live.current = { thumbs, results };
  useEffect(() => () => {
    live.current.thumbs.forEach((u) => URL.revokeObjectURL(u));
    live.current.results.forEach((r) => URL.revokeObjectURL(r.preview));
  }, []);

  function pick(list: FileList | null) {
    const picked = Array.from(list ?? []).filter((f) => f.type.startsWith("image/") || isPdf(f));
    thumbs.forEach((u) => URL.revokeObjectURL(u));
    results.forEach((r) => URL.revokeObjectURL(r.preview));
    setFiles(picked);
    setThumbs(picked.filter((f) => !isPdf(f)).map((f) => URL.createObjectURL(f)));
    setResults([]);
    setError("");
    setPhase("");
  }

  async function run() {
    if (files.length === 0 || !model || busy) return;
    setBusy(true);
    setError("");
    results.forEach((r) => URL.revokeObjectURL(r.preview));
    setResults([]);
    try {
      const units: { label: string; preview: string; blob: Blob; filename: string }[] = [];
      for (const f of files) {
        if (!isPdf(f)) {
          units.push({ label: f.name, preview: URL.createObjectURL(f), blob: f, filename: f.name });
        } else {
          setPhase(`Rendering ${f.name}…`);
          const pages = await renderPdfPages(f, (done, total) => setPhase(`Rendering ${f.name}… page ${done}/${total}`));
          pages.forEach((p, i) =>
            units.push({ label: `${f.name} — page ${i + 1}/${pages.length}`, preview: p.preview, blob: p.blob, filename: `${f.name}-p${i + 1}.png` })
          );
        }
      }
      setPhase("");
      const out: Result[] = units.map((u) => ({ key: u.label, label: u.label, preview: u.preview, status: "running", text: "", error: "" }));
      setResults(out);
      for (let i = 0; i < units.length; i++) {
        setPhase(`Extracting ${i + 1}/${units.length}: ${units[i].label}`);
        try {
          const text = await postImage(units[i].blob, units[i].filename, model);
          out[i] = { ...out[i], status: "done", text };
        } catch (e) {
          out[i] = { ...out[i], status: "error", error: e instanceof Error ? e.message : "Vision test failed" };
        }
        setResults([...out]);
      }
      setPhase("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Vision test failed");
    } finally {
      setBusy(false);
      setPhase("");
    }
  }

  const imageFiles = files.filter((f) => !isPdf(f));

  return (
    <div className="container">
      <h1>Vision model test</h1>
      <p className="muted">
        Upload images or a PDF, pick a model, and view the production OCR output per image / per PDF page (document type + summary with structured labeled items and confidence). This calls the live model and uses credits.
      </p>

      {models.length === 0 && <p className="banner banner-error">Could not load models from the provider.</p>}

      <section className="panel" aria-label="Vision test">
        <div className="panel-head">
          <h2>Input</h2>
        </div>
        <div className="panel-body">
          <label className="eyebrow" htmlFor="vision-files">Images or PDF (multiple allowed)</label>
          <input
            id="vision-files"
            className="input"
            type="file"
            accept="image/*,application/pdf,.pdf"
            multiple
            onChange={(e) => pick(e.target.files)}
          />
          {files.length > 0 && (
            <p className="muted" style={{ margin: "8px 0 0" }}>
              {files.length} file{files.length > 1 ? "s" : ""} selected: {files.map((f) => f.name).join(", ")}
            </p>
          )}
          {thumbs.length > 0 && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
              {imageFiles.map((f, i) => (
                <img
                  key={`${f.name}-${i}`}
                  src={thumbs[i]}
                  alt={f.name}
                  style={{ display: "block", width: 96, height: 96, objectFit: "cover", borderRadius: 8, border: "1px solid var(--faint)" }}
                />
              ))}
            </div>
          )}

          <label className="eyebrow" htmlFor="vision-model" style={{ display: "block", marginTop: 14 }}>Model</label>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <select id="vision-model" className="select" value={model} onChange={(e) => setModel(e.target.value)}>
              {models.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <span className="muted">use default.</span>
          </div>

          <div style={{ marginTop: 14 }}>
            <button type="button" className="btn btn-primary" onClick={run} disabled={files.length === 0 || !model || busy}>
              {busy ? "Running…" : "Run"}
            </button>
          </div>

          {phase && <p className="banner banner-info" role="status">{phase}</p>}
          {error && <p className="banner banner-error" role="alert">{error}</p>}
        </div>
      </section>

      {results.map((r) => (
        <section className="panel" key={r.key} aria-label={r.label} style={{ marginTop: 12 }}>
          <div className="panel-head">
            <h2 style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.label}</h2>
            <span className="muted" style={{ marginLeft: "auto" }}>
              {r.status === "running" ? "Running…" : r.status === "done" ? "Done" : "Failed"}
            </span>
          </div>
          <div className="panel-body">
            <img
              src={r.preview}
              alt={r.label}
              style={{ display: "block", maxWidth: "100%", maxHeight: 320, borderRadius: 8, border: "1px solid var(--faint)" }}
            />
            {r.status === "done" && (
              <pre style={{ margin: "10px 0 0", whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: 13 }}>{r.text}</pre>
            )}
            {r.status === "error" && <p className="banner banner-error" role="alert">{r.error}</p>}
          </div>
        </section>
      ))}
    </div>
  );
}
