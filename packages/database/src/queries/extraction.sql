-- The extraction lifecycle. Every write by a worker is guarded by its attempt: id, lease token,
-- state `running` and an unexpired lease, all judged by Postgres' clock. Transactions that
-- compose these queries live in src/extraction.ts and lock the version row first.

-- name: LockVersion :one
-- Waits for the row: a claim or an outcome must see the version's latest state.
-- The type is the version's own: a type change extracts a new version, never this one.
select v.id, v.document_id, v.version, v.status, v.document_type
from document_versions v
where v.id = sqlc.arg(version_id)
for update of v;

-- name: TryLockVersion :one
-- The sweeper skips a version another transaction holds; the next sweep sees it again.
select v.id, v.status
from document_versions v
where v.id = sqlc.arg(version_id)
for update of v skip locked;

-- name: LockVersionOfAttempt :one
select v.id, v.document_id, v.version, v.status, v.parsed_text, v.document_type
from document_versions v
where v.id = (select a.version_id from extraction_attempts a where a.id = sqlc.arg(attempt_id))
for update of v;

-- name: ExpireLapsedAttemptsOfVersion :exec
update extraction_attempts
set state = 'expired',
    finished_at = now(),
    error = coalesce(error, sqlc.arg(error)::text)
where version_id = sqlc.arg(version_id)
  and state = 'running'
  and lease_expires_at <= now();

-- name: CountRunningAttempts :one
select count(*)::int as running
from extraction_attempts
where version_id = sqlc.arg(version_id) and state = 'running';

-- name: CountAttemptsSinceQueued :one
-- Retry resets queued_at, so attempts before it no longer count towards the limit.
select count(a.id)::int as attempts,
       (select last.error
        from extraction_attempts last
        where last.version_id = v.id
        order by last.attempt_no desc
        limit 1) as last_error
from document_versions v
left join extraction_attempts a on a.version_id = v.id and a.started_at >= v.queued_at
where v.id = sqlc.arg(version_id)
group by v.id;

-- name: InsertAttempt :one
-- attempt_no counts every attempt of the version, across retries, so it stays unique.
insert into extraction_attempts (version_id, attempt_no, lease_token, lease_expires_at)
select sqlc.arg(version_id)::uuid,
       coalesce(max(a.attempt_no), 0) + 1,
       sqlc.arg(lease_token)::uuid,
       now() + sqlc.arg(lease_ms)::int * interval '1 millisecond'
from extraction_attempts a
where a.version_id = sqlc.arg(version_id)::uuid
returning id, attempt_no, lease_token;

-- name: MarkVersionExtracting :exec
update document_versions
set status = 'extracting', failure_reason = null
where id = sqlc.arg(version_id);

-- name: RequeueVersion :exec
-- queued_at stays: the attempts already made still count towards the limit.
update document_versions
set status = 'queued', failure_reason = null
where id = sqlc.arg(version_id);

-- name: FailVersion :exec
update document_versions
set status = 'failed', failure_reason = sqlc.arg(failure_reason)
where id = sqlc.arg(version_id);

-- name: GetVersionSource :one
select pdf, parsed_text
from document_versions
where id = sqlc.arg(version_id);

-- name: RenewLease :one
update extraction_attempts
set lease_expires_at = now() + sqlc.arg(lease_ms)::int * interval '1 millisecond'
where id = sqlc.arg(attempt_id)
  and lease_token = sqlc.arg(lease_token)
  and state = 'running'
  and lease_expires_at > now()
returning lease_expires_at;

-- name: StoreParsedText :exec
-- Written once: the text evidence is checked against never changes under a stored value.
update document_versions v
set parsed_text = sqlc.arg(parsed_text)
where v.parsed_text is null
  and v.id = (select a.version_id
              from extraction_attempts a
              where a.id = sqlc.arg(attempt_id)
                and a.lease_token = sqlc.arg(lease_token)
                and a.state = 'running'
                and a.lease_expires_at > now());

-- name: RecordPrompt :one
update extraction_attempts
set model = sqlc.arg(model), prompt = sqlc.arg(prompt)
where id = sqlc.arg(attempt_id)
  and lease_token = sqlc.arg(lease_token)
  and state = 'running'
  and lease_expires_at > now()
returning id;

-- name: RecordRawResponse :one
update extraction_attempts
set raw_response = sqlc.arg(raw_response)
where id = sqlc.arg(attempt_id)
  and lease_token = sqlc.arg(lease_token)
  and state = 'running'
  and lease_expires_at > now()
returning id;

-- name: FinishOwnedAttempt :one
-- The ownership check of every outcome. No row means the lease was lost or the version moved
-- on (superseded, failed by the sweeper): the caller writes nothing more.
update extraction_attempts a
set state = sqlc.arg(state),
    error = sqlc.narg(error),
    raw_response = coalesce(sqlc.narg(raw_response), a.raw_response),
    finished_at = now()
where a.id = sqlc.arg(attempt_id)
  and a.lease_token = sqlc.arg(lease_token)
  and a.state = 'running'
  and a.lease_expires_at > now()
  and exists (select 1
              from document_versions v
              where v.id = a.version_id and v.status = 'extracting')
returning a.version_id;

-- name: GetPreviousExtractedVersion :one
-- The carry-over source: the latest extracted version of the same type. A version extracted
-- under another type has other fields, so after a type change and back it is skipped.
select id, version
from document_versions
where document_id = sqlc.arg(document_id)
  and version < sqlc.arg(version)
  and document_type = sqlc.arg(document_type)
  and status = 'extracted'
order by version desc
limit 1;

-- name: ListValuesOfVersion :many
select id, field, value_type, value, quote, gap_reason, rejected_quote
from extracted_values
where version_id = sqlc.arg(version_id);

-- name: ListCurrentReviewsOfVersion :many
-- The latest review per value is its current one; reviews are append-only.
select distinct on (rv.value_id)
       rv.value_id, rv.id, rv.decision, rv.corrected_value, rv.note
from reviews rv
join extracted_values ev on ev.id = rv.value_id
where ev.version_id = sqlc.arg(version_id)
order by rv.value_id, rv.id desc;

-- name: InsertExtractedValue :one
insert into extracted_values
  (version_id, attempt_id, field, value_type, value, quote, gap_reason, rejected_quote,
   previous_value_id)
values
  (sqlc.arg(version_id), sqlc.arg(attempt_id), sqlc.arg(field), sqlc.arg(value_type),
   sqlc.narg(value), sqlc.narg(quote), sqlc.narg(gap_reason), sqlc.narg(rejected_quote),
   sqlc.narg(previous_value_id))
returning id;

-- name: InsertCarriedReview :exec
insert into reviews (value_id, decision, corrected_value, note, carried_from_review_id)
values (sqlc.arg(value_id), sqlc.arg(decision), sqlc.narg(corrected_value), sqlc.narg(note),
        sqlc.arg(carried_from_review_id));

-- name: MarkVersionExtracted :exec
update document_versions
set status = 'extracted',
    failure_reason = null,
    extracted_at = now(),
    carried_from_version_id = sqlc.narg(carried_from_version_id)
where id = sqlc.arg(version_id);

-- name: ListUnfinishedVersions :many
select id
from document_versions
where status in ('queued', 'extracting')
order by queued_at;

-- name: ListQueuedVersions :many
select id
from document_versions
where status = 'queued'
order by queued_at;
