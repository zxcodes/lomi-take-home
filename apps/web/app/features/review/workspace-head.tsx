import type { DocumentDetail } from "@doc-review/protocol/api";
import { ArrowDown01Icon, ArrowLeft01Icon, Upload04Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "@tanstack/react-router";

import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DOCUMENT_TYPE_LABEL } from "@/features/documents/document-labels";
import { VersionStatusBadge } from "@/features/documents/version-status-badge";
import { useShortcut } from "@/lib/use-shortcut";

/**
 * Breadcrumb, title, type, the viewed version's status, the version switcher, upload. The
 * version's file name is in the text pane's head, so it is not repeated here.
 */
export function WorkspaceHead({
  detail,
  onSelectVersion,
  onUploadVersion,
  onChangeType,
}: {
  detail: DocumentDetail;
  onSelectVersion: (version: number) => void;
  onUploadVersion: () => void;
  onChangeType: () => void;
}) {
  const viewed = detail.version;
  useShortcut("u", onUploadVersion);
  return (
    <div className="flex min-h-8 min-w-0 flex-wrap items-center gap-3">
      <Link
        to="/"
        className="inline-flex shrink-0 items-center gap-1 rounded-sm text-ui text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
      >
        <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={1.75} className="size-4" />
        Documents
      </Link>
      <span aria-hidden="true" className="text-faint-foreground">
        /
      </span>
      <h1 className="m-0 min-w-0 truncate text-title font-semibold" title={detail.title}>
        {detail.title}
      </h1>
      {viewed.isCurrent ? (
        <Badge asChild variant="outline">
          <button type="button" title="Change type" onClick={onChangeType}>
            {DOCUMENT_TYPE_LABEL[viewed.type]}
            <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={1.75} />
          </button>
        </Badge>
      ) : (
        <Badge variant="outline">{DOCUMENT_TYPE_LABEL[viewed.type]}</Badge>
      )}
      <VersionStatusBadge status={viewed.status} />
      <span className="flex-1" />
      {detail.versions.length < 2 ? (
        <Badge variant="outline">v{viewed.version}</Badge>
      ) : (
        <Tabs
          value={String(viewed.version)}
          onValueChange={(next) => onSelectVersion(Number(next))}
          className="max-w-full min-w-0 overflow-x-auto"
        >
          <TabsList size="sm" aria-label="Version">
            {detail.versions.map((summary) => (
              <TabsTrigger key={summary.version} value={String(summary.version)}>
                v{summary.version}
                {summary.version === detail.currentVersion ? (
                  <span className="text-xs text-faint-foreground">current</span>
                ) : null}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}
      <ThemeToggle />
      <Button variant="outline" size="sm" onClick={onUploadVersion}>
        <HugeiconsIcon icon={Upload04Icon} strokeWidth={1.75} />
        Upload new version <Kbd>U</Kbd>
      </Button>
    </div>
  );
}
