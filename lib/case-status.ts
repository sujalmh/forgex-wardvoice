export type CaseStatusMeta = { text: string; cls: string };

// Shared by the home list and case toolbar so the readiness label cannot drift.
export function caseStatusMeta(input: {
  status: string;
  reviewed: number;
  total: number;
  hasReport: boolean;
}): CaseStatusMeta {
  if (input.status === "finalized") return { text: "Finalized", cls: "status-finalized" };
  if (!input.hasReport) return { text: "Draft", cls: "status-draft" };
  if (input.total > 0 && input.reviewed >= input.total) {
    return { text: "Ready to finalize", cls: "status-finalize" };
  }
  return { text: "Ready to review", cls: "status-review" };
}
