import type { QuerySql } from "@doc-review/database/client";
import {
  countDocuments,
  getDocument as getDocumentRow,
  getDocumentSummary as getDocumentSummaryRow,
  getVersionDetail,
  getVersionText,
  listDocumentPage,
  listVersionProgress,
  type ListDocumentPageRow,
  listVersions,
  lockDocument,
} from "@doc-review/database/queries/documents";
import {
  approvePendingValues,
  getCurrentVersionForReview,
  getValueDocumentId,
  getValueForReview,
  insertReview,
  listVersionValues,
  type ListVersionValuesRow,
} from "@doc-review/database/queries/reviews";
import { changeDocumentType, retryVersion } from "@doc-review/database/uploads";
import { locateQuote } from "@doc-review/extraction/evidence";
import {
  StoredVersionStatus,
  type ApprovePendingResult,
  type ChangeTypeRequest,
  type DocumentDetail,
  type DocumentList,
  type DocumentListQuery,
  type DocumentSummary,
  type ExtractionAccepted,
  type Progress,
  type ReviewRequest,
  type ReviewView,
  type ValueView,
} from "@doc-review/protocol/api";
import {
  DocumentType,
  FieldValueType,
  ReviewState,
  VersionStatus,
} from "@doc-review/protocol/documents";
import { EXPECTED_FIELDS } from "@doc-review/protocol/expected-fields";
import { z } from "zod";

import { ApiFailure } from "./api-error.server";
import { sql } from "./db.server";
import { enqueueExtraction } from "./queue.server";

// Builds the contract's response objects from Postgres. Database text columns are parsed with
// the protocol's enums here, the boundary where they become typed.

const EMPTY_PROGRESS: Progress = {
  total: 0,
  pending: 0,
  approved: 0,
  corrected: 0,
  carriedOver: 0,
  gaps: 0,
};

async function progressByVersion(
  db: QuerySql,
  versionIds: string[],
): Promise<Map<string, Progress>> {
  const rows = await listVersionProgress(db, { versionIds });
  return new Map(
    rows.map((row) => [
      row.versionId,
      {
        total: row.total,
        pending: row.pending,
        approved: row.approved,
        corrected: row.corrected,
        carriedOver: row.carriedOver,
        gaps: row.gaps,
      },
    ]),
  );
}

// GetDocumentSummary selects the same columns, so its row has the same shape.
function documentSummary(row: ListDocumentPageRow): DocumentSummary {
  return {
    id: row.id,
    type: DocumentType.parse(row.type),
    title: row.title,
    currentVersion: row.version,
    // The current version is never superseded, so this parse also guards that invariant.
    status: VersionStatus.parse(row.status),
    failureReason: row.failureReason,
    fileName: row.fileName,
    attempts: row.attempts,
    progress: {
      total: row.total,
      pending: row.pending,
      approved: row.approved,
      corrected: row.corrected,
      carriedOver: row.carriedOver,
      gaps: row.gaps,
    },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** One page of the list, its total and every bucket's count, filtered and paged in Postgres. */
export async function listDocumentSummaries(query: DocumentListQuery): Promise<DocumentList> {
  const filters = { type: query.type ?? null, q: query.q ?? null };
  // One snapshot, so the items, the total and the counts describe the same moment.
  const { rows, counts } = await sql.begin(
    "isolation level repeatable read read only",
    async (tx) => ({
      rows: await listDocumentPage(tx, {
        ...filters,
        bucket: query.bucket,
        sort: query.sort,
        pageSize: query.pageSize,
        pageOffset: (query.page - 1) * query.pageSize,
      }),
      counts: await countDocuments(tx, filters),
    }),
  );
  // Unreachable: an aggregate without GROUP BY always returns one row.
  if (counts === null) throw new Error("CountDocuments returned no row");
  const byBucket = {
    all: counts.allDocuments,
    review: counts.review,
    progress: counts.progress,
    failed: counts.failed,
    reviewed: counts.reviewed,
  };
  return {
    items: rows.map(documentSummary),
    total: byBucket[query.bucket],
    page: query.page,
    pageSize: query.pageSize,
    counts: byBucket,
  };
}

/** The document with the current version, or version `version` when given. */
export async function getDocumentDetail(
  documentId: string,
  version: number | undefined,
): Promise<DocumentDetail> {
  // One snapshot, so the versions, values and progress agree with each other.
  return sql.begin("isolation level repeatable read read only", (tx) =>
    readDocumentDetail(tx, documentId, version),
  );
}

async function readDocumentDetail(
  db: QuerySql,
  documentId: string,
  version: number | undefined,
): Promise<DocumentDetail> {
  const document = await getDocumentSummaryRow(db, { id: documentId });
  if (document === null) throw new ApiFailure("not_found", `No document ${documentId}.`);
  const versions = await listVersions(db, { documentId });
  const wanted = version ?? document.version;
  const requested = versions.find((row) => row.version === wanted);
  if (requested === undefined) {
    throw new ApiFailure("not_found", `Document ${documentId} has no version ${wanted}.`);
  }
  const detail = await getVersionDetail(db, { id: requested.id });
  // Unreachable: the version was just listed and versions are never deleted.
  if (detail === null) throw new Error(`Version ${requested.id} vanished`);
  const summary = documentSummary(document);
  // The version's own type, not the document's: an older version was extracted under the type
  // it had then.
  const versionType = DocumentType.parse(detail.documentType);
  const [values, progress] = await Promise.all([
    valueViews(db, requested.id, detail.parsedText),
    progressByVersion(db, [requested.id]),
  ]);

  return {
    ...summary,
    versions: versions.map((row) => ({
      version: row.version,
      status: StoredVersionStatus.parse(row.status),
      fileName: row.fileName,
      createdAt: row.createdAt.toISOString(),
    })),
    version: {
      id: detail.id,
      version: detail.version,
      type: versionType,
      isCurrent: detail.version === document.version,
      status: StoredVersionStatus.parse(detail.status),
      failureReason: detail.failureReason,
      fileName: detail.fileName,
      parsedText: detail.parsedText,
      carriedFromVersion: detail.carriedFromVersion,
      attempts: detail.attempts,
      values: inExpectedOrder(versionType, values),
      progress: progress.get(detail.id) ?? EMPTY_PROGRESS,
      createdAt: detail.createdAt.toISOString(),
      extractedAt: detail.extractedAt?.toISOString() ?? null,
    },
  };
}

/** The current version's progress. */
export async function getDocumentProgress(documentId: string): Promise<Progress> {
  const versions = await listVersions(sql, { documentId });
  const current = versions.at(-1);
  if (current === undefined) throw new ApiFailure("not_found", `No document ${documentId}.`);
  const progress = await progressByVersion(sql, [current.id]);
  return progress.get(current.id) ?? EMPTY_PROGRESS;
}

/** Requeues a failed current version and hands it to the worker. */
export async function retryExtraction(documentId: string): Promise<ExtractionAccepted> {
  const queued = await retryVersion(sql, { documentId });
  if (queued === null) {
    const document = await getDocumentRow(sql, { id: documentId });
    if (document === null) throw new ApiFailure("not_found", `No document ${documentId}.`);
    throw new ApiFailure("conflict", "Only a failed current version can be retried.");
  }
  await enqueueExtraction(queued.versionId);
  return { id: documentId, version: queued.version, status: "queued" };
}

/** Queues the current PDF as a new version under another type and hands it to the worker. */
export async function changeType(
  documentId: string,
  request: ChangeTypeRequest,
): Promise<ExtractionAccepted> {
  const result = await changeDocumentType(sql, { documentId, type: request.type });
  if (result.outcome === "not_found") {
    throw new ApiFailure("not_found", `No document ${documentId}.`);
  }
  if (result.outcome === "same_type") {
    throw new ApiFailure("conflict", `The document is already of type ${request.type}.`);
  }
  await enqueueExtraction(result.queued.versionId);
  return { id: documentId, version: result.queued.version, status: "queued" };
}

const ValueId = z.uuid();

/**
 * Appends a review to a value of the document's current, extracted version. Older versions are
 * read-only, and a version still extracting has nothing final to review.
 */
export async function reviewValue(valueId: string, review: ReviewRequest): Promise<ValueView> {
  // Value ids are uuids; anything else cannot name a value, and Postgres would reject the cast.
  if (!ValueId.safeParse(valueId).success) {
    throw new ApiFailure("not_found", `No value ${valueId}.`);
  }
  const versionId = await sql.begin(async (tx) => {
    const owner = await getValueDocumentId(tx, { id: valueId });
    if (owner === null) throw new ApiFailure("not_found", `No value ${valueId}.`);
    // The same lock a new version takes: the value's version cannot stop being current
    // between the check below and the insert.
    await lockDocument(tx, { id: owner.documentId });
    const target = await getValueForReview(tx, { id: valueId });
    if (target === null) throw new ApiFailure("not_found", `No value ${valueId}.`);
    if (!target.isCurrent) {
      throw new ApiFailure(
        "conflict",
        "This value belongs to an older version, which is read-only. Review the current version.",
      );
    }
    if (target.status !== "extracted") {
      throw new ApiFailure("conflict", "Values can be reviewed once extraction has finished.");
    }
    await insertReview(tx, {
      valueId,
      decision: review.decision,
      correctedValue: review.decision === "corrected" ? review.correctedValue : null,
      note: review.note ?? null,
    });
    return target.versionId;
  });
  const text = await getVersionText(sql, { id: versionId });
  const views = await valueViews(sql, versionId, text?.parsedText ?? null);
  const view = views.find((value) => value.id === valueId);
  // Unreachable: the value was just reviewed and values are never deleted.
  if (view === undefined) throw new Error(`Value ${valueId} vanished`);
  return view;
}

/**
 * Approves every pending value of the current version that has an extracted value, in one
 * transaction. Gaps stay pending. Approving nothing is not an error: a second click, or one
 * racing another reviewer, simply finds nothing left.
 */
export async function approvePending(documentId: string): Promise<ApprovePendingResult> {
  return sql.begin(async (tx) => {
    // The same lock a new version takes, so the version approved is still current at commit.
    const document = await lockDocument(tx, { id: documentId });
    if (document === null) throw new ApiFailure("not_found", `No document ${documentId}.`);
    const current = await getCurrentVersionForReview(tx, { documentId });
    if (current === null || current.status !== "extracted") {
      throw new ApiFailure("conflict", "Values can be reviewed once extraction has finished.");
    }
    const approved = await approvePendingValues(tx, { versionId: current.id });
    return { approved: approved.length };
  });
}

async function valueViews(
  db: QuerySql,
  versionId: string,
  parsedText: string | null,
): Promise<ValueView[]> {
  const rows = await listVersionValues(db, { versionId });
  return rows.map((row) => valueView(row, parsedText));
}

function valueView(row: ListVersionValuesRow, parsedText: string | null): ValueView {
  return {
    id: row.id,
    field: row.field,
    valueType: FieldValueType.parse(row.valueType),
    value: row.value,
    quote: row.quote,
    quoteSpan:
      parsedText !== null && row.quote !== null ? locateQuote(parsedText, row.quote) : null,
    gapReason: row.gapReason,
    rejectedQuote: row.rejectedQuote,
    review: reviewView({
      decision: row.reviewDecision,
      correctedValue: row.reviewCorrectedValue,
      note: row.reviewNote,
      carriedFromReviewId: row.reviewCarriedFromReviewId,
      createdAt: row.reviewCreatedAt,
    }),
    previous:
      row.previousVersion === null
        ? null
        : {
            version: row.previousVersion,
            value: row.previousValue,
            quote: row.previousQuote,
            gapReason: row.previousGapReason,
            review: reviewView({
              decision: row.previousReviewDecision,
              correctedValue: row.previousReviewCorrectedValue,
              note: row.previousReviewNote,
              carriedFromReviewId: row.previousReviewCarriedFromReviewId,
              createdAt: row.previousReviewCreatedAt,
            }),
          },
  };
}

type LatestReview = {
  decision: string | null;
  correctedValue: string | null;
  note: string | null;
  carriedFromReviewId: string | null;
  createdAt: Date | null;
};

function reviewView(review: LatestReview): ReviewView {
  if (review.decision === null) {
    return {
      state: "pending",
      correctedValue: null,
      note: null,
      carriedOver: false,
      reviewedAt: null,
    };
  }
  return {
    state: ReviewState.parse(review.decision),
    correctedValue: review.correctedValue,
    note: review.note,
    carriedOver: review.carriedFromReviewId !== null,
    reviewedAt: review.createdAt?.toISOString() ?? null,
  };
}

/** Expected fields first, in the type's order; any other stored field after, by name. */
function inExpectedOrder(type: DocumentType, values: ValueView[]): ValueView[] {
  const order = new Map<string, number>(
    EXPECTED_FIELDS[type].map((field, index) => [field.field, index]),
  );
  const rank = (field: string) => order.get(field) ?? order.size;
  return [...values].sort(
    (left, right) => rank(left.field) - rank(right.field) || left.field.localeCompare(right.field),
  );
}
