import { normalizeSpeech } from "./echo";

const HARD_STOP = new Set([
  "no",
  "nope",
  "no thanks",
  "no thank you",
  "that s all",
  "thats all",
  "that is all",
  "done",
  "stop",
  "finish",
  "end",
  "end the call",
  "end call",
  "nothing else",
  "i m done",
  "im done",
  "we re done",
  "we are done",
  "goodbye",
  "that s enough",
  "thats enough",
  "finish this section",
  "finish the section",
  "stop now",
  "stop please",
]);

const STOP_PHRASE = /\b(that s all|thats all|that is all|i m done|im done|we re done|we are done|nothing else|goodbye|end the call)\b/;

const ACCEPT = new Set([
  "that s fine",
  "thats fine",
  "that is fine",
  "fine",
  "ok",
  "okay",
  "that s ok",
  "that s okay",
  "leave it",
  "it s fine",
  "its fine",
  "correct",
  "that s correct",
  "right",
  "that s right",
  "no need",
  "not needed",
]);

export function isHardStop(text: string): boolean {
  const normalized = normalizeSpeech(text);
  if (!normalized) return false;
  return HARD_STOP.has(normalized) || STOP_PHRASE.test(normalized);
}

export function isAcceptance(text: string): boolean {
  const normalized = normalizeSpeech(text);
  return normalized !== "" && ACCEPT.has(normalized);
}
