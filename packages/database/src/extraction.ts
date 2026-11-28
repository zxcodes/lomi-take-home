import {
  decideCarryOver,
  type PreviousField,
  type Review,
} from "@doc-review/extraction/carry-over";
import type { FieldResult } from "@doc-review/extraction/validation";
import { DocumentType, FieldValueType } from "@doc-review/protocol/documents";
import { z } from "zod";

import type { createPostgresClient, QuerySql } from "./client.ts";
import {
  countAttemptsSinceQueued,
  countRunningAttempts,
  expireLapsedAttemptsOfVersion,
  failVersion,
  finishOwnedAttempt,
  getPreviousExtractedVersion,
  insertAttempt,
  insertCarriedReview,
  insertExtractedValue,
  listCurrentReviewsOfVersion,
  listQueuedVersions,
  listUnfinishedVersions,
  listValuesOfVersion,
  lockVersion,
  lockVersionOfAttempt,
  markVersionExtracted,
  markVersionExtracting,
  requeueVersion,
  tryLockVersion,
} from "./queries/generated/extraction_sql.ts";

// The extraction lifecycle in Postgres. A worker owns a version only while its attempt is
// running with an unexpired lease; every outcome re-checks that in the transaction that writes
// it, after locking the version row (the same lock order as addVersion, so they never deadlock).
// Redis is not consulted: the sweeper recovers anything from these rows alone.

type Sql = ReturnType<typeof createPostgresClient>;

/** Attempts per version since it was last queued; the next failure fails the version. */
export const MAX_EXTRACTION_ATTEMPTS = 3;

const LAPSED_LEASE_ERROR =
  "The worker stopped renewing its lease (it crashed, restarted or lost Postgres).";

/** What an attempt holds while it runs. Every guarded write passes the id and token. */
export type AttemptLease = { readonly attemptId: string; readonly leaseToken: string };

export type Claim = AttemptLease & {
  readonly versionId: string;
  readonly attemptNo: number;
  readonly documentType: DocumentType;
};

export type ClaimResult =
  | { readonly outcome: "claimed"; readonly claim: Claim }
  /** Not queued or extracting: done, failed, superseded or unknown. */
  | { readonly outcome: "finished" }
  /** Another attempt holds a live lease. */
  | { readonly outcome: "busy" }
  /** The attempt limit was reached: the version is now failed. */
  | { readonly outcome: "exhausted" };

/** Whether a version may start an attempt, settling what a lost attempt left behind. */
type Settled = "finished" | "busy" | "exhausted" | "ready";

function exhaustedReason(lastError: string | null): string {
  return `Extraction failed after ${MAX_EXTRACTION_ATTEMPTS} attempts. Last error: ${
    lastError ?? "none recorded"
  }`;
}

// Runs with the version row locked. Expires lapsed attempts, fails a version that used its
// attempts, and puts an extracting version without a live attempt back to queued.
async function settleLocked(tx: QuerySql, versionId: string, status: string): Promise<Settled> {
  if (status !== "queued" && status !== "extracting") return "finished";
  await expireLapsedAttemptsOfVersion(tx, { versionId, error: LAPSED_LEASE_ERROR });
  const running = await countRunningAttempts(tx, { versionId });
  if ((running?.running ?? 0) > 0) return "busy";
  const used = await countAttemptsSinceQueued(tx, { versionId });
  if ((used?.attempts ?? 0) >= MAX_EXTRACTION_ATTEMPTS) {
    await failVersion(tx, { versionId, failureReason: exhaustedReason(used?.lastError ?? null) });
    return "exhausted";
  }
  if (status === "extracting") await requeueVersion(tx, { versionId });
  return "ready";
}

/** Starts an attempt with a fresh lease of `leaseMs`, if the version is free to extract. */
export async function claimVersion(
  sql: Sql,
  versionId: string,
  leaseMs: number,
): Promise<ClaimResult> {
  return sql.begin(async (tx): Promise<ClaimResult> => {
    const version = await lockVersion(tx, { versionId });
    if (version === null) return { outcome: "finished" };
    const settled = await settleLocked(tx, versionId, version.status);
    if (settled !== "ready") return { outcome: settled };
    const attempt = await insertAttempt(tx, {
      versionId,
      leaseToken: crypto.randomUUID(),
      leaseMs,
    });
    // Unreachable: INSERT ... SELECT over an aggregate always yields one row.
    if (attempt === null) throw new Error(`No attempt row inserted for version ${versionId}`);
    await markVersionExtracting(tx, { versionId });
    return {
      outcome: "claimed",
      claim: {
        versionId,
        attemptId: attempt.id,
        attemptNo: attempt.attemptNo,
        leaseToken: attempt.leaseToken,
        documentType: DocumentType.parse(version.documentType),
      },
    };
  });
}

export type FailureKind =
  /** The model call or its output failed; another attempt may succeed. */
  | "retryable"
  /** The PDF itself is the problem; the same bytes will fail again. */
  | "permanent";

/** What an outcome did: `lost` means the lease or version moved on and nothing was written. */
export type OutcomeResult = "written" | "lost";

/**
 * Ends the attempt as failed. A retryable failure requeues the version unless it was the last
 * allowed attempt; a permanent one fails the version now. `rawResponse` is kept when given.
 */
export async function failAttempt(
  sql: Sql,
  lease: AttemptLease,
  failure: { kind: FailureKind; error: string; rawResponse: string | null },
): Promise<OutcomeResult> {
  return sql.begin(async (tx): Promise<OutcomeResult> => {
    const version = await lockVersionOfAttempt(tx, { attemptId: lease.attemptId });
    if (version === null) return "lost";
    const owned = await finishOwnedAttempt(tx, {
      ...lease,
      state: "failed",
      error: failure.error,
      rawResponse: failure.rawResponse,
    });
    if (owned === null) return "lost";
    if (failure.kind === "permanent") {
      await failVersion(tx, { versionId: version.id, failureReason: failure.error });
      return "written";
    }
    const used = await countAttemptsSinceQueued(tx, { versionId: version.id });
    if ((used?.attempts ?? 0) >= MAX_EXTRACTION_ATTEMPTS) {
      await failVersion(tx, {
        versionId: version.id,
        failureReason: exhaustedReason(failure.error),
      });
    } else {
      await requeueVersion(tx, { versionId: version.id });
    }
    return "written";
  });
}

const StoredReview = z.discriminatedUnion("decision", [
  z.object({
    decision: z.literal("approved"),
    correctedValue: z.null(),
    note: z.string().nullable(),
  }),
  z.object({
    decision: z.literal("corrected"),
    correctedValue: z.string(),
    note: z.string().nullable(),
  }),
]);

type PreviousRow = { field: PreviousField; valueId: string; reviewId: string | null };

async function readPreviousFields(tx: QuerySql, versionId: string): Promise<PreviousRow[]> {
  const values = await listValuesOfVersion(tx, { versionId });
  const reviews = new Map(
    (await listCurrentReviewsOfVersion(tx, { versionId })).map((row) => [row.valueId, row]),
  );
  return values.map((row): PreviousRow => {
    const valueType = FieldValueType.parse(row.valueType);
    const result: FieldResult =
      row.value === null
        ? {
            field: row.field,
            valueType,
            value: null,
            reason: row.gapReason ?? "",
            rejectedQuote: row.rejectedQuote,
          }
        : { field: row.field, valueType, value: row.value, quote: row.quote ?? "" };
    const stored = reviews.get(row.id);
    let review: Review | null = null;
    if (stored !== undefined) {
      const parsed = StoredReview.parse(stored);
      review =
        parsed.decision === "approved"
          ? { decision: "approved", note: parsed.note }
          : { decision: "corrected", correctedValue: parsed.correctedValue, note: parsed.note };
    }
    return { field: { result, review }, valueId: row.id, reviewId: stored?.id ?? null };
  });
}

/**
 * Commits a validated extraction: the attempt succeeds, one value per field is stored, reviews
 * carry over from the latest extracted earlier version where its evidence still holds, and the
 * version becomes extracted. `parsedText` is this version's own text. Writes nothing unless the
 * attempt still owns the version.
 */
export async function commitExtraction(
  sql: Sql,
  lease: AttemptLease,
  extraction: { results: readonly FieldResult[]; parsedText: string; rawResponse: string },
): Promise<OutcomeResult> {
  return sql.begin(async (tx): Promise<OutcomeResult> => {
    const version = await lockVersionOfAttempt(tx, { attemptId: lease.attemptId });
    if (version === null) return "lost";
    const owned = await finishOwnedAttempt(tx, {
      ...lease,
      state: "succeeded",
      error: null,
      rawResponse: extraction.rawResponse,
    });
    if (owned === null) return "lost";

    const previousVersion = await getPreviousExtractedVersion(tx, {
      documentId: version.documentId,
      version: version.version,
      documentType: version.documentType,
    });
    const previous =
      previousVersion === null ? [] : await readPreviousFields(tx, previousVersion.id);
    const previousByField = new Map(previous.map((row) => [row.field.result.field, row]));
    const decisions = decideCarryOver(
      previous.map((row) => row.field),
      extraction.results,
      extraction.parsedText,
    );

    for (const [index, result] of extraction.results.entries()) {
      const decision = decisions[index];
      const before = previousByField.get(result.field);
      const inserted = await insertExtractedValue(tx, {
        versionId: version.id,
        attemptId: lease.attemptId,
        field: result.field,
        valueType: result.valueType,
        value: result.value,
        quote: result.value === null ? null : result.quote,
        gapReason: result.value === null ? result.reason : null,
        rejectedQuote: result.value === null ? result.rejectedQuote : null,
        previousValueId: before?.valueId ?? null,
      });
      // Unreachable: a plain INSERT ... RETURNING yields its row or raises.
      if (inserted === null) throw new Error(`No value row inserted for ${result.field}`);
      if (decision?.outcome !== "carry" || before?.reviewId == null) continue;
      await insertCarriedReview(tx, {
        valueId: inserted.id,
        decision: decision.review.decision,
        correctedValue:
          decision.review.decision === "corrected" ? decision.review.correctedValue : null,
        note: decision.review.note,
        carriedFromReviewId: before.reviewId,
      });
    }

    await markVersionExtracted(tx, {
      versionId: version.id,
      carriedFromVersionId: previousVersion?.id ?? null,
    });
    return "written";
  });
}

/** What one sweep did, for the log. */
export type SweepReport = {
  readonly exhausted: number;
  readonly requeued: number;
  readonly queued: readonly string[];
};

/**
 * One pass over unfinished versions, from Postgres alone: expire lapsed leases, fail versions
 * that used their attempts, return extracting versions without a live attempt to queued. Returns
 * every queued version id for the caller to enqueue. Versions another transaction holds are left
 * for the next pass.
 */
export async function sweepVersions(sql: Sql): Promise<SweepReport> {
  let exhausted = 0;
  let requeued = 0;
  for (const { id } of await listUnfinishedVersions(sql)) {
    const settled = await sql.begin(async (tx): Promise<Settled | "locked"> => {
      const version = await tryLockVersion(tx, { versionId: id });
      if (version === null) return "locked";
      const result = await settleLocked(tx, id, version.status);
      if (result === "ready" && version.status === "extracting") requeued += 1;
      return result;
    });
    if (settled === "exhausted") exhausted += 1;
  }
  const queued = (await listQueuedVersions(sql)).map((row) => row.id);
  return { exhausted, requeued, queued };
}
