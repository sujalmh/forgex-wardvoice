import { prisma } from "./db";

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
