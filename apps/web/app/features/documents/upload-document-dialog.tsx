import { DocumentType } from "@doc-review/protocol/documents";
import { Upload04Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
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
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";

import { DOCUMENT_TYPE_LABEL } from "./document-labels";
import { DOCUMENTS_KEY } from "./document-queries";
import { uploadDocument } from "./upload-request";

export function UploadDocumentDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const upload = useMutation({
    mutationFn: uploadDocument,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: DOCUMENTS_KEY }),
  });

  function changeOpen(next: boolean) {
    if (!next) upload.reset();
    onOpenChange(next);
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    // An empty optional title is not a title: let the server derive one.
    if (form.get("title") === "") form.delete("title");
    upload.mutate(form, { onSuccess: () => changeOpen(false) });
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Upload document</DialogTitle>
            <DialogDescription className="sr-only">
              Upload a PDF. Extraction is queued at once.
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="upload-type">Type</FieldLabel>
            <NativeSelect id="upload-type" name="type" className="w-full" required>
              {DocumentType.options.map((type) => (
                <NativeSelectOption key={type} value={type}>
                  {DOCUMENT_TYPE_LABEL[type]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldDescription>Decides which fields are extracted.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="upload-title">
              Title <span className="font-book text-faint-foreground">optional</span>
            </FieldLabel>
            <Input id="upload-title" name="title" autoComplete="off" />
          </Field>
          <Field>
            <FieldLabel htmlFor="upload-file">PDF</FieldLabel>
            <Input id="upload-file" name="file" type="file" accept="application/pdf" required />
          </Field>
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
              Upload
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
