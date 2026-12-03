import { combinedText, listBlocks } from "./blocks";
import { prisma } from "./db";
import { parseTranscript } from "./voice/sessions";

// One source of truth for report extraction and checks: notes plus what the
// clinician actually said in completed intake rooms. Agent questions are not
// evidence and section-room chatter is only included for that room's update.
export async function caseSourceText(caseId: string, includeSessionId?: string): Promise<string> {
  const [blocks, sessions] = await Promise.all([
    listBlocks(caseId),
    prisma.voiceSession.findMany({
      where: {
        caseId,
        OR: [
          { mode: "intake", status: "completed" },
          ...(includeSessionId ? [{ id: includeSessionId }] : []),
        ],
      },
      orderBy: { createdAt: "asc" },
      select: { id: true, mode: true, transcript: true, createdAt: true },
    }),
  ]);

  const voice = sessions
    .map((session) => {
      const turns = parseTranscript(session.transcript)
        .filter((entry) => entry.role === "clinician")
        .map((entry) => entry.text.trim())
        .filter(Boolean);
      if (!turns.length) return "";
      const label = session.mode === "intake" ? "Voice intake" : "Voice section discussion";
      return `--- ${label} ${session.createdAt.toISOString().slice(0, 10)} ---\n${turns.join("\n")}`;
    })
    .filter(Boolean);

  return [combinedText(blocks), ...voice].filter(Boolean).join("\n\n");
}
