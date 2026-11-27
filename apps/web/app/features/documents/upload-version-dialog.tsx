import type { DocumentSummary, ExtractionAccepted } from "@doc-review/protocol/api";
import { Alert02Icon, Upload04Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { Alert, AlertContent, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

import { DOCUMENT_TYPE_LABEL } from "./document-labels";
import { DOCUMENTS_KEY, isExtractionRunning } from "./document-queries";
import { uploadDocumentVersion } from "./upload-request";

/**
 * Uploads the next version of a document. `document` is null while closed; the dialog
 * reads the current version and status from it, so the supersede warning is always current.
 */
export function UploadVersionDialog({
  document,
  onClose,
  onUploaded,
}: {
  document: DocumentSummary | null;
  onClose: () => void;
  onUploaded?: (accepted: ExtractionAccepted) => void;
}) {
  const queryClient = useQueryClient();
  const upload = useMutation({
    mutationFn: (form: FormData) => {
      if (document === null) throw new Error("No document is selected.");
      return uploadDocumentVersion(document.id, form);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: DOCUMENTS_KEY }),
  });

  function close() {
    upload.reset();
    onClose();
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    upload.mutate(new FormData(event.currentTarget), {
      onSuccess: (accepted) => {
        close();
        onUploaded?.(accepted);
      },
    });
  }

  const current = document?.currentVersion ?? 0;
  const next = current + 1;

  return (
    <Dialog open={document !== null} onOpenChange={(open) => (open ? undefined : close())}>
      <DialogContent>
        {document === null ? null : (
          <form onSubmit={submit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Upload new version</DialogTitle>
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-strong">{document.title}</span>
                <DialogDescription>
                  {`${DOCUMENT_TYPE_LABEL[document.type]} · current v${current} · this upload becomes v${next}`}
                </DialogDescription>
              </div>
            </DialogHeader>
            <Field>
              <FieldLabel htmlFor="version-file">PDF</FieldLabel>
              <Input id="version-file" name="file" type="file" accept="application/pdf" required />
              {isExtractionRunning(document.status) ? null : (
                <FieldDescription>
                  Reviews carry over where the v{current} quote is still in the new text and the
                  value is equal. Everything else goes back to pending, shown beside its v{current}{" "}
                  value.
                </FieldDescription>
              )}
            </Field>
            {isExtractionRunning(document.status) ? (
              <Alert tone="warning">
                <HugeiconsIcon icon={Alert02Icon} strokeWidth={1.75} />
                <AlertContent>
                  <AlertTitle>
                    v{current} is still {document.status}
                  </AlertTitle>
                  <AlertDescription>
                    Uploading supersedes it: v{next} becomes current and is queued at once, and the
                    v{current} attempt is cancelled.
                  </AlertDescription>
                </AlertContent>
              </Alert>
            ) : null}
            {upload.isError ? <FieldError>{upload.error.message}</FieldError> : null}
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </DialogClose>
              <Button type="submit" disabled={upload.isPending}>
                {upload.isPending ? (
                  <Spinner aria-hidden="true" />
                ) : (
                  <HugeiconsIcon icon={Upload04Icon} strokeWidth={1.75} />
                )}
                Upload v{next}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
