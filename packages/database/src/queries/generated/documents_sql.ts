import type { QuerySql as Sql } from "../../client";

export const insertDocumentQuery = `-- name: InsertDocument :one

insert into documents (id, type, title)
values ($1, $2, $3)
on conflict (id) do nothing
returning id`;

export interface InsertDocumentArgs {
    id: string;
    type: string;
    title: string;
}

export interface InsertDocumentRow {
    id: string;
}

export async function insertDocument(sql: Sql, args: InsertDocumentArgs): Promise<InsertDocumentRow | null> {
    const rows = await sql.unsafe(insertDocumentQuery, [args.id, args.type, args.title], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        id: row[0]
    };
}

export const lockDocumentQuery = `-- name: LockDocument :one
select id
from documents
where id = $1
for update`;

export interface LockDocumentArgs {
    id: string;
}

export interface LockDocumentRow {
    id: string;
}

export async function lockDocument(sql: Sql, args: LockDocumentArgs): Promise<LockDocumentRow | null> {
    const rows = await sql.unsafe(lockDocumentQuery, [args.id], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        id: row[0]
    };
}

export const supersedeUnfinishedVersionsQuery = `-- name: SupersedeUnfinishedVersions :exec
update document_versions
set status = 'superseded'
where document_id = $1
  and status in ('queued', 'extracting')`;

export interface SupersedeUnfinishedVersionsArgs {
    documentId: string;
}

export async function supersedeUnfinishedVersions(sql: Sql, args: SupersedeUnfinishedVersionsArgs): Promise<void> {
    await sql.unsafe(supersedeUnfinishedVersionsQuery, [args.documentId], { prepare: true });
}

export const cancelRunningAttemptsQuery = `-- name: CancelRunningAttempts :exec
update extraction_attempts
set state = 'cancelled', finished_at = now()
where state = 'running'
  and version_id in (
    select id
    from document_versions
    where document_id = $1
  )`;

export interface CancelRunningAttemptsArgs {
    documentId: string;
}

export async function cancelRunningAttempts(sql: Sql, args: CancelRunningAttemptsArgs): Promise<void> {
    await sql.unsafe(cancelRunningAttemptsQuery, [args.documentId], { prepare: true });
}

export const updateDocumentTypeQuery = `-- name: UpdateDocumentType :one
update documents
set type = $1
where id = $2
  and type <> $1
returning id`;

export interface UpdateDocumentTypeArgs {
    type: string;
    id: string;
}

export interface UpdateDocumentTypeRow {
    id: string;
}

export async function updateDocumentType(sql: Sql, args: UpdateDocumentTypeArgs): Promise<UpdateDocumentTypeRow | null> {
    const rows = await sql.unsafe(updateDocumentTypeQuery, [args.type, args.id], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        id: row[0]
    };
}

export const getCurrentVersionFileQuery = `-- name: GetCurrentVersionFile :one
select file_name, pdf
from document_versions
where document_id = $1
order by version desc
limit 1`;

export interface GetCurrentVersionFileArgs {
    documentId: string;
}

export interface GetCurrentVersionFileRow {
    fileName: string;
    pdf: Buffer;
}

export async function getCurrentVersionFile(sql: Sql, args: GetCurrentVersionFileArgs): Promise<GetCurrentVersionFileRow | null> {
    const rows = await sql.unsafe(getCurrentVersionFileQuery, [args.documentId], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        fileName: row[0],
        pdf: row[1]
    };
}

export const insertNextVersionQuery = `-- name: InsertNextVersion :one
insert into document_versions
  (document_id, version, document_type, file_name, pdf, carried_from_version_id)
select
  d.id,
  coalesce((select max(v.version) from document_versions v where v.document_id = d.id), 0) + 1,
  d.type,
  $1,
  $2,
  (
    select e.id
    from document_versions e
    where e.document_id = d.id
      and e.status = 'extracted'
    order by e.version desc
    limit 1
  )
from documents d
where d.id = $3
returning id, version`;

export interface InsertNextVersionArgs {
    fileName: string;
    pdf: Buffer;
    documentId: string;
}

export interface InsertNextVersionRow {
    id: string;
    version: number;
}

export async function insertNextVersion(sql: Sql, args: InsertNextVersionArgs): Promise<InsertNextVersionRow | null> {
    const rows = await sql.unsafe(insertNextVersionQuery, [args.fileName, args.pdf, args.documentId], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        id: row[0],
        version: row[1]
    };
}

export const requeueFailedCurrentVersionQuery = `-- name: RequeueFailedCurrentVersion :one
update document_versions dv
set status = 'queued', failure_reason = null, queued_at = now()
where dv.document_id = $1
  and dv.status = 'failed'
  and dv.version = (
    select max(v.version)
    from document_versions v
    where v.document_id = $1
  )
returning dv.id, dv.version`;

export interface RequeueFailedCurrentVersionArgs {
    documentId: string;
}

export interface RequeueFailedCurrentVersionRow {
    id: string;
    version: number;
}

export async function requeueFailedCurrentVersion(sql: Sql, args: RequeueFailedCurrentVersionArgs): Promise<RequeueFailedCurrentVersionRow | null> {
    const rows = await sql.unsafe(requeueFailedCurrentVersionQuery, [args.documentId], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        id: row[0],
        version: row[1]
    };
}

export const listDocumentPageQuery = `-- name: ListDocumentPage :many
with search as (
  select '%' || replace(replace(replace($6::text, '!', '!!'), '%', '!%'), '_', '!_') || '%'
    as pattern
)
select
  s.id,
  s.type,
  s.title,
  s.created_at,
  s.version,
  s.status,
  s.failure_reason,
  s.file_name,
  s.attempts,
  s.updated_at,
  s.total,
  s.pending,
  s.approved,
  s.corrected,
  s.carried_over,
  s.gaps
from document_summaries s
cross join search
where ($1::text = 'all' or s.bucket = $1::text)
  and ($2::text is null or s.type = $2::text)
  and (
    search.pattern is null
    or s.title ilike search.pattern escape '!'
    or s.file_name ilike search.pattern escape '!'
  )
order by
  case when $3::text = 'title' then lower(s.title) end,
  case when $3::text = 'pending' then s.pending end desc,
  s.updated_at desc,
  s.id
limit $5::integer
offset $4::integer`;

export interface ListDocumentPageArgs {
    bucket: string;
    type: string | null;
    sort: string;
    pageOffset: number;
    pageSize: number;
    q: string | null;
}

export interface ListDocumentPageRow {
    id: string;
    type: string;
    title: string;
    createdAt: Date;
    version: number;
    status: string;
    failureReason: string | null;
    fileName: string;
    attempts: number;
    updatedAt: Date;
    total: number;
    pending: number;
    approved: number;
    corrected: number;
    carriedOver: number;
    gaps: number;
}

export async function listDocumentPage(sql: Sql, args: ListDocumentPageArgs): Promise<ListDocumentPageRow[]> {
    return (await sql.unsafe(listDocumentPageQuery, [args.bucket, args.type, args.sort, args.pageOffset, args.pageSize, args.q], { prepare: true }).values()).map(row => ({
        id: row[0],
        type: row[1],
        title: row[2],
        createdAt: row[3],
        version: row[4],
        status: row[5],
        failureReason: row[6],
        fileName: row[7],
        attempts: row[8],
        updatedAt: row[9],
        total: row[10],
        pending: row[11],
        approved: row[12],
        corrected: row[13],
        carriedOver: row[14],
        gaps: row[15]
    }));
}

export const countDocumentsQuery = `-- name: CountDocuments :one
with search as (
  select '%' || replace(replace(replace($2::text, '!', '!!'), '%', '!%'), '_', '!_') || '%'
    as pattern
)
select
  count(*)::integer as all_documents,
  (count(*) filter (where s.bucket = 'review'))::integer as review,
  (count(*) filter (where s.bucket = 'progress'))::integer as progress,
  (count(*) filter (where s.bucket = 'failed'))::integer as failed,
  (count(*) filter (where s.bucket = 'reviewed'))::integer as reviewed
from document_summaries s
cross join search
where ($1::text is null or s.type = $1::text)
  and (
    search.pattern is null
    or s.title ilike search.pattern escape '!'
    or s.file_name ilike search.pattern escape '!'
  )`;

export interface CountDocumentsArgs {
    type: string | null;
    q: string | null;
}

export interface CountDocumentsRow {
    allDocuments: number;
    review: number;
    progress: number;
    failed: number;
    reviewed: number;
}

export async function countDocuments(sql: Sql, args: CountDocumentsArgs): Promise<CountDocumentsRow | null> {
    const rows = await sql.unsafe(countDocumentsQuery, [args.type, args.q], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        allDocuments: row[0],
        review: row[1],
        progress: row[2],
        failed: row[3],
        reviewed: row[4]
    };
}

export const getDocumentSummaryQuery = `-- name: GetDocumentSummary :one
select
  id,
  type,
  title,
  created_at,
  version,
  status,
  failure_reason,
  file_name,
  attempts,
  updated_at,
  total,
  pending,
  approved,
  corrected,
  carried_over,
  gaps
from document_summaries
where id = $1`;

export interface GetDocumentSummaryArgs {
    id: string;
}

export interface GetDocumentSummaryRow {
    id: string;
    type: string;
    title: string;
    createdAt: Date;
    version: number;
    status: string;
    failureReason: string | null;
    fileName: string;
    attempts: number;
    updatedAt: Date;
    total: number;
    pending: number;
    approved: number;
    corrected: number;
    carriedOver: number;
    gaps: number;
}

export async function getDocumentSummary(sql: Sql, args: GetDocumentSummaryArgs): Promise<GetDocumentSummaryRow | null> {
    const rows = await sql.unsafe(getDocumentSummaryQuery, [args.id], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        id: row[0],
        type: row[1],
        title: row[2],
        createdAt: row[3],
        version: row[4],
        status: row[5],
        failureReason: row[6],
        fileName: row[7],
        attempts: row[8],
        updatedAt: row[9],
        total: row[10],
        pending: row[11],
        approved: row[12],
        corrected: row[13],
        carriedOver: row[14],
        gaps: row[15]
    };
}

export const getDocumentQuery = `-- name: GetDocument :one
select id, type, title, created_at
from documents
where id = $1`;

export interface GetDocumentArgs {
    id: string;
}

export interface GetDocumentRow {
    id: string;
    type: string;
    title: string;
    createdAt: Date;
}

export async function getDocument(sql: Sql, args: GetDocumentArgs): Promise<GetDocumentRow | null> {
    const rows = await sql.unsafe(getDocumentQuery, [args.id], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        id: row[0],
        type: row[1],
        title: row[2],
        createdAt: row[3]
    };
}

export const listVersionsQuery = `-- name: ListVersions :many
select id, version, status, failure_reason, file_name, created_at
from document_versions
where document_id = $1
order by version`;

export interface ListVersionsArgs {
    documentId: string;
}

export interface ListVersionsRow {
    id: string;
    version: number;
    status: string;
    failureReason: string | null;
    fileName: string;
    createdAt: Date;
}

export async function listVersions(sql: Sql, args: ListVersionsArgs): Promise<ListVersionsRow[]> {
    return (await sql.unsafe(listVersionsQuery, [args.documentId], { prepare: true }).values()).map(row => ({
        id: row[0],
        version: row[1],
        status: row[2],
        failureReason: row[3],
        fileName: row[4],
        createdAt: row[5]
    }));
}

export const getVersionDetailQuery = `-- name: GetVersionDetail :one
select
  dv.id,
  dv.version,
  dv.document_type,
  dv.status,
  dv.failure_reason,
  dv.file_name,
  dv.parsed_text,
  cf.version as carried_from_version,
  (
    select count(*)::integer
    from extraction_attempts a
    where a.version_id = dv.id
      and a.started_at >= dv.queued_at
  ) as attempts,
  dv.created_at,
  dv.extracted_at
from document_versions dv
left join document_versions cf on cf.id = dv.carried_from_version_id
where dv.id = $1`;

export interface GetVersionDetailArgs {
    id: string;
}

export interface GetVersionDetailRow {
    id: string;
    version: number;
    documentType: string;
    status: string;
    failureReason: string | null;
    fileName: string;
    parsedText: string | null;
    carriedFromVersion: number | null;
    attempts: number;
    createdAt: Date;
    extractedAt: Date | null;
}

export async function getVersionDetail(sql: Sql, args: GetVersionDetailArgs): Promise<GetVersionDetailRow | null> {
    const rows = await sql.unsafe(getVersionDetailQuery, [args.id], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        id: row[0],
        version: row[1],
        documentType: row[2],
        status: row[3],
        failureReason: row[4],
        fileName: row[5],
        parsedText: row[6],
        carriedFromVersion: row[7],
        attempts: row[8],
        createdAt: row[9],
        extractedAt: row[10]
    };
}

export const getVersionTextQuery = `-- name: GetVersionText :one
select parsed_text
from document_versions
where id = $1`;

export interface GetVersionTextArgs {
    id: string;
}

export interface GetVersionTextRow {
    parsedText: string | null;
}

export async function getVersionText(sql: Sql, args: GetVersionTextArgs): Promise<GetVersionTextRow | null> {
    const rows = await sql.unsafe(getVersionTextQuery, [args.id], { prepare: true }).values();
    if (rows.length !== 1) {
        return null;
    }
    const row = rows[0]!;
    return {
        parsedText: row[0]
    };
}

export const listVersionProgressQuery = `-- name: ListVersionProgress :many
select version_id, total, pending, approved, corrected, carried_over, gaps
from version_progress
where version_id = any($1::uuid[])`;

export interface ListVersionProgressArgs {
    versionIds: string[];
}

export interface ListVersionProgressRow {
    versionId: string;
    total: number;
    pending: number;
    approved: number;
    corrected: number;
    carriedOver: number;
    gaps: number;
}

export async function listVersionProgress(sql: Sql, args: ListVersionProgressArgs): Promise<ListVersionProgressRow[]> {
    return (await sql.unsafe(listVersionProgressQuery, [args.versionIds], { prepare: true }).values()).map(row => ({
        versionId: row[0],
        total: row[1],
        pending: row[2],
        approved: row[3],
        corrected: row[4],
        carriedOver: row[5],
        gaps: row[6]
    }));
}
