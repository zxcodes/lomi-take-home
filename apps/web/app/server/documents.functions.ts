import { ChangeTypeRequest, DocumentListQuery, ReviewRequest } from "@doc-review/protocol/api";
import { notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { ApiFailure } from "./api-error.server";
import {
  approvePending,
  changeType,
  getDocumentDetail,
  listDocumentSummaries,
  retryExtraction as retryCurrentVersion,
  reviewValue as appendReview,
} from "./documents.server";

// The UI's entry points. Each runs on the server; the client bundle keeps only an RPC stub, so
// the server-only imports above never reach the browser.

export const listDocuments = createServerFn({ method: "GET" })
  .validator(DocumentListQuery)
  .handler(({ data }) => listDocumentSummaries(data));

export const getDocument = createServerFn({ method: "GET" })
  .validator(
    z.strictObject({
      documentId: z.string().min(1),
      version: z.number().int().positive().optional(),
    }),
  )
  .handler(async ({ data }) => {
    try {
      return await getDocumentDetail(data.documentId, data.version);
    } catch (error) {
      if (error instanceof ApiFailure && error.code === "not_found") throw notFound();
      throw error;
    }
  });

export const reviewValue = createServerFn({ method: "POST" })
  .validator(z.strictObject({ valueId: z.string().min(1), review: ReviewRequest }))
  .handler(({ data }) => appendReview(data.valueId, data.review));

export const retryExtraction = createServerFn({ method: "POST" })
  .validator(z.strictObject({ documentId: z.string().min(1) }))
  .handler(({ data }) => retryCurrentVersion(data.documentId));

export const changeDocumentType = createServerFn({ method: "POST" })
  .validator(ChangeTypeRequest.extend({ documentId: z.string().min(1) }))
  .handler(({ data }) => changeType(data.documentId, { type: data.type }));

export const approvePendingValues = createServerFn({ method: "POST" })
  .validator(z.strictObject({ documentId: z.string().min(1) }))
  .handler(({ data }) => approvePending(data.documentId));
