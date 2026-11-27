import type { IconSvgElement } from "@hugeicons/react";
import { HugeiconsIcon } from "@hugeicons/react";

// The reviewer frame from DESIGN.md: one full-viewport card split into two equal panes, each
// a column of a 44px head, optional strips, a scrolling body and, on the review pane, a 56px
// foot that holds every action.

export function WorkspaceMain({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-svh flex-col gap-3 px-4 pt-3 pb-4 split:h-svh">{children}</main>
  );
}

export function Split({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden rounded-xl bg-card shadow-panel split:grid-cols-2">
      {children}
    </div>
  );
}

export function DocumentPane({ children }: { children: React.ReactNode }) {
  return (
    <section aria-label="Document text" className="flex min-h-0 min-w-0 flex-col bg-surface-sunken">
      {children}
    </section>
  );
}

export function ReviewPane({ children }: { children: React.ReactNode }) {
  return (
    <section
      aria-label="Review"
      className="flex min-h-0 min-w-0 flex-col border-t border-border split:border-t-0 split:border-l"
    >
      {children}
    </section>
  );
}

export function PaneHead({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-11 min-w-0 shrink-0 items-center gap-2.5 border-b border-border px-4">
      {children}
    </div>
  );
}

const STRIP_ICON_CLASS = {
  info: "size-4 shrink-0 text-info",
  warning: "size-4 shrink-0 text-warning",
  danger: "size-4 shrink-0 text-danger",
  pending: "size-4 shrink-0 text-pending",
} as const;

/** A one-line notice under a pane head: read-only, missing passage, superseded. */
export function PaneStrip({
  icon,
  tone,
  children,
}: {
  icon: IconSvgElement;
  tone: keyof typeof STRIP_ICON_CLASS;
  children: React.ReactNode;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2 text-ui text-muted-foreground"
    >
      <HugeiconsIcon
        icon={icon}
        strokeWidth={1.75}
        aria-hidden="true"
        className={STRIP_ICON_CLASS[tone]}
      />
      <span className="min-w-0 flex-1">{children}</span>
    </div>
  );
}

export function PaneFoot({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-14 min-w-0 shrink-0 items-center gap-2 border-t border-border px-4">
      {children}
    </div>
  );
}
