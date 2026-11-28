-- Uploads, versions and the reads behind the HTTP API. The current version of a document is its
-- highest version number.

-- name: InsertDocument :one
-- Returns no row when the id already exists, so a duplicate upload writes nothing.
insert into documents (id, type, title)
values (@id, @type, @title)
on conflict (id) do nothing
returning id;

-- name: LockDocument :one
-- Serialises everything that changes which version is current: new versions, retries, reviews.
select id
from documents
where id = @id
for update;

-- name: SupersedeUnfinishedVersions :exec
update document_versions
set status = 'superseded'
where document_id = @document_id
  and status in ('queued', 'extracting');

-- name: CancelRunningAttempts :exec
-- Runs after SupersedeUnfinishedVersions in the same transaction: the cancelled worker's commit
-- checks that its attempt is still running, so its late result writes nothing.
update extraction_attempts
set state = 'cancelled', finished_at = now()
where state = 'running'
  and version_id in (
    select id
    from document_versions
    where document_id = @document_id
  );

-- name: UpdateDocumentType :one
-- Returns no row when the document already has this type, so a no-op change writes nothing.
-- The caller holds the document lock and inserts the version under the new type next.
update documents
set type = @type
where id = @id
  and type <> @type
returning id;

-- name: GetCurrentVersionFile :one
select file_name, pdf
from document_versions
where document_id = @document_id
order by version desc
limit 1;

-- name: InsertNextVersion :one
-- Version max + 1 as queued, carrying from the latest extracted version. The caller holds the
-- document lock, so two uploads cannot pick the same number. The version takes the document's
-- type as it stands in this transaction, so documents.type is always the current version's.
insert into document_versions
  (document_id, version, document_type, file_name, pdf, carried_from_version_id)
select
  d.id,
  coalesce((select max(v.version) from document_versions v where v.document_id = d.id), 0) + 1,
  d.type,
  @file_name,
  @pdf,
  (
    select e.id
    from document_versions e
    where e.document_id = d.id
      and e.status = 'extracted'
    order by e.version desc
    limit 1
  )
from documents d
where d.id = @document_id
returning id, version;

-- name: RequeueFailedCurrentVersion :one
-- Retry: only the current version, and only when it failed. Resetting queued_at restarts the
-- attempt limit.
update document_versions dv
set status = 'queued', failure_reason = null, queued_at = now()
where dv.document_id = @document_id
  and dv.status = 'failed'
  and dv.version = (
    select max(v.version)
    from document_versions v
    where v.document_id = @document_id
  )
returning dv.id, dv.version;

-- name: ListDocumentPage :many
-- One page of the list. The bucket, type and search filters are the same as CountDocuments, so
-- its bucket count is this list's total. `q` matches the title or the current file name as a
-- case-insensitive substring; %, _, ! and backslash in it match literally. The LIKE escape is !
-- because the generated code embeds this text in a JS template literal, which eats backslashes.
with search as (
  select '%' || replace(replace(replace(sqlc.narg(q)::text, '!', '!!'), '%', '!%'), '_', '!_') || '%'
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
where (@bucket::text = 'all' or s.bucket = @bucket::text)
  and (sqlc.narg(type)::text is null or s.type = sqlc.narg(type)::text)
  and (
    search.pattern is null
    or s.title ilike search.pattern escape '!'
    or s.file_name ilike search.pattern escape '!'
  )
order by
  case when @sort::text = 'title' then lower(s.title) end,
  case when @sort::text = 'pending' then s.pending end desc,
  s.updated_at desc,
  s.id
limit @page_size::integer
offset @page_offset::integer;

-- name: CountDocuments :one
-- How many documents each bucket holds under the type and search filters of ListDocumentPage.
with search as (
  select '%' || replace(replace(replace(sqlc.narg(q)::text, '!', '!!'), '%', '!%'), '_', '!_') || '%'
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
where (sqlc.narg(type)::text is null or s.type = sqlc.narg(type)::text)
  and (
    search.pattern is null
    or s.title ilike search.pattern escape '!'
    or s.file_name ilike search.pattern escape '!'
  );

-- name: GetDocumentSummary :one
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
where id = @id;

-- name: GetDocument :one
select id, type, title, created_at
from documents
where id = @id;

-- name: ListVersions :many
select id, version, status, failure_reason, file_name, created_at
from document_versions
where document_id = @document_id
order by version;

-- name: GetVersionDetail :one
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
where dv.id = @id;

-- name: GetVersionText :one
select parsed_text
from document_versions
where id = @id;

-- name: ListVersionProgress :many
-- The rules live in the version_progress view; every version has a row.
select version_id, total, pending, approved, corrected, carried_over, gaps
from version_progress
where version_id = any(@version_ids::uuid[]);
