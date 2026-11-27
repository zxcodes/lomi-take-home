-- migrate:up

-- The one place the progress rules live. Each value counts once, by its latest review: none is
-- pending, a carried-over copy is carriedOver, otherwise its decision. Every version has a row; a
-- version without values counts zero. A correlated aggregate rather than a GROUP BY, so a filter
-- on version_id reaches the index instead of aggregating every version first.
create view version_progress as
select
  v.id as version_id,
  p.total,
  p.pending,
  p.approved,
  p.corrected,
  p.carried_over,
  p.gaps,
  p.last_reviewed_at
from document_versions v
cross join lateral (
  select
    count(*)::integer as total,
    (count(*) filter (where lr.decision is null))::integer as pending,
    (count(*) filter (where lr.decision = 'approved' and lr.carried_from_review_id is null))::integer
      as approved,
    (count(*) filter (where lr.decision = 'corrected' and lr.carried_from_review_id is null))::integer
      as corrected,
    (count(*) filter (where lr.carried_from_review_id is not null))::integer as carried_over,
    (count(*) filter (where ev.value is null))::integer as gaps,
    max(lr.created_at) as last_reviewed_at
  from extracted_values ev
  left join reviews lr on lr.id = (select max(r.id) from reviews r where r.value_id = ev.id)
  where ev.version_id = v.id
) p;

-- One row per document, read through its current version (the highest version number). The
-- bucket is the list's filter: progress while queued or extracting, failed, review while any
-- value is pending, reviewed otherwise. updated_at is the latest thing that happened to the
-- current version: uploaded, requeued, extracted or reviewed.
create view document_summaries as
select
  d.id,
  d.type,
  d.title,
  d.created_at,
  cv.id as version_id,
  cv.version,
  cv.status,
  cv.failure_reason,
  cv.file_name,
  (
    select count(*)::integer
    from extraction_attempts a
    where a.version_id = cv.id
      and a.started_at >= cv.queued_at
  ) as attempts,
  greatest(cv.created_at, cv.queued_at, cv.extracted_at, p.last_reviewed_at)::timestamptz
    as updated_at,
  case
    when cv.status in ('queued', 'extracting') then 'progress'
    when cv.status = 'failed' then 'failed'
    when p.pending > 0 then 'review'
    else 'reviewed'
  end as bucket,
  p.total,
  p.pending,
  p.approved,
  p.corrected,
  p.carried_over,
  p.gaps
from documents d
join lateral (
  select v.id, v.version, v.status, v.failure_reason, v.file_name, v.created_at, v.queued_at,
    v.extracted_at
  from document_versions v
  where v.document_id = d.id
  order by v.version desc
  limit 1
) cv on true
join version_progress p on p.version_id = cv.id;

-- migrate:down
drop view document_summaries;
drop view version_progress;
