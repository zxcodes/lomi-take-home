import { z } from "zod";

import { DocumentType, FieldValueType, ReviewState, VersionStatus } from "./documents.ts";

// The HTTP contract. Routes parse requests and build responses with these schemas; the UI reads
// the same types. Timestamps are ISO 8601 strings.

/**
 * How a stored version reads. A version that a newer upload replaced before it finished is
 * `superseded`; a document's own status is its current version's, so it is never superseded.
 */
export const StoredVersionStatus = z.enum([...VersionStatus.options, "superseded"]);
export type StoredVersionStatus = z.infer<typeof StoredVersionStatus>;

/**
 * Review counts for one version. Every value is in exactly one of the four states, so they sum
 * to `total`. A carried-over value that the reviewer decides again moves to approved or
 * corrected. `gaps` counts values with no extracted value, whatever their review state.
 */
export const Progress = z.strictObject({
  total: z.number().int().nonnegative(),
  pending: z.number().int().nonnegative(),
  approved: z.number().int().nonnegative(),
  corrected: z.number().int().nonnegative(),
  carriedOver: z.number().int().nonnegative(),
  gaps: z.number().int().nonnegative(),
});
export type Progress = z.infer<typeof Progress>;

/** The current review of a value. A correction lives beside the extracted value. */
export const ReviewView = z.strictObject({
  state: ReviewState,
  correctedValue: z.string().nullable(),
  note: z.string().nullable(),
  /** True when carry-over copied this review from the previous version. */
  carriedOver: z.boolean(),
  reviewedAt: z.string().nullable(),
});
export type ReviewView = z.infer<typeof ReviewView>;

/** The same field in the version this one carried from. */
export const PreviousValueView = z.strictObject({
  version: z.number().int().positive(),
  value: z.string().nullable(),
  quote: z.string().nullable(),
  gapReason: z.string().nullable(),
  review: ReviewView,
});
export type PreviousValueView = z.infer<typeof PreviousValueView>;

export const ValueView = z.strictObject({
  id: z.string(),
  field: z.string(),
  valueType: FieldValueType,
  /** Null for a gap; `gapReason` then says why. */
  value: z.string().nullable(),
  quote: z.string().nullable(),
  /** Where the quote sits in this version's `parsedText`, as UTF-16 offsets. */
  quoteSpan: z.strictObject({ start: z.number().int(), end: z.number().int() }).nullable(),
  gapReason: z.string().nullable(),
  /** What the model quoted when the evidence check dropped its value. */
  rejectedQuote: z.string().nullable(),
  review: ReviewView,
  previous: PreviousValueView.nullable(),
});
export type ValueView = z.infer<typeof ValueView>;

export const VersionSummary = z.strictObject({
  version: z.number().int().positive(),
  status: StoredVersionStatus,
  fileName: z.string(),
  createdAt: z.string(),
});
export type VersionSummary = z.infer<typeof VersionSummary>;

export const VersionDetail = z.strictObject({
  id: z.string(),
  version: z.number().int().positive(),
  /** Only the current version accepts reviews; older ones are read-only. */
  isCurrent: z.boolean(),
  status: StoredVersionStatus,
  failureReason: z.string().nullable(),
  fileName: z.string(),
  /** Null until the worker has parsed the PDF. */
  parsedText: z.string().nullable(),
  carriedFromVersion: z.number().int().positive().nullable(),
  /** Extraction attempts started since the version was last queued. */
  attempts: z.number().int().nonnegative(),
  /** Empty until the version is extracted. In expected-field order. */
  values: z.array(ValueView),
  progress: Progress,
  createdAt: z.string(),
  extractedAt: z.string().nullable(),
});
export type VersionDetail = z.infer<typeof VersionDetail>;

/** One row of `GET /documents`. Status, failure and progress are the current version's. */
export const DocumentSummary = z.strictObject({
  id: z.string(),
  type: DocumentType,
  title: z.string(),
  currentVersion: z.number().int().positive(),
  status: VersionStatus,
  failureReason: z.string().nullable(),
  progress: Progress,
  createdAt: z.string(),
});
export type DocumentSummary = z.infer<typeof DocumentSummary>;

/**
 * `GET /documents/:id`. `version` is the current version unless `?version=N` asks for an older
 * one; the top-level status is always the current version's.
 */
export const DocumentDetail = DocumentSummary.extend({
  versions: z.array(VersionSummary),
  version: VersionDetail,
});
export type DocumentDetail = z.infer<typeof DocumentDetail>;

/** `POST /values/:id/review`. Approving a gap confirms that the document has no such value. */
export const ReviewRequest = z.discriminatedUnion("decision", [
  z.strictObject({
    decision: z.literal("approved"),
    note: z.string().trim().min(1).max(2000).optional(),
  }),
  z.strictObject({
    decision: z.literal("corrected"),
    correctedValue: z.string().trim().min(1).max(2000),
    note: z.string().trim().min(1).max(2000).optional(),
  }),
]);
export type ReviewRequest = z.infer<typeof ReviewRequest>;

/** 202 from an upload, a new version or a retry: the work is queued, not done. */
export const ExtractionAccepted = z.strictObject({
  /** The document id. */
  id: z.string(),
  version: z.number().int().positive(),
  status: z.literal("queued"),
});
export type ExtractionAccepted = z.infer<typeof ExtractionAccepted>;

export const ApiError = z.strictObject({
  error: z.strictObject({
    code: z.enum(["invalid_request", "not_found", "conflict", "internal"]),
    message: z.string(),
  }),
});
export type ApiError = z.infer<typeof ApiError>;
