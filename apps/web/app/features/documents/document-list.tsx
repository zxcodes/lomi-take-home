import type { DocumentSummary } from "@doc-review/protocol/api";
import { File02Icon, Upload04Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";

import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

import { documentListQueryOptions, isExtractionRunning } from "./document-queries";
import { DocumentRow } from "./document-row";
import { UploadDocumentDialog } from "./upload-document-dialog";
import { UploadVersionDialog } from "./upload-version-dialog";

export function DocumentListPage() {
  const { data: documents } = useSuspenseQuery(documentListQueryOptions());
  const [uploadOpen, setUploadOpen] = useState(false);
  // An id, not the row: the dialog reads the live row so its status warning stays current.
  const [versionTargetId, setVersionTargetId] = useState<string | null>(null);
  const versionTarget = documents.find((document) => document.id === versionTargetId) ?? null;

  return (
    <main className="mx-auto flex w-full max-w-300 flex-col gap-5 p-6">
      <header className="flex items-start gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="m-0 text-xl font-semibold tracking-tight">Documents</h1>
          <p className="m-0 text-ui text-muted-foreground">
            Each extracted value is checked against its quote in the document text.
          </p>
        </div>
        <ThemeToggle />
        <Button onClick={() => setUploadOpen(true)}>
          <HugeiconsIcon icon={Upload04Icon} strokeWidth={1.75} />
          Upload document
        </Button>
      </header>
      {documents.length === 0 ? (
        <Card className="min-h-90">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <HugeiconsIcon icon={File02Icon} strokeWidth={1.75} />
              </EmptyMedia>
              <EmptyTitle>No documents yet</EmptyTitle>
              <EmptyDescription>
                Upload a PDF and choose its type. Values appear here once extraction finishes.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button onClick={() => setUploadOpen(true)}>
                <HugeiconsIcon icon={Upload04Icon} strokeWidth={1.75} />
                Upload document
              </Button>
            </EmptyContent>
          </Empty>
        </Card>
      ) : (
        <>
          <ListSummary documents={documents} />
          <Card variant="list">
            {documents.map((document) => (
              <DocumentRow
                key={document.id}
                document={document}
                onUploadVersion={setVersionTargetId}
              />
            ))}
          </Card>
        </>
      )}
      <UploadDocumentDialog open={uploadOpen} onOpenChange={setUploadOpen} />
      <UploadVersionDialog document={versionTarget} onClose={() => setVersionTargetId(null)} />
    </main>
  );
}

function ListSummary({ documents }: { documents: readonly DocumentSummary[] }) {
  const pending = documents.reduce((sum, document) => sum + document.progress.pending, 0);
  const failed = documents.filter((document) => document.status === "failed").length;
  const running = documents.filter((document) => isExtractionRunning(document.status)).length;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-ui text-muted-foreground tabular-nums">
      <span>
        <span className="font-strong text-foreground">{pending}</span> values pending review
      </span>
      <span className={failed > 0 ? "font-strong text-danger" : undefined}>{failed} failed</span>
      <span>{running} queued or extracting</span>
      <span className="flex-1" />
      <span>
        {documents.length} {documents.length === 1 ? "document" : "documents"}
      </span>
    </div>
  );
}
