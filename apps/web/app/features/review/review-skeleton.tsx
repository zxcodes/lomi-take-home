import { Skeleton } from "@/components/ui/skeleton";

import {
  DocumentPane,
  PaneFoot,
  PaneHead,
  ReviewPane,
  Split,
  WorkspaceMain,
} from "./workspace-frame";

const ROWS = ["first", "second", "third", "fourth", "fifth"];

/** The review route's pending frame: the same split and row geometry, with bones for content. */
export function ReviewSkeleton() {
  return (
    <WorkspaceMain>
      <div aria-busy="true" className="flex min-h-8 items-center gap-3">
        <Skeleton className="w-20" />
        <Skeleton className="w-64" />
      </div>
      <Split>
        <DocumentPane>
          <PaneHead>
            <span className="text-sm font-strong">Parsed text</span>
          </PaneHead>
          <div className="flex flex-col gap-3 px-4.5 pt-4">
            <Skeleton className="w-72" />
            <Skeleton className="w-48" />
            <Skeleton className="w-60" />
          </div>
        </DocumentPane>
        <ReviewPane>
          <PaneHead>
            <Skeleton className="w-32" />
          </PaneHead>
          <div className="px-2 py-1.5">
            {ROWS.map((row) => (
              <div
                key={row}
                className="grid h-12 grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-2.5 px-2"
              >
                <span className="size-1.5 justify-self-center rounded-full bg-faint-foreground" />
                <span className="flex flex-col gap-1.5">
                  <Skeleton className="w-24" />
                  <Skeleton />
                </span>
                <span />
              </div>
            ))}
          </div>
          <span className="flex-1" />
          <PaneFoot>
            <span />
          </PaneFoot>
        </ReviewPane>
      </Split>
    </WorkspaceMain>
  );
}
