import { prisma } from "./db";
import { deleteObject } from "./storage";

export function listCases() {
  return prisma.case.findMany({ orderBy: { updatedAt: "desc" }, take: 50 });
}

// Summary for the case-management list: note counts + latest report for progress.
export function listCaseSummaries() {
  return prisma.case.findMany({
    orderBy: { updatedAt: "desc" },
    take: 100,
    include: {
      blocks: { select: { kind: true } },
      reports: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { templateId: true, approvals: true, createdAt: true },
      },
    },
  });
}

export function createCase(title: string | undefined, templateId?: string) {
  return prisma.case.create({ data: { title: title || "Untitled case", ...(templateId ? { templateId } : {}) } });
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

export function updateCase(id: string, data: { title?: string; status?: string; templateId?: string }) {
  return prisma.case.update({ data: { ...data }, where: { id } });
}

export async function caseTemplateId(id: string): Promise<string | null> {
  const c = await prisma.case.findUnique({ where: { id }, select: { templateId: true } });
  return c?.templateId ?? null;
}

export async function isFinalized(id: string): Promise<boolean> {
  const c = await prisma.case.findUnique({ where: { id }, select: { status: true } });
  return c?.status === "finalized";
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
