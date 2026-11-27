import type { Progress } from "@doc-review/protocol/api";

/** `2 pending · 2 approved · 1 corrected · 0 carried over`, with gaps when there are any. */
export function ProgressSummary({ progress }: { progress: Progress }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1 text-ui text-muted-foreground tabular-nums">
      <span className={progress.pending > 0 ? "font-strong text-foreground" : undefined}>
        {progress.pending} pending
      </span>
      <Separator />
      <span>{progress.approved} approved</span>
      <Separator />
      <span>{progress.corrected} corrected</span>
      <Separator />
      <span>{progress.carriedOver} carried over</span>
      {progress.gaps > 0 ? (
        <>
          <Separator />
          <span className="text-warning">
            {progress.gaps} {progress.gaps === 1 ? "gap" : "gaps"}
          </span>
        </>
      ) : null}
    </span>
  );
}

function Separator() {
  return (
    <span aria-hidden="true" className="text-faint-foreground">
      ·
    </span>
  );
}
