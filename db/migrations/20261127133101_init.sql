-- migrate:up
create table documents (
  -- Text so the seeded fixtures keep their manifest ids; uploads get a generated id.
  id          text primary key,
  type        text not null check (type in ('invoice', 'lease', 'market_report')),
  title       text not null,
  created_at  timestamptz not null default now()
);

-- The current version of a document is its highest version number.
create table document_versions (
  id              uuid primary key default uuidv7(),
  document_id     text not null references documents (id),
  version         integer not null check (version > 0),
  file_name       text not null,
  pdf             bytea not null,
  -- Written once by the worker. Evidence for this version is checked against this text only.
  parsed_text     text,
  status          text not null default 'queued'
                  check (status in ('queued', 'extracting', 'extracted', 'failed', 'superseded')),
  failure_reason  text,
  -- Reset by Retry. The attempt limit counts attempts started since this time.
  queued_at       timestamptz not null default now(),
  carried_from_version_id uuid references document_versions (id),
  created_at      timestamptz not null default now(),
  extracted_at    timestamptz,
  unique (document_id, version),
  check ((status = 'failed') = (failure_reason is not null))
);

-- What the sweeper scans: work that is not finished.
create index document_versions_unfinished on document_versions (queued_at)
  where status in ('queued', 'extracting');

-- The job record. A worker owns a version only while its attempt is running, its lease token
-- matches and the lease has not expired.
create table extraction_attempts (
  id                uuid primary key default uuidv7(),
  version_id        uuid not null references document_versions (id),
  attempt_no        integer not null check (attempt_no > 0),
  state             text not null default 'running'
                    check (state in ('running', 'succeeded', 'failed', 'expired', 'cancelled')),
  lease_token       uuid not null,
  lease_expires_at  timestamptz not null,
  model             text,
  prompt            text,
  raw_response      text,
  error             text,
  started_at        timestamptz not null default now(),
  finished_at       timestamptz,
  unique (version_id, attempt_no)
);

-- At most one live owner per version: a second claim cannot insert.
create unique index extraction_attempts_one_running on extraction_attempts (version_id)
  where state = 'running';

-- One row per (version, field): either a value with its quote, or a gap with a reason.
create table extracted_values (
  id                 uuid primary key default uuidv7(),
  version_id         uuid not null references document_versions (id),
  attempt_id         uuid not null references extraction_attempts (id),
  field              text not null,
  value_type         text not null check (value_type in ('string', 'date', 'money', 'number', 'percent')),
  value              text,
  quote              text,
  gap_reason         text,
  -- What the model quoted when validation dropped the value.
  rejected_quote     text,
  -- The same field in the version this one carried from.
  previous_value_id  uuid references extracted_values (id),
  created_at         timestamptz not null default now(),
  unique (version_id, field),
  check ((value is null) = (gap_reason is not null)),
  check (value is null or quote is not null)
);

-- Append-only. The latest row per value is its current review; a correction lives beside the
-- extracted value and never overwrites it.
create table reviews (
  id                     bigint generated always as identity primary key,
  value_id               uuid not null references extracted_values (id),
  decision               text not null check (decision in ('approved', 'corrected')),
  corrected_value        text,
  note                   text,
  -- Set when this review was copied from the previous version's review by carry-over.
  carried_from_review_id bigint references reviews (id),
  created_at             timestamptz not null default now(),
  check ((decision = 'corrected') = (corrected_value is not null))
);

create index reviews_latest on reviews (value_id, id desc);

-- migrate:down
drop table reviews;
drop table extracted_values;
drop table extraction_attempts;
drop table document_versions;
drop table documents;
