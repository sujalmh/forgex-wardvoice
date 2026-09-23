"use client";
import { memo } from "react";

export const RecorderWaves = memo(function RecorderWaves({
  levels,
  active,
}: {
  levels: number[];
  active: boolean;
}) {
  if (!active) return null;
  return (
    <span className="rec-waves" aria-hidden="true" aria-label="Audio level">
      {levels.map((v, i) => {
        // 4px floor when silent, up to 28px when loud; v is 0..1
        const h = 4 + v * 24;
        return (
          <span
            key={i}
            className="rec-wave-bar"
            style={{ height: `${h}px`, opacity: 0.35 + v * 0.65 }}
          />
        );
      })}
    </span>
  );
});
