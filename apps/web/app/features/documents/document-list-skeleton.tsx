import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** The list's pending frame: the same header and row geometry, with bones for content. */
export function DocumentListSkeleton() {
  return (
    <main aria-busy="true" className="mx-auto flex w-full max-w-300 flex-col gap-5 p-6">
      <header className="flex items-start gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="m-0 text-xl font-semibold tracking-tight">Documents</h1>
          <p className="m-0 text-ui text-muted-foreground">
            Each extracted value is checked against its quote in the document text.
          </p>
        </div>
      </header>
      <div className="h-4.5" />
      <Card variant="list">
        {["first", "second", "third"].map((row) => (
          <div key={row} className="flex h-15 items-center gap-3 px-3.5">
            <span className="size-4 rounded-sm bg-track" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="w-60" />
              <Skeleton className="w-40" />
            </div>
            <Skeleton className="w-24" />
          </div>
        ))}
      </Card>
    </main>
  );
}
