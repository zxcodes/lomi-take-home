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
  /** The type this version is extracted under; its values are that type's fields. */
  type: DocumentType,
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

/**
 * One row of `GET /documents`. Status, failure, file name, attempts and progress are the current
 * version's.
 */
export const DocumentSummary = z.strictObject({
  id: z.string(),
  type: DocumentType,
  title: z.string(),
  currentVersion: z.number().int().positive(),
  status: VersionStatus,
  failureReason: z.string().nullable(),
  fileName: z.string(),
  /** Extraction attempts started since the current version was last queued. */
  attempts: z.number().int().nonnegative(),
  progress: Progress,
  createdAt: z.string(),
  /** The latest of the current version's upload, requeue, extraction and review. */
  updatedAt: z.string(),
});
export type DocumentSummary = z.infer<typeof DocumentSummary>;

/**
 * The list's tabs, by the current version: `progress` is queued or extracting, `review` is
 * extracted with a pending value, `reviewed` is extracted with none.
 */
export const DocumentBucket = z.enum(["all", "review", "progress", "failed", "reviewed"]);
export type DocumentBucket = z.infer<typeof DocumentBucket>;

export const DocumentSort = z.enum(["updated", "title", "pending"]);
export type DocumentSort = z.infer<typeof DocumentSort>;

/** A whole number, given as a number or, from a query string, as its digits. */
const WholeNumber = z.union([z.number(), z.string().regex(/^\d+$/).transform(Number)]);

/**
 * `GET /documents` query parameters, also the `listDocuments` input. Query-string values arrive
 * as strings; a malformed or unknown parameter is rejected, not defaulted.
 */
export const DocumentListQuery = z.strictObject({
  bucket: DocumentBucket.default("all"),
  type: DocumentType.optional(),
  /** Case-insensitive substring of the title or the current file name. Blank means none. */
  q: z
    .string()
    .trim()
    .max(200)
    .transform((value) => (value === "" ? undefined : value))
    .optional(),
  /** `updated`: most recently changed first; `title`: A to Z; `pending`: most pending first. */
  sort: DocumentSort.default("updated"),
  /** Capped so the row offset stays a 32-bit integer; any page past the end is empty anyway. */
  page: WholeNumber.pipe(z.number().int().min(1).max(1_000_000)).default(1),
  pageSize: WholeNumber.pipe(z.number().int().min(1).max(100)).default(15),
});
export type DocumentListQuery = z.infer<typeof DocumentListQuery>;

/**
 * `GET /documents`. `total` counts the documents matching bucket, type and `q`; a page past the
 * end has no items but the true total. `counts` holds every bucket under the same type and `q`,
 * whichever bucket is selected.
 */
export const DocumentList = z.strictObject({
  items: z.array(DocumentSummary),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  counts: z.record(DocumentBucket, z.number().int().nonnegative()),
});
export type DocumentList = z.infer<typeof DocumentList>;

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

/**
 * `POST /documents/:id/type`. Re-extracts the current version's PDF under `type` as a new
 * version; older versions keep the type they were extracted under.
 */
export const ChangeTypeRequest = z.strictObject({ type: DocumentType });
export type ChangeTypeRequest = z.infer<typeof ChangeTypeRequest>;

/** `POST /documents/:id/approve`: how many pending values were approved. Gaps are left pending. */
export const ApprovePendingResult = z.strictObject({
  approved: z.number().int().nonnegative(),
});
export type ApprovePendingResult = z.infer<typeof ApprovePendingResult>;

/** 202 from an upload, a new version, a type change or a retry: the work is queued, not done. */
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
