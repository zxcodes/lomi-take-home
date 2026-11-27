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

export const insertNextVersionQuery = `-- name: InsertNextVersion :one
insert into document_versions (document_id, version, file_name, pdf, carried_from_version_id)
select
  d.id,
  coalesce((select max(v.version) from document_versions v where v.document_id = d.id), 0) + 1,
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

export const listDocumentsQuery = `-- name: ListDocuments :many
select
  d.id,
  d.type,
  d.title,
  d.created_at,
  cv.id as version_id,
  cv.version,
  cv.status,
  cv.failure_reason
from documents d
join lateral (
  select v.id, v.version, v.status, v.failure_reason
  from document_versions v
  where v.document_id = d.id
  order by v.version desc
  limit 1
) cv on true
order by d.created_at desc, d.id`;

export interface ListDocumentsRow {
    id: string;
    type: string;
    title: string;
    createdAt: Date;
    versionId: string;
    version: number;
    status: string;
    failureReason: string | null;
}

export async function listDocuments(sql: Sql): Promise<ListDocumentsRow[]> {
    return (await sql.unsafe(listDocumentsQuery, []).values()).map(row => ({
        id: row[0],
        type: row[1],
        title: row[2],
        createdAt: row[3],
        versionId: row[4],
        version: row[5],
        status: row[6],
        failureReason: row[7]
    }));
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
        status: row[2],
        failureReason: row[3],
        fileName: row[4],
        parsedText: row[5],
        carriedFromVersion: row[6],
        attempts: row[7],
        createdAt: row[8],
        extractedAt: row[9]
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
select
  ev.version_id,
  count(*)::integer as total,
  (count(*) filter (where lr.decision is null))::integer as pending,
  (count(*) filter (where lr.decision = 'approved' and lr.carried_from_review_id is null))::integer
    as approved,
  (count(*) filter (where lr.decision = 'corrected' and lr.carried_from_review_id is null))::integer
    as corrected,
  (count(*) filter (where lr.carried_from_review_id is not null))::integer as carried_over,
  (count(*) filter (where ev.value is null))::integer as gaps
from extracted_values ev
left join reviews lr on lr.id = (select max(r.id) from reviews r where r.value_id = ev.id)
where ev.version_id = any($1::uuid[])
group by ev.version_id`;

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
