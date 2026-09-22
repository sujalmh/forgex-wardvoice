import { prisma } from "./db";
import { getTemplate, DEFAULT_TEMPLATE_ID } from "./templates/registry";

export function createReport(caseId: string, templateId: string, templateVersion: number, data: unknown, approvals: unknown = {}) {
  return prisma.report.create({ data: { caseId, templateId, templateVersion, data: data as object, approvals: approvals as object } });
}

export function getReport(id: string) {
  return prisma.report.findUnique({ where: { id } });
}

export function latestReport(caseId: string) {
  return prisma.report.findFirst({ orderBy: { createdAt: "desc" }, where: { caseId } });
}

// Reviewed/total/% for a report's approvals against its template field count.
export function progressOf(approvals: unknown, templateId: string): { reviewed: number; total: number; pct: number } {
  let total = 0;
  try {
    total = getTemplate(templateId).fields.length;
  } catch {
    total = getTemplate(DEFAULT_TEMPLATE_ID).fields.length;
  }
  const a = (approvals ?? {}) as Record<string, boolean>;
  const reviewed = Math.min(Object.values(a).filter(Boolean).length, total);
  return { reviewed, total, pct: total ? Math.round((reviewed / total) * 100) : 0 };
}
