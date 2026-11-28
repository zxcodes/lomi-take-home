-- Values with their latest review, and the append-only review log.

-- name: ListVersionValues :many
-- Each value with its latest review, and the value it carried from with that value's latest
-- review and version number. Plain left joins, not lateral ones, so the generated row types
-- keep the review columns nullable. The latest review is the highest id.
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
where ev.version_id = @version_id;

-- name: GetValueForReview :one
-- Run after LockDocument on the value's document, so the version cannot stop being current
-- between this check and the insert.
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
where ev.id = @id;

-- name: GetValueDocumentId :one
select dv.document_id
from extracted_values ev
join document_versions dv on dv.id = ev.version_id
where ev.id = @id;

-- name: InsertReview :one
insert into reviews (value_id, decision, corrected_value, note)
values (@value_id, @decision, sqlc.narg(corrected_value), sqlc.narg(note))
returning id;

-- name: GetCurrentVersionForReview :one
-- Run after LockDocument, like GetValueForReview.
select id, status
from document_versions
where document_id = @document_id
order by version desc
limit 1;

-- name: ApprovePendingValues :many
-- Approves every value of the version that has an extracted value and no review yet. Gaps are
-- left out: confirming that a document lacks a value is a decision made one at a time.
insert into reviews (value_id, decision)
select ev.id, 'approved'
from extracted_values ev
where ev.version_id = @version_id
  and ev.value is not null
  and not exists (select 1 from reviews r where r.value_id = ev.id)
returning value_id;
