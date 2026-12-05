import { config } from "../config";

export async function publicOriginReachable(): Promise<boolean> {
  const base = config.appBaseUrl.replace(/\/+$/, "");
  if (!base) return false;
  try {
    const res = await fetch(`${base}/api/voice/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(4_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
