// Vercel Functions reject request bodies over 4.5 MB before the route runs
// (413 FUNCTION_PAYLOAD_TOO_LARGE), so the app caps uploads below that to
// return a readable error instead of a plain-text edge rejection.
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

export function tooLargeMessage(kind: "Audio" | "Image"): string {
  return `${kind} is too large. Keep uploads under ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`;
}
