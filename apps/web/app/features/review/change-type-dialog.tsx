import type { DocumentDetail } from "@doc-review/protocol/api";
import { DocumentType } from "@doc-review/protocol/documents";
import { EXPECTED_FIELDS } from "@doc-review/protocol/expected-fields";
import { useMutation, useQueryClient } from "@tanstack/react-query";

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
import { FieldError } from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { DOCUMENT_TYPE_LABEL } from "@/features/documents/document-labels";
import { DOCUMENTS_KEY } from "@/features/documents/document-queries";
import { changeDocumentType } from "@/server/documents.functions";

/**
 * Re-extracts the document under another type as its next version. `document` is null while
 * closed. The current type is listed but cannot be chosen, so every submit is a real change.
 */
export function ChangeTypeDialog({
  document,
  onClose,
  onChanged,
}: {
  document: DocumentDetail | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const change = useMutation({
    mutationFn: (form: FormData) => {
      if (document === null) throw new Error("No document is selected.");
      const type = DocumentType.parse(form.get("type"));
      return changeDocumentType({ data: { documentId: document.id, type } });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: DOCUMENTS_KEY }),
  });

  function close() {
    change.reset();
    onClose();
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    change.mutate(new FormData(event.currentTarget), {
      onSuccess: () => {
        close();
        onChanged();
      },
    });
  }

  return (
    <Dialog open={document !== null} onOpenChange={(open) => (open ? undefined : close())}>
      <DialogContent>
        {document === null ? null : (
          <form onSubmit={submit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Change type</DialogTitle>
              <DialogDescription>
                {`${document.version.fileName} is extracted again as a new version, v${document.currentVersion + 1}. v${document.currentVersion} stays readable with its values and reviews.`}
              </DialogDescription>
            </DialogHeader>
            <RadioGroup name="type" required aria-label="Type">
              {DocumentType.options.map((type) => (
                <RadioGroupItem key={type} value={type} disabled={type === document.type}>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span>{DOCUMENT_TYPE_LABEL[type]}</span>
                    <span className="font-mono text-xs tracking-normal text-muted-foreground">
                      {EXPECTED_FIELDS[type].map((expected) => expected.field).join(", ")}
                    </span>
                  </span>
                  {type === document.type ? (
                    <span className="text-xs text-faint-foreground">Current</span>
                  ) : null}
                </RadioGroupItem>
              ))}
            </RadioGroup>
            {change.isError ? <FieldError>{change.error.message}</FieldError> : null}
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </DialogClose>
              <Button type="submit" disabled={change.isPending}>
                {change.isPending ? <Spinner aria-hidden="true" /> : null}
                Change and re-extract
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
