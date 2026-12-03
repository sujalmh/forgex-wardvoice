"use client";
import { ChevronRightIcon } from "@/components/icons";

export type RowStatus = "approved" | "needs" | "todo";

const META: Record<RowStatus, { text: string; cls: string }> = {
  approved: { text: "Reviewed", cls: "st-approved" },
  needs: { text: "Needs review", cls: "st-needs" },
  todo: { text: "Not reviewed", cls: "st-todo" },
};

export function SectionRow({
  index,
  title,
  preview,
  status,
  onOpen,
}: {
  index: number;
  title: string;
  preview: string;
  status: RowStatus;
  onOpen: () => void;
}) {
  const m = META[status];
  const rowCls = status === "approved" ? "status-approved" : status === "needs" ? "status-needs" : "status-todo";
  return (
    <button type="button" className={`sec-row ${rowCls}`} onClick={onOpen} aria-label={`${title} — ${m.text}`}>
      <span className="sec-num" aria-hidden="true">{index + 1}</span>
      <span className="sec-main">
        <span className="sec-title">{title}</span>
        <span className="sec-preview">{preview}</span>
      </span>
      <span className={`sec-status ${m.cls}`}>
        <span className="dot" aria-hidden="true" />
        {m.text}
      </span>
      <ChevronRightIcon className="sec-chev" />
    </button>
  );
}
