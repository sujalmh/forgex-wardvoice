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
    <button type="button" className={`sec-row sec-${status}`} onClick={onOpen} aria-label={`${title}: ${m.text}`}>
      <span className={`sec-dot st-${status}`} aria-hidden="true">{m.icon}</span>
      <span className="sec-top">
        <span className="sec-num">{index + 1}</span>
        <span className="sec-title">{title}</span>
        <span className="sec-chev" aria-hidden="true">›</span>
      </span>
      <span className="sec-preview">{preview}</span>
    </button>
  );
}
