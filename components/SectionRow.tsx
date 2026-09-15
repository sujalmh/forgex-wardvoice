"use client";

export type RowStatus = "approved" | "needs" | "todo";

const META: Record<RowStatus, { icon: string; text: string }> = {
  approved: { icon: "✓", text: "Approved" },
  needs: { icon: "!", text: "Needs review" },
  todo: { icon: "○", text: "Not reviewed" },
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
  return (
    <button type="button" className={`sec-row sec-${status}`} onClick={onOpen}>
      <span className="sec-num">{index + 1}</span>
      <span className="sec-main">
        <span className="sec-title">{title}</span>
        <span className="sec-preview">{preview}</span>
      </span>
      <span className={`sec-status st-${status}`}>
        <span className="st-ic">{m.icon}</span>
        {m.text}
      </span>
      <span className="sec-chev">›</span>
    </button>
  );
}
