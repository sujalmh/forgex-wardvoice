import { config } from "../config";

export type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } }
  | { type: "input_audio"; input_audio: { data: string; format?: "wav" | "mp3" } };

export type Message = { role: "system" | "user" | "assistant"; content: string | ContentPart[] };

const TIMEOUT_MS = 240_000;

function endpoint(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, "")}${path}`;
}

function isOpenCodeHost(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return host === "opencode.ai" || host.endsWith(".opencode.ai");
  } catch {
    return false;
  }
}

function authHeaders(apiKey: string, baseUrl: string, sessionId: string): Record<string, string> {
  return {
    authorization: `Bearer ${apiKey}`,
    "content-type": "application/json",
    ...(isOpenCodeHost(baseUrl) ? { "x-opencode-session": sessionId } : {}),
  };
}

async function errorMessage(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string; type?: string } };
    return parsed.error?.message ?? parsed.error?.type ?? text.slice(0, 300);
  } catch {
    return text.slice(0, 300) || res.statusText;
  }
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    const res = await fetch(url, init);
    if (res.status < 500) return res;
  } catch {
    // Network failure or timeout: retry once below.
  }
  return fetch(url, init);
}

// Direct call to the configured OpenAI-compatible Chat Completions endpoint.
// Returns the assistant message text; every caller asks for JSON and parses it itself.
export async function chat(opts: {
  model: string;
  messages: Message[];
  sessionId: string;
  apiKey?: string;
  baseUrl?: string;
  json?: boolean;
}): Promise<string> {
  const baseUrl = opts.baseUrl ?? config.llmBaseUrl;
  const apiKey = opts.apiKey ?? config.llmApiKey;
  let res: Response;
  try {
    res = await send(endpoint(baseUrl, "/chat/completions"), {
      method: "POST",
      headers: authHeaders(apiKey, baseUrl, opts.sessionId),
      body: JSON.stringify({
        model: opts.model,
        messages: opts.messages,
        ...(opts.json === false ? {} : { response_format: { type: "json_object" } }),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    throw new Error(`LLM request failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!res.ok) throw new Error(`LLM ${res.status}: ${await errorMessage(res)}`);
  const data = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== "string") throw new Error("LLM returned no message content");
  return content;
}

export async function listModels(opts?: { apiKey?: string; baseUrl?: string }): Promise<string[]> {
  const baseUrl = opts?.baseUrl ?? config.llmBaseUrl;
  const apiKey = opts?.apiKey ?? config.llmApiKey;
  const res = await send(endpoint(baseUrl, "/models"), {
    headers: authHeaders(apiKey, baseUrl, "models"),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`LLM ${res.status}: ${await errorMessage(res)}`);
  const data = (await res.json()) as { data?: { id?: string }[] };
  return (data.data ?? []).map((m) => m.id).filter((id): id is string => Boolean(id)).sort();
}
