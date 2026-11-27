import type { ReviewRequest } from "@doc-review/protocol/api";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { DOCUMENTS_KEY } from "@/features/documents/document-queries";
import { reviewValue } from "@/server/documents.functions";

type ReviewVariables = { readonly valueId: string; readonly review: ReviewRequest };

/**
 * Records a decision, then refreshes every document query: the value, the version's progress
 * and the list's counts all change. The mutation's error is a failed write; a failed refresh
 * after a successful write shows on the detail query instead.
 */
export function useReviewValue() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (variables: ReviewVariables) => reviewValue({ data: variables }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: DOCUMENTS_KEY }),
  });
}
