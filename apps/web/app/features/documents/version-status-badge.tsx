import type { StoredVersionStatus } from "@doc-review/protocol/api";
import { AlertCircleIcon, CheckmarkCircle02Icon, Layers01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";

/** A version's extraction status: glyph and word, toned per DESIGN.md. */
export function VersionStatusBadge({ status }: { status: StoredVersionStatus }) {
  switch (status) {
    case "queued":
      return (
        <Badge tone="pending">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          Queued
        </Badge>
      );
    case "extracting":
      return (
        <Badge tone="working">
          <Spinner aria-hidden="true" />
          Extracting
        </Badge>
      );
    case "extracted":
      return (
        <Badge tone="success">
          <HugeiconsIcon icon={CheckmarkCircle02Icon} strokeWidth={1.75} />
          Extracted
        </Badge>
      );
    case "failed":
      return (
        <Badge tone="danger">
          <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={1.75} />
          Failed
        </Badge>
      );
    case "superseded":
      return (
        <Badge tone="pending">
          <HugeiconsIcon icon={Layers01Icon} strokeWidth={1.75} />
          Superseded
        </Badge>
      );
  }
}
