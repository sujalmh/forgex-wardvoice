"use client";
import { useEffect, useState } from "react";

export function VisionTestClient({ models }: { models: string[] }) {
  const [model, setModel] = useState(models[0] ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function pick(f: File | null) {
    setFile(f);
    setText("");
    setError("");
    setPreview(f ? URL.createObjectURL(f) : "");
  }

  async function run() {
    if (!file || !model) return;
    setBusy(true);
    setError("");
    setText("");
    try {
      const fd = new FormData();
      fd.append("image", file);
      fd.append("model", model);
      const res = await fetch("/api/vision-test", { method: "POST", body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Vision test failed");
      setText(json.text ?? "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Vision test failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container">
      <h1>Vision model test</h1>
      <p className="muted">
        Upload an image, pick a model, and view the production OCR output (document type + summary with structured labeled items and confidence). This calls the live model and uses credits.
      </p>

      {models.length === 0 && <p className="banner banner-error">Could not load models from the provider.</p>}

      <section className="panel" aria-label="Vision test">
        <div className="panel-head">
          <h2>Input</h2>
        </div>
        <div className="panel-body">
          <label className="eyebrow" htmlFor="vision-image">Image</label>
          <input
            id="vision-image"
            className="input"
            type="file"
            accept="image/*"
            onChange={(e) => pick(e.target.files?.[0] ?? null)}
          />
          {preview && (
            <img
              src={preview}
              alt="Selected"
              style={{ display: "block", maxWidth: "100%", maxHeight: 320, marginTop: 10, borderRadius: 8, border: "1px solid var(--faint)" }}
            />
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
            <button type="button" className="btn btn-primary" onClick={run} disabled={!file || !model || busy}>
              {busy ? "Running…" : "Run"}
            </button>
          </div>

          {error && <p className="banner banner-error" role="alert">{error}</p>}
        </div>
      </section>

      {text && (
        <section className="panel" aria-label="Output">
          <div className="panel-head">
            <h2>Output</h2>
          </div>
          <div className="panel-body">
            <pre style={{ margin: 0, whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: 13 }}>{text}</pre>
          </div>
        </section>
      )}
    </div>
  );
}
