import { prisma } from "./db";

export function createReport(caseId: string, templateId: string, templateVersion: number, data: unknown, approvals: unknown = {}) {
  return prisma.report.create({ data: { caseId, templateId, templateVersion, data: data as object, approvals: approvals as object } });
}

export function getReport(id: string) {
  return prisma.report.findUnique({ where: { id } });
}

export function latestReport(caseId: string) {
  return prisma.report.findFirst({ orderBy: { createdAt: "desc" }, where: { caseId } });
}
