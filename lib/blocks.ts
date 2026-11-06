import { prisma } from "./db";

export function listBlocks(caseId: string) {
  return prisma.block.findMany({ orderBy: [{ position: "asc" }, { createdAt: "asc" }], where: { caseId } });
}

export async function createBlock(caseId: string, data: { kind: string; title?: string; text?: string; audioPath?: string; imagePath?: string }) {
  if (data.kind !== "text" && data.kind !== "audio" && data.kind !== "image") throw new Error("Invalid block kind");
  const count = await prisma.block.count({ where: { caseId } });
  return prisma.block.create({
    data: {
      caseId,
      kind: data.kind,
      title: (data.title || (data.kind === "audio" ? "Audio note" : data.kind === "image" ? "Image note" : "Note")).slice(0, 200),
      text: (data.text || "").slice(0, 100000),
      audioPath: data.audioPath,
      imagePath: data.imagePath,
      position: count,
    },
  });
}

export function updateBlock(id: string, data: { title?: string; text?: string; position?: number }) {
  const patch: { title?: string; text?: string; position?: number } = {};
  if (typeof data.title === "string") patch.title = data.title.slice(0, 200);
  if (typeof data.text === "string") patch.text = data.text.slice(0, 100000);
  if (typeof data.position === "number") patch.position = Math.trunc(data.position);
  return prisma.block.update({ data: patch, where: { id } });
}

export function deleteBlock(id: string) {
  return prisma.block.delete({ where: { id } });
}

export function getBlock(id: string) {
  return prisma.block.findUnique({ where: { id } });
}

export function combinedText(blocks: { kind: string; title: string; text: string }[]): string {
  return blocks
    .filter((b) => b.text.trim())
    .map((b) => `--- ${b.title} (${b.kind}) ---\n${b.text.trim()}`)
    .join("\n\n");
}

// Keeps one generate/improve request inside the model context budget.
export const MAX_NOTES_CHARS = 60_000;
