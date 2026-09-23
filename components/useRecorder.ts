"use client";
import { useEffect, useRef, useState } from "react";
import { toTranscribableFile } from "./audioToWav";

// Shared mic recorder: records via MediaRecorder, delivers a File on submit.
// While recording: pause + stop. While paused: resume + submit.
// After stop: retry (discard + record again) + submit.
export function useRecorder(onFile: (f: File) => void) {
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [level, setLevel] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(20).fill(0));
  const recRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const pendingRef = useRef<File | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const rafRef = useRef<number | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const cbRef = useRef(onFile);
  const lastLevelsAt = useRef(0);
  useEffect(() => {
    cbRef.current = onFile;
  }, [onFile]);

  function stopTick() {
    if (tickRef.current) clearInterval(tickRef.current);
    tickRef.current = null;
  }

  function startTick() {
    stopTick();
    tickRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
  }

  function stopTracks() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }

  function stopAnalyser() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (ctxRef.current) {
      try {
        ctxRef.current.close();
      } catch {}
      ctxRef.current = null;
    }
    analyserRef.current = null;
    setLevel(0);
    setLevels(Array(20).fill(0));
  }

  function startAnalyser(stream: MediaStream) {
    try {
      const AC =
        (window as unknown as { AudioContext: typeof AudioContext }).AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.7;
      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);
      ctxRef.current = ctx;
      analyserRef.current = analyser;
      const data = new Uint8Array(analyser.frequencyBinCount);
      const barCount = 20;
      const binsPerBar = Math.max(1, Math.floor(data.length / barCount));
      const tick = () => {
        const an = analyserRef.current;
        if (!an) return;
        an.getByteFrequencyData(data);
        // Throttle level state to ~10fps; RAF alone would re-render the whole
        // case page 60x/sec while recording.
        const now = Date.now();
        if (now - lastLevelsAt.current >= 100) {
          lastLevelsAt.current = now;
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          const avg = sum / data.length / 255;
          setLevel(avg);
          const next: number[] = [];
          for (let i = 0; i < barCount; i++) {
            let s = 0;
            const start = i * binsPerBar;
            const end = Math.min(start + binsPerBar, data.length);
            for (let j = start; j < end; j++) s += data[j];
            const a = s / (end - start) / 255;
            next.push(Math.pow(a, 0.85));
          }
          setLevels(next);
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      tick();
    } catch {}
  }

  useEffect(
    () => () => {
      stopTick();
      stopAnalyser();
      const r = recRef.current;
      recRef.current = null;
      if (r && r.state !== "inactive") {
        r.onstop = null;
        r.stop();
      }
      stopTracks();
    },
    []
  );

  async function start() {
    setError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        throw new Error("Mic not supported in this browser. Type or upload audio instead.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime =
        ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      pendingRef.current = null;
      rec.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data);
      recRef.current = rec;
      streamRef.current = stream;
      rec.start();
      setSeconds(0);
      setPaused(false);
      setStopped(false);
      setRecording(true);
      startTick();
      stopAnalyser();
      startAnalyser(stream);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Mic failed. Type or upload audio instead.");
    }
  }

  function pause() {
    if (recRef.current?.state === "recording") {
      recRef.current.pause();
      setPaused(true);
      stopTick();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      if (ctxRef.current?.state === "running") ctxRef.current.suspend().catch(() => {});
      setLevel(0);
      setLevels(Array(20).fill(0));
    }
  }

  function resume() {
    if (recRef.current?.state === "paused") {
      recRef.current.resume();
      setPaused(false);
      startTick();
      if (ctxRef.current?.state === "suspended") {
        ctxRef.current.resume().catch(() => {});
      }
      // restart analyser loop if it was stopped on pause
      if (analyserRef.current && !rafRef.current) {
        const an = analyserRef.current;
        const data = new Uint8Array(an.frequencyBinCount);
        const barCount = 20;
        const binsPerBar = Math.max(1, Math.floor(data.length / barCount));
        const tick = () => {
          const cur = analyserRef.current;
          if (!cur) return;
          cur.getByteFrequencyData(data);
          const now = Date.now();
          if (now - lastLevelsAt.current >= 100) {
            lastLevelsAt.current = now;
            let sum = 0;
            for (let i = 0; i < data.length; i++) sum += data[i];
            setLevel(sum / data.length / 255);
            const next: number[] = [];
            for (let i = 0; i < barCount; i++) {
              let s = 0;
              const start = i * binsPerBar;
              const end = Math.min(start + binsPerBar, data.length);
              for (let j = start; j < end; j++) s += data[j];
              next.push(Math.pow(s / (end - start) / 255, 0.85));
            }
            setLevels(next);
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        tick();
      }
    }
  }

  function finish(deliver: boolean) {
    stopTick();
    stopAnalyser();
    setRecording(false);
    setPaused(false);
    const r = recRef.current;
    recRef.current = null;
    if (!r || r.state === "inactive") {
      stopTracks();
      return;
    }
    const chunks = chunksRef.current;
    const type = r.mimeType || "audio/webm";
    const ext = type.includes("mp4") ? ".mp4" : type.includes("ogg") ? ".ogg" : ".webm";
    r.onstop = () => {
      stopTracks();
      const blob = new Blob(chunks, { type });
      if (!blob.size) return;
      // webm takes are converted to wav in the browser; supported takes pass through.
      void toTranscribableFile(blob, `dictation-${Date.now()}${ext}`)
        .then((file) => {
          if (deliver) {
            cbRef.current(file);
          } else {
            pendingRef.current = file;
            setStopped(true);
          }
        })
        .catch((e) => setError(e instanceof Error ? e.message : "Mic take could not be prepared. Retry or type instead."));
    };
    r.stop();
  }

  // Stop: park the take for review (retry / submit).
  function stop() {
    finish(false);
  }

  // Submit: deliver the recording (parked take, or live/paused take directly).
  function submit() {
    const pending = pendingRef.current;
    pendingRef.current = null;
    if (pending) {
      setStopped(false);
      cbRef.current(pending);
      return;
    }
    if (recording) finish(true);
  }

  // Retry: discard the parked take and record again.
  async function retry() {
    pendingRef.current = null;
    setStopped(false);
    stopAnalyser();
    await start();
  }

  return { recording, paused, stopped, seconds, level, levels, error, setError, start, pause, resume, stop, submit, retry };
}
