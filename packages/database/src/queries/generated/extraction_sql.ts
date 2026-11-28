import type { QuerySql as Sql } from "../../client";

export const lockVersionQuery = `-- name: LockVersion :one

select v.id, v.document_id, v.version, v.status, v.document_type
from document_versions v
where v.id = $1
for update of v`;

export interface LockVersionArgs {
    versionId: string;
}

export interface LockVersionRow {
    id: string;
    documentId: string;
    version: number;
    status: string;
    documentType: string;
}

export async function lockVersion(sql: Sql, args: LockVersionArgs): Promise<LockVersionRow | null> {
    const rows = await sql.unsafe(lockVersionQuery, [args.versionId], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        id: row[0],
        documentId: row[1],
        version: row[2],
        status: row[3],
        documentType: row[4]
    };
}

export const tryLockVersionQuery = `-- name: TryLockVersion :one
select v.id, v.status
from document_versions v
where v.id = $1
for update of v skip locked`;

export interface TryLockVersionArgs {
    versionId: string;
}

export interface TryLockVersionRow {
    id: string;
    status: string;
}

export async function tryLockVersion(sql: Sql, args: TryLockVersionArgs): Promise<TryLockVersionRow | null> {
    const rows = await sql.unsafe(tryLockVersionQuery, [args.versionId], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        id: row[0],
        status: row[1]
    };
}

export const lockVersionOfAttemptQuery = `-- name: LockVersionOfAttempt :one
select v.id, v.document_id, v.version, v.status, v.parsed_text, v.document_type
from document_versions v
where v.id = (select a.version_id from extraction_attempts a where a.id = $1)
for update of v`;

export interface LockVersionOfAttemptArgs {
    attemptId: string;
}

export interface LockVersionOfAttemptRow {
    id: string;
    documentId: string;
    version: number;
    status: string;
    parsedText: string | null;
    documentType: string;
}

export async function lockVersionOfAttempt(sql: Sql, args: LockVersionOfAttemptArgs): Promise<LockVersionOfAttemptRow | null> {
    const rows = await sql.unsafe(lockVersionOfAttemptQuery, [args.attemptId], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        id: row[0],
        documentId: row[1],
        version: row[2],
        status: row[3],
        parsedText: row[4],
        documentType: row[5]
    };
}

export const expireLapsedAttemptsOfVersionQuery = `-- name: ExpireLapsedAttemptsOfVersion :exec
update extraction_attempts
set state = 'expired',
    finished_at = now(),
    error = coalesce(error, $1::text)
where version_id = $2
  and state = 'running'
  and lease_expires_at <= now()`;

export interface ExpireLapsedAttemptsOfVersionArgs {
    error: string;
    versionId: string;
}

export async function expireLapsedAttemptsOfVersion(sql: Sql, args: ExpireLapsedAttemptsOfVersionArgs): Promise<void> {
    await sql.unsafe(expireLapsedAttemptsOfVersionQuery, [args.error, args.versionId], { prepare: true });
}

export const countRunningAttemptsQuery = `-- name: CountRunningAttempts :one
select count(*)::int as running
from extraction_attempts
where version_id = $1 and state = 'running'`;

export interface CountRunningAttemptsArgs {
    versionId: string;
}

export interface CountRunningAttemptsRow {
    running: number;
}

export async function countRunningAttempts(sql: Sql, args: CountRunningAttemptsArgs): Promise<CountRunningAttemptsRow | null> {
    const rows = await sql.unsafe(countRunningAttemptsQuery, [args.versionId], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        running: row[0]
    };
}

export const countAttemptsSinceQueuedQuery = `-- name: CountAttemptsSinceQueued :one
select count(a.id)::int as attempts,
       (select last.error
        from extraction_attempts last
        where last.version_id = v.id
        order by last.attempt_no desc
        limit 1) as last_error
from document_versions v
left join extraction_attempts a on a.version_id = v.id and a.started_at >= v.queued_at
where v.id = $1
group by v.id`;

export interface CountAttemptsSinceQueuedArgs {
    versionId: string;
}

export interface CountAttemptsSinceQueuedRow {
    attempts: number;
    lastError: string | null;
}

export async function countAttemptsSinceQueued(sql: Sql, args: CountAttemptsSinceQueuedArgs): Promise<CountAttemptsSinceQueuedRow | null> {
    const rows = await sql.unsafe(countAttemptsSinceQueuedQuery, [args.versionId], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        attempts: row[0],
        lastError: row[1]
    };
}

export const insertAttemptQuery = `-- name: InsertAttempt :one
insert into extraction_attempts (version_id, attempt_no, lease_token, lease_expires_at)
select $1::uuid,
       coalesce(max(a.attempt_no), 0) + 1,
       $2::uuid,
       now() + $3::int * interval '1 millisecond'
from extraction_attempts a
where a.version_id = $1::uuid
returning id, attempt_no, lease_token`;

export interface InsertAttemptArgs {
    versionId: string;
    leaseToken: string;
    leaseMs: number;
}

export interface InsertAttemptRow {
    id: string;
    attemptNo: number;
    leaseToken: string;
}

export async function insertAttempt(sql: Sql, args: InsertAttemptArgs): Promise<InsertAttemptRow | null> {
    const rows = await sql.unsafe(insertAttemptQuery, [args.versionId, args.leaseToken, args.leaseMs], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        id: row[0],
        attemptNo: row[1],
        leaseToken: row[2]
    };
}

export const markVersionExtractingQuery = `-- name: MarkVersionExtracting :exec
update document_versions
set status = 'extracting', failure_reason = null
where id = $1`;

export interface MarkVersionExtractingArgs {
    versionId: string;
}

export async function markVersionExtracting(sql: Sql, args: MarkVersionExtractingArgs): Promise<void> {
    await sql.unsafe(markVersionExtractingQuery, [args.versionId], { prepare: true });
}

export const requeueVersionQuery = `-- name: RequeueVersion :exec
update document_versions
set status = 'queued', failure_reason = null
where id = $1`;

export interface RequeueVersionArgs {
    versionId: string;
}

export async function requeueVersion(sql: Sql, args: RequeueVersionArgs): Promise<void> {
    await sql.unsafe(requeueVersionQuery, [args.versionId], { prepare: true });
}

export const failVersionQuery = `-- name: FailVersion :exec
update document_versions
set status = 'failed', failure_reason = $1
where id = $2`;

export interface FailVersionArgs {
    failureReason: string | null;
    versionId: string;
}

export async function failVersion(sql: Sql, args: FailVersionArgs): Promise<void> {
    await sql.unsafe(failVersionQuery, [args.failureReason, args.versionId], { prepare: true });
}

export const getVersionSourceQuery = `-- name: GetVersionSource :one
select pdf, parsed_text
from document_versions
where id = $1`;

export interface GetVersionSourceArgs {
    versionId: string;
}

export interface GetVersionSourceRow {
    pdf: Buffer;
    parsedText: string | null;
}

export async function getVersionSource(sql: Sql, args: GetVersionSourceArgs): Promise<GetVersionSourceRow | null> {
    const rows = await sql.unsafe(getVersionSourceQuery, [args.versionId], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        pdf: row[0],
        parsedText: row[1]
    };
}

export const renewLeaseQuery = `-- name: RenewLease :one
update extraction_attempts
set lease_expires_at = now() + $1::int * interval '1 millisecond'
where id = $2
  and lease_token = $3
  and state = 'running'
  and lease_expires_at > now()
returning lease_expires_at`;

export interface RenewLeaseArgs {
    leaseMs: number;
    attemptId: string;
    leaseToken: string;
}

export interface RenewLeaseRow {
    leaseExpiresAt: Date;
}

export async function renewLease(sql: Sql, args: RenewLeaseArgs): Promise<RenewLeaseRow | null> {
    const rows = await sql.unsafe(renewLeaseQuery, [args.leaseMs, args.attemptId, args.leaseToken], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        leaseExpiresAt: row[0]
    };
}

export const storeParsedTextQuery = `-- name: StoreParsedText :exec
update document_versions v
set parsed_text = $1
where v.parsed_text is null
  and v.id = (select a.version_id
              from extraction_attempts a
              where a.id = $2
                and a.lease_token = $3
                and a.state = 'running'
                and a.lease_expires_at > now())`;

export interface StoreParsedTextArgs {
    parsedText: string | null;
    attemptId: string;
    leaseToken: string;
}

export async function storeParsedText(sql: Sql, args: StoreParsedTextArgs): Promise<void> {
    await sql.unsafe(storeParsedTextQuery, [args.parsedText, args.attemptId, args.leaseToken], { prepare: true });
}

export const recordPromptQuery = `-- name: RecordPrompt :one
update extraction_attempts
set model = $1, prompt = $2
where id = $3
  and lease_token = $4
  and state = 'running'
  and lease_expires_at > now()
returning id`;

export interface RecordPromptArgs {
    model: string | null;
    prompt: string | null;
    attemptId: string;
    leaseToken: string;
}

export interface RecordPromptRow {
    id: string;
}

export async function recordPrompt(sql: Sql, args: RecordPromptArgs): Promise<RecordPromptRow | null> {
    const rows = await sql.unsafe(recordPromptQuery, [args.model, args.prompt, args.attemptId, args.leaseToken], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        id: row[0]
    };
}

export const recordRawResponseQuery = `-- name: RecordRawResponse :one
update extraction_attempts
set raw_response = $1
where id = $2
  and lease_token = $3
  and state = 'running'
  and lease_expires_at > now()
returning id`;

export interface RecordRawResponseArgs {
    rawResponse: string | null;
    attemptId: string;
    leaseToken: string;
}

export interface RecordRawResponseRow {
    id: string;
}

export async function recordRawResponse(sql: Sql, args: RecordRawResponseArgs): Promise<RecordRawResponseRow | null> {
    const rows = await sql.unsafe(recordRawResponseQuery, [args.rawResponse, args.attemptId, args.leaseToken], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        id: row[0]
    };
}

export const finishOwnedAttemptQuery = `-- name: FinishOwnedAttempt :one
update extraction_attempts a
set state = $1,
    error = $2,
    raw_response = coalesce($3, a.raw_response),
    finished_at = now()
where a.id = $4
  and a.lease_token = $5
  and a.state = 'running'
  and a.lease_expires_at > now()
  and exists (select 1
              from document_versions v
              where v.id = a.version_id and v.status = 'extracting')
returning a.version_id`;

export interface FinishOwnedAttemptArgs {
    state: string;
    error: string | null;
    rawResponse: string | null;
    attemptId: string;
    leaseToken: string;
}

export interface FinishOwnedAttemptRow {
    versionId: string;
}

export async function finishOwnedAttempt(sql: Sql, args: FinishOwnedAttemptArgs): Promise<FinishOwnedAttemptRow | null> {
    const rows = await sql.unsafe(finishOwnedAttemptQuery, [args.state, args.error, args.rawResponse, args.attemptId, args.leaseToken], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        versionId: row[0]
    };
}

export const getPreviousExtractedVersionQuery = `-- name: GetPreviousExtractedVersion :one
select id, version
from document_versions
where document_id = $1
  and version < $2
  and document_type = $3
  and status = 'extracted'
order by version desc
limit 1`;

export interface GetPreviousExtractedVersionArgs {
    documentId: string;
    version: number;
    documentType: string;
}

export interface GetPreviousExtractedVersionRow {
    id: string;
    version: number;
}

export async function getPreviousExtractedVersion(sql: Sql, args: GetPreviousExtractedVersionArgs): Promise<GetPreviousExtractedVersionRow | null> {
    const rows = await sql.unsafe(getPreviousExtractedVersionQuery, [args.documentId, args.version, args.documentType], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        id: row[0],
        version: row[1]
    };
}

export const listValuesOfVersionQuery = `-- name: ListValuesOfVersion :many
select id, field, value_type, value, quote, gap_reason, rejected_quote
from extracted_values
where version_id = $1`;

export interface ListValuesOfVersionArgs {
    versionId: string;
}

export interface ListValuesOfVersionRow {
    id: string;
    field: string;
    valueType: string;
    value: string | null;
    quote: string | null;
    gapReason: string | null;
    rejectedQuote: string | null;
}

export async function listValuesOfVersion(sql: Sql, args: ListValuesOfVersionArgs): Promise<ListValuesOfVersionRow[]> {
    return (await sql.unsafe(listValuesOfVersionQuery, [args.versionId], { prepare: true }).values()).map(row => ({
        id: row[0],
        field: row[1],
        valueType: row[2],
        value: row[3],
        quote: row[4],
        gapReason: row[5],
        rejectedQuote: row[6]
    }));
}

export const listCurrentReviewsOfVersionQuery = `-- name: ListCurrentReviewsOfVersion :many
select distinct on (rv.value_id)
       rv.value_id, rv.id, rv.decision, rv.corrected_value, rv.note
from reviews rv
join extracted_values ev on ev.id = rv.value_id
where ev.version_id = $1
order by rv.value_id, rv.id desc`;

export interface ListCurrentReviewsOfVersionArgs {
    versionId: string;
}

export interface ListCurrentReviewsOfVersionRow {
    valueId: string;
    id: string;
    decision: string;
    correctedValue: string | null;
    note: string | null;
}

export async function listCurrentReviewsOfVersion(sql: Sql, args: ListCurrentReviewsOfVersionArgs): Promise<ListCurrentReviewsOfVersionRow[]> {
    return (await sql.unsafe(listCurrentReviewsOfVersionQuery, [args.versionId], { prepare: true }).values()).map(row => ({
        valueId: row[0],
        id: row[1],
        decision: row[2],
        correctedValue: row[3],
        note: row[4]
    }));
}

export const insertExtractedValueQuery = `-- name: InsertExtractedValue :one
insert into extracted_values
  (version_id, attempt_id, field, value_type, value, quote, gap_reason, rejected_quote,
   previous_value_id)
values
  ($1, $2, $3, $4,
   $5, $6, $7, $8,
   $9)
returning id`;

export interface InsertExtractedValueArgs {
    versionId: string;
    attemptId: string;
    field: string;
    valueType: string;
    value: string | null;
    quote: string | null;
    gapReason: string | null;
    rejectedQuote: string | null;
    previousValueId: string | null;
}

export interface InsertExtractedValueRow {
    id: string;
}

export async function insertExtractedValue(sql: Sql, args: InsertExtractedValueArgs): Promise<InsertExtractedValueRow | null> {
    const rows = await sql.unsafe(insertExtractedValueQuery, [args.versionId, args.attemptId, args.field, args.valueType, args.value, args.quote, args.gapReason, args.rejectedQuote, args.previousValueId], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        id: row[0]
    };
}

export const insertCarriedReviewQuery = `-- name: InsertCarriedReview :exec
insert into reviews (value_id, decision, corrected_value, note, carried_from_review_id)
values ($1, $2, $3, $4,
        $5)`;

export interface InsertCarriedReviewArgs {
    valueId: string;
    decision: string;
    correctedValue: string | null;
    note: string | null;
    carriedFromReviewId: string | null;
}

export async function insertCarriedReview(sql: Sql, args: InsertCarriedReviewArgs): Promise<void> {
    await sql.unsafe(insertCarriedReviewQuery, [args.valueId, args.decision, args.correctedValue, args.note, args.carriedFromReviewId], { prepare: true });
}

export const markVersionExtractedQuery = `-- name: MarkVersionExtracted :exec
update document_versions
set status = 'extracted',
    failure_reason = null,
    extracted_at = now(),
    carried_from_version_id = $1
where id = $2`;

export interface MarkVersionExtractedArgs {
    carriedFromVersionId: string | null;
    versionId: string;
}

export async function markVersionExtracted(sql: Sql, args: MarkVersionExtractedArgs): Promise<void> {
    await sql.unsafe(markVersionExtractedQuery, [args.carriedFromVersionId, args.versionId], { prepare: true });
}

export const listUnfinishedVersionsQuery = `-- name: ListUnfinishedVersions :many
select id
from document_versions
where status in ('queued', 'extracting')
order by queued_at`;

export interface ListUnfinishedVersionsRow {
    id: string;
}

export async function listUnfinishedVersions(sql: Sql): Promise<ListUnfinishedVersionsRow[]> {
    return (await sql.unsafe(listUnfinishedVersionsQuery, []).values()).map(row => ({
        id: row[0]
    }));
}

export const listQueuedVersionsQuery = `-- name: ListQueuedVersions :many
select id
from document_versions
where status = 'queued'
order by queued_at`;

export interface ListQueuedVersionsRow {
    id: string;
}

export async function listQueuedVersions(sql: Sql): Promise<ListQueuedVersionsRow[]> {
    return (await sql.unsafe(listQueuedVersionsQuery, []).values()).map(row => ({
        id: row[0]
    }));
}
