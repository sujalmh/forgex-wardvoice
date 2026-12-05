// The app is English-only, so language identity is implicit in these comparisons.
export const SPEAK_GUARD_MS = 450;
export const ECHO_WINDOW_MS = 5_000;

export function normalizeSpeech(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isEcho(userText: string, lastAgentText: string, elapsedMs: number): boolean {
  if (!userText.trim() || !lastAgentText.trim() || elapsedMs < 0 || elapsedMs > ECHO_WINDOW_MS) {
    return false;
  }
  const user = normalizeSpeech(userText);
  const agent = normalizeSpeech(lastAgentText);
  if (!user || !agent) return false;
  if (user === agent) return user.length >= 10 || user.split(" ").length >= 2;
  if (user.length > 20 && (agent.includes(user) || user.includes(agent))) return true;

  const userWords = new Set(user.split(" ").filter(Boolean));
  const agentWords = new Set(agent.split(" ").filter(Boolean));
  if (userWords.size < 3 || agentWords.size < 3) return false;
  let overlap = 0;
  for (const word of userWords) if (agentWords.has(word)) overlap++;
  return overlap / (userWords.size + agentWords.size - overlap) >= 0.7;
}

export function shouldMuteForStatus(status: string): boolean {
  return status === "speaking";
}

export function shouldReleaseMicForStatus(status: string): boolean {
  return status === "listening";
}
