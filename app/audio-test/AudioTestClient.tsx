"use client";
import { useEffect, useState } from "react";
import { Elapsed } from "@/components/RunStatus";

export function AudioTestClient({ models }: { models: string[] }) {
  const [model, setModel] = useState(models[0] ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [runStarted, setRunStarted] = useState(0);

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
      fd.append("audio", file);
      fd.append("model", model);
      const res = await fetch("/api/audio-test", { method: "POST", body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Audio test failed");
      setText(json.text ?? "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Audio test failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container">
      <h1>Audio model test</h1>
      <p className="muted">
        Upload a wav, mp3, ogg, m4a, or flac clip, pick a mimo model, and view its structured transcription (full text plus per-speaker
        segments). This calls the live model and uses credits.
      </p>

      {models.length === 0 && <p className="banner banner-error">Could not load models from the provider.</p>}

      <section className="panel" aria-label="Audio test">
        <div className="panel-head">
          <h2>Input</h2>
        </div>
        <div className="panel-body">
          <label className="eyebrow" htmlFor="audio-file">Audio (wav, mp3, ogg, m4a, flac)</label>
          <input
            id="audio-file"
            className="input"
            type="file"
            accept=".wav,.mp3,.ogg,.m4a,.mp4,.flac,audio/wav,audio/mpeg,audio/ogg,audio/mp4,audio/flac"
            onChange={(e) => pick(e.target.files?.[0] ?? null)}
          />
          {preview && (
            <audio controls preload="metadata" src={preview} style={{ display: "block", width: "100%", marginTop: 10 }} />
          )}

          <label className="eyebrow" htmlFor="audio-model" style={{ display: "block", marginTop: 14 }}>Model</label>
          <select id="audio-model" className="select" value={model} onChange={(e) => setModel(e.target.value)}>
            {models.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>

          <div style={{ marginTop: 14 }}>
            <button type="button" className="btn btn-primary" onClick={run} disabled={!file || !model || busy}>
              {busy ? "Running…" : "Run"}
            </button>
            {busy && (
              <p className="run-line" role="status">
                <span className="spin" aria-hidden="true" />
                <span>Transcribing audio</span>
                <Elapsed since={runStarted} />
              </p>
            )}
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
