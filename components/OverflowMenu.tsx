"use client";

export function OverflowMenu({
  items,
  onClose,
}: {
  items: { label: string; action: () => void; danger?: boolean }[];
  onClose: () => void;
}) {
  return (
    <div className="menu-backdrop" onClick={onClose}>
      <div className="menu" onClick={(e) => e.stopPropagation()} role="menu">
        {items.map((it) => (
          <button
            key={it.label}
            type="button"
            className={`menu-item${it.danger ? " menu-item-danger" : ""}`}
            onClick={() => {
              onClose();
              it.action();
            }}
          >
            {it.label}
          </button>
        ))}
      </div>
    </div>
  );
}
