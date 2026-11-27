import { useMutation, useQueryClient } from "@tanstack/react-query";

import { retryExtraction } from "@/server/documents.functions";

import { DOCUMENTS_KEY } from "./document-queries";

/** Requeues a failed current version. The mutation owns progress and error. */
export function useRetryExtraction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (documentId: string) => retryExtraction({ data: { documentId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: DOCUMENTS_KEY }),
  });
}
