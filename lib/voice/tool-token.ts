import { timingSafeEqual } from "node:crypto";

export function tokenMatches(expected: string | undefined, provided: string): boolean {
  if (!expected || !provided || expected.length !== provided.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
}
