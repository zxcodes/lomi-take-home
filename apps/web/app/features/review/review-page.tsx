import { useSuspenseQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { UploadVersionDialog } from "@/features/documents/upload-version-dialog";

import { ChangeTypeDialog } from "./change-type-dialog";
import { ExtractedWorkspace } from "./extracted-workspace";
import { NotReadyWorkspace } from "./not-ready-workspace";
import { documentDetailQueryOptions } from "./review-queries";
import { WorkspaceMain } from "./workspace-frame";
import { WorkspaceHead } from "./workspace-head";

/** The reviewer screen for one document at one version (`undefined` is the current one). */
export function ReviewPage({
  documentId,
  version,
}: {
  documentId: string;
  version: number | undefined;
}) {
  const detailQuery = useSuspenseQuery(documentDetailQueryOptions(documentId, version));
  const detail = detailQuery.data;
  const navigate = useNavigate();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [typeOpen, setTypeOpen] = useState(false);

  function showVersion(next: number | undefined) {
    void navigate({
      to: "/review/$documentId",
      params: { documentId },
      search: next === undefined || next === detail.currentVersion ? {} : { version: next },
    });
  }

  const extracted = detail.version.status === "extracted" && detail.version.values.length > 0;

  return (
    <WorkspaceMain>
      <WorkspaceHead
        detail={detail}
        onSelectVersion={showVersion}
        onUploadVersion={() => setUploadOpen(true)}
        onChangeType={() => setTypeOpen(true)}
      />
      {extracted ? (
        <ExtractedWorkspace
          // Selection and drafts belong to one version; a new version starts fresh.
          key={detail.version.id}
          detail={detail}
          refreshError={detailQuery.isRefetchError ? detailQuery.error : null}
          onRetryRefresh={() => void detailQuery.refetch()}
          onGoToCurrent={() => showVersion(undefined)}
          onChangeType={() => setTypeOpen(true)}
        />
      ) : (
        <NotReadyWorkspace detail={detail} onGoToCurrent={() => showVersion(undefined)} />
      )}
      <UploadVersionDialog
        document={uploadOpen ? detail : null}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => showVersion(undefined)}
      />
      <ChangeTypeDialog
        document={typeOpen ? detail : null}
        onClose={() => setTypeOpen(false)}
        onChanged={() => showVersion(undefined)}
      />
    </WorkspaceMain>
  );
}
