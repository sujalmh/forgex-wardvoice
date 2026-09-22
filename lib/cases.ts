import { prisma } from "./db";
import { deleteObject } from "./storage";

export function listCases() {
  return prisma.case.findMany({ orderBy: { updatedAt: "desc" }, take: 50 });
}

export function createCase(title?: string) {
  return prisma.case.create({ data: { title: title || "Untitled case" } });
}

export function getCase(id: string) {
  return prisma.case.findUnique({
    include: {
      blocks: { orderBy: [{ position: "asc" }, { createdAt: "asc" }] },
      reports: { orderBy: { createdAt: "desc" }, take: 10 },
    },
    where: { id },
  });
}

export function updateCase(id: string, data: { title?: string; status?: string }) {
  return prisma.case.update({ data: { ...data }, where: { id } });
}

export async function deleteCase(id: string) {
  const blocks = await prisma.block.findMany({ where: { caseId: id }, select: { audioPath: true, imagePath: true } });
  await prisma.case.delete({ where: { id } });
  await Promise.all(
    blocks.flatMap((b) => [
      b.audioPath ? deleteObject("audio", b.audioPath).catch(() => {}) : null,
      b.imagePath ? deleteObject("image", b.imagePath).catch(() => {}) : null,
    ]),
  );
}
