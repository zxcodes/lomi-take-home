import type { Progress } from "@doc-review/protocol/api";

const WIDTH = 88;
const GAP = 1;

const SEGMENTS = [
  { key: "approved", className: "fill-success" },
  { key: "corrected", className: "fill-ready" },
  { key: "carriedOver", className: "fill-info" },
] as const;

/**
 * One 88×6 bar (72×6 at `sm`, in table rows) with a segment per decided state; the undecided
 * remainder stays track. Drawn as SVG so the proportions are attributes, not inline styles.
 */
export function ProgressMeter({
  progress,
  size = "default",
}: {
  progress: Progress;
  size?: "default" | "sm";
}) {
  const reviewed = progress.total - progress.pending;
  const widths = SEGMENTS.map((segment) =>
    progress.total === 0 ? 0 : (progress[segment.key] / progress.total) * WIDTH,
  );
  return (
    <svg
      role="img"
      aria-label={`${reviewed} of ${progress.total} reviewed`}
      viewBox={`0 0 ${WIDTH} 6`}
      preserveAspectRatio="none"
      className={
        size === "sm"
          ? "h-1.5 w-18 shrink-0 overflow-hidden rounded-full bg-track shadow-track"
          : "h-1.5 w-22 shrink-0 overflow-hidden rounded-full bg-track shadow-track"
      }
    >
      {SEGMENTS.map((segment, index) => {
        const width = widths[index] ?? 0;
        if (width === 0) return null;
        const x = widths.slice(0, index).reduce((sum, previous) => sum + previous, 0);
        return (
          <rect
            key={segment.key}
            x={x}
            y={0}
            width={Math.max(0, width - GAP)}
            height={6}
            className={segment.className}
          />
        );
      })}
    </svg>
  );
}
