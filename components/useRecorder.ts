"use client";
import { useEffect, useRef, useState } from "react";

// Shared mic recorder: records via MediaRecorder, delivers a File on stop.
export function useRecorder(onFile: (f: File) => void) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cbRef = useRef(onFile);
  cbRef.current = onFile;

  useEffect(
    () => () => {
      if (tickRef.current) clearInterval(tickRef.current);
      const r = recRef.current;
      if (r && r.state !== "inactive") {
        r.onstop = null;
        r.stop();
      }
    },
    []
  );

  async function toggle() {
    if (recording) {
      if (tickRef.current) clearInterval(tickRef.current);
      setRecording(false);
      if (recRef.current?.state !== "inactive") recRef.current?.stop();
      recRef.current = null;
      return;
    }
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
      rec.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" });
        if (blob.size) cbRef.current(new File([blob], `dictation-${Date.now()}.webm`, { type: blob.type }));
      };
      recRef.current = rec;
      rec.start();
      setSeconds(0);
      setRecording(true);
      tickRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Mic failed. Type or upload audio instead.");
    }
  }

  return { recording, seconds, error, setError, toggle };
}
