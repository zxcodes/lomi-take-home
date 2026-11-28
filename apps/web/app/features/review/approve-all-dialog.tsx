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
import { Spinner } from "@/components/ui/spinner";
import { DOCUMENTS_KEY } from "@/features/documents/document-queries";
import { approvePendingValues } from "@/server/documents.functions";

/**
 * Confirms approving every pending value that has an extracted value, in one write. Gaps are
 * not included, and the dialog says so: confirming a missing value stays a single decision.
 */
export function ApproveAllDialog({
  open,
  documentId,
  values,
  gaps,
  onClose,
}: {
  open: boolean;
  documentId: string;
  values: number;
  gaps: number;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const approve = useMutation({
    mutationFn: () => approvePendingValues({ data: { documentId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: DOCUMENTS_KEY }),
  });

  function close() {
    approve.reset();
    onClose();
  }

  const noun = values === 1 ? "value" : "values";
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : close())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Approve {values} {noun}
          </DialogTitle>
          <DialogDescription>
            {`Every pending value is approved as extracted. Check the evidence first: a quote found in the text does not prove the value is right.${
              gaps === 0
                ? ""
                : ` ${gaps} ${gaps === 1 ? "gap stays" : "gaps stay"} pending for you to confirm.`
            }`}
          </DialogDescription>
        </DialogHeader>
        {approve.isError ? <FieldError>{approve.error.message}</FieldError> : null}
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              Cancel
            </Button>
          </DialogClose>
          <Button
            disabled={approve.isPending}
            onClick={() => approve.mutate(undefined, { onSuccess: close })}
          >
            {approve.isPending ? <Spinner aria-hidden="true" /> : null}
            Approve {values} {noun}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
