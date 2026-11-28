import type { QuerySql as Sql } from "../../client";

export const listVersionValuesQuery = `-- name: ListVersionValues :many

select
  ev.id,
  ev.field,
  ev.value_type,
  ev.value,
  ev.quote,
  ev.gap_reason,
  ev.rejected_quote,
  lr.decision as review_decision,
  lr.corrected_value as review_corrected_value,
  lr.note as review_note,
  lr.carried_from_review_id as review_carried_from_review_id,
  lr.created_at as review_created_at,
  pdv.version as previous_version,
  pev.value as previous_value,
  pev.quote as previous_quote,
  pev.gap_reason as previous_gap_reason,
  plr.decision as previous_review_decision,
  plr.corrected_value as previous_review_corrected_value,
  plr.note as previous_review_note,
  plr.carried_from_review_id as previous_review_carried_from_review_id,
  plr.created_at as previous_review_created_at
from extracted_values ev
left join reviews lr on lr.id = (select max(r.id) from reviews r where r.value_id = ev.id)
left join extracted_values pev on pev.id = ev.previous_value_id
left join document_versions pdv on pdv.id = pev.version_id
left join reviews plr on plr.id = (select max(r.id) from reviews r where r.value_id = pev.id)
where ev.version_id = $1`;

export interface ListVersionValuesArgs {
    versionId: string;
}

export interface ListVersionValuesRow {
    id: string;
    field: string;
    valueType: string;
    value: string | null;
    quote: string | null;
    gapReason: string | null;
    rejectedQuote: string | null;
    reviewDecision: string | null;
    reviewCorrectedValue: string | null;
    reviewNote: string | null;
    reviewCarriedFromReviewId: string | null;
    reviewCreatedAt: Date | null;
    previousVersion: number | null;
    previousValue: string | null;
    previousQuote: string | null;
    previousGapReason: string | null;
    previousReviewDecision: string | null;
    previousReviewCorrectedValue: string | null;
    previousReviewNote: string | null;
    previousReviewCarriedFromReviewId: string | null;
    previousReviewCreatedAt: Date | null;
}

export async function listVersionValues(sql: Sql, args: ListVersionValuesArgs): Promise<ListVersionValuesRow[]> {
    return (await sql.unsafe(listVersionValuesQuery, [args.versionId], { prepare: true }).values()).map(row => ({
        id: row[0],
        field: row[1],
        valueType: row[2],
        value: row[3],
        quote: row[4],
        gapReason: row[5],
        rejectedQuote: row[6],
        reviewDecision: row[7],
        reviewCorrectedValue: row[8],
        reviewNote: row[9],
        reviewCarriedFromReviewId: row[10],
        reviewCreatedAt: row[11],
        previousVersion: row[12],
        previousValue: row[13],
        previousQuote: row[14],
        previousGapReason: row[15],
        previousReviewDecision: row[16],
        previousReviewCorrectedValue: row[17],
        previousReviewNote: row[18],
        previousReviewCarriedFromReviewId: row[19],
        previousReviewCreatedAt: row[20]
    }));
}

export const getValueForReviewQuery = `-- name: GetValueForReview :one
select
  ev.id,
  dv.id as version_id,
  dv.document_id,
  dv.status,
  dv.version = (
    select max(v.version)
    from document_versions v
    where v.document_id = dv.document_id
  ) as is_current
from extracted_values ev
join document_versions dv on dv.id = ev.version_id
where ev.id = $1`;

export interface GetValueForReviewArgs {
    id: string;
}

export interface GetValueForReviewRow {
    id: string;
    versionId: string;
    documentId: string;
    status: string;
    isCurrent: boolean;
}

export async function getValueForReview(sql: Sql, args: GetValueForReviewArgs): Promise<GetValueForReviewRow | null> {
    const rows = await sql.unsafe(getValueForReviewQuery, [args.id], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        id: row[0],
        versionId: row[1],
        documentId: row[2],
        status: row[3],
        isCurrent: row[4]
    };
}

export const getValueDocumentIdQuery = `-- name: GetValueDocumentId :one
select dv.document_id
from extracted_values ev
join document_versions dv on dv.id = ev.version_id
where ev.id = $1`;

export interface GetValueDocumentIdArgs {
    id: string;
}

export interface GetValueDocumentIdRow {
    documentId: string;
}

export async function getValueDocumentId(sql: Sql, args: GetValueDocumentIdArgs): Promise<GetValueDocumentIdRow | null> {
    const rows = await sql.unsafe(getValueDocumentIdQuery, [args.id], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        documentId: row[0]
    };
}

export const insertReviewQuery = `-- name: InsertReview :one
insert into reviews (value_id, decision, corrected_value, note)
values ($1, $2, $3, $4)
returning id`;

export interface InsertReviewArgs {
    valueId: string;
    decision: string;
    correctedValue: string | null;
    note: string | null;
}

export interface InsertReviewRow {
    id: string;
}

export async function insertReview(sql: Sql, args: InsertReviewArgs): Promise<InsertReviewRow | null> {
    const rows = await sql.unsafe(insertReviewQuery, [args.valueId, args.decision, args.correctedValue, args.note], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        id: row[0]
    };
}

export const getCurrentVersionForReviewQuery = `-- name: GetCurrentVersionForReview :one
select id, status
from document_versions
where document_id = $1
order by version desc
limit 1`;

export interface GetCurrentVersionForReviewArgs {
    documentId: string;
}

export interface GetCurrentVersionForReviewRow {
    id: string;
    status: string;
}

export async function getCurrentVersionForReview(sql: Sql, args: GetCurrentVersionForReviewArgs): Promise<GetCurrentVersionForReviewRow | null> {
    const rows = await sql.unsafe(getCurrentVersionForReviewQuery, [args.documentId], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        id: row[0],
        status: row[1]
    };
}

export const approvePendingValuesQuery = `-- name: ApprovePendingValues :many
insert into reviews (value_id, decision)
select ev.id, 'approved'
from extracted_values ev
where ev.version_id = $1
  and ev.value is not null
  and not exists (select 1 from reviews r where r.value_id = ev.id)
returning value_id`;

export interface ApprovePendingValuesArgs {
    versionId: string;
}

export interface ApprovePendingValuesRow {
    valueId: string;
}

export async function approvePendingValues(sql: Sql, args: ApprovePendingValuesArgs): Promise<ApprovePendingValuesRow[]> {
    return (await sql.unsafe(approvePendingValuesQuery, [args.versionId], { prepare: true }).values()).map(row => ({
        valueId: row[0]
    }));
}
