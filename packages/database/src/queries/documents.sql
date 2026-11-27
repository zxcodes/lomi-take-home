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

-- name: InsertNextVersion :one
-- Version max + 1 as queued, carrying from the latest extracted version. The caller holds the
-- document lock, so two uploads cannot pick the same number.
insert into document_versions (document_id, version, file_name, pdf, carried_from_version_id)
select
  d.id,
  coalesce((select max(v.version) from document_versions v where v.document_id = d.id), 0) + 1,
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

-- name: ListDocuments :many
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
order by d.created_at desc, d.id;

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
-- The one place the progress rules live. Each value counts once, by its latest review: none is
-- pending, a carried-over copy is carriedOver, otherwise its decision. A version without values
-- has no row.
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
where ev.version_id = any(@version_ids::uuid[])
group by ev.version_id;
