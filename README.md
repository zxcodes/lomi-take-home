# Doc review

PDFs go in, an LLM extracts the expected fields with a verbatim quote for each, and a reviewer
approves or corrects every value. When a revised PDF arrives, reviews whose evidence did not
change carry over and only the changed values come back for review.

The assignment brief is [`docs/brief.md`](docs/brief.md). The architecture sketch this was built
from is [`docs/arch-tldraw.png`](docs/arch-tldraw.png). The one-line version: **Postgres
remembers, Redis delivers.**

## Run it

```sh
pnpm run setup
```

That installs dependencies, copies `.env.example` to `.env`, asks for an OpenRouter key
(<https://openrouter.ai/keys>) if `.env` has none, and starts the stack with
`docker compose up --build --detach --wait`. It needs Node 24, pnpm and Docker. It is `pnpm run
setup` because plain `pnpm setup` is pnpm's own command. By hand, the same thing is:

```sh
cp .env.example .env      # then set OPENROUTER_API_KEY
docker compose up --build
```

`pnpm db:reset` drops the database volume and starts again from the three seeded documents.

Open <http://localhost:4000>. Compose starts Postgres and Redis, applies migrations, seeds
version 1 of the three fixture documents as `queued`, then starts `web` and `worker`. Compose
refuses to start without `OPENROUTER_API_KEY`: a worker that cannot call the model would only
produce failed documents.

`EXTRACTION_MODEL` is any OpenRouter model id with structured outputs. `.env.example` uses
`openrouter/free` to keep local runs free; the deployed host sets `anthropic/claude-sonnet-5.5`.
Free models are slower and flakier, so use Sonnet when judging extraction quality.

What to click first:

1. The list shows the three seeded documents moving from `queued` to `extracted`. Open the
   invoice.
2. Left pane: the parsed text with every quote highlighted. Right pane: the fields, the selected
   value with its evidence, and one action bar. `A` approves, `C` corrects, `J`/`K` move.
   Approve or correct all five values.
3. Press **Upload new version** and choose `fixtures/documents/invoice-001.v2.pdf`. When it is
   extracted, three values are marked carried over, and `due_date` and `total_amount` are pending
   with the v1 value and its review beside them.
4. Use the version switcher to open v1 again: it is read-only and unchanged.

The API sits at the brief's paths on the same origin:

| Route                          | What it does                                                                             |
| ------------------------------ | ---------------------------------------------------------------------------------------- |
| `POST /documents`              | Multipart `type`, `file`, optional `title`. 202 with the document id.                    |
| `POST /documents/:id/versions` | Multipart `file`. 202. Supersedes an unfinished version.                                 |
| `GET /documents`               | Paged list: `bucket`, `type`, `q`, `sort`, `page`, `pageSize`. Items, total, counts.     |
| `GET /documents/:id`           | Current version, status and values. `?version=N` reads an older one.                     |
| `GET /documents/:id/progress`  | Pending, approved, corrected and carried-over counts.                                    |
| `POST /values/:id/review`      | `{"decision":"approved"}` or `{"decision":"corrected","correctedValue":"…","note":"…"}`. |
| `POST /documents/:id/retry`    | Requeues a failed current version.                                                       |
| `POST /documents/:id/type`     | `{"type":"lease"}`. 202. Re-extracts the same PDF under the new type as a new version.   |

The UI pages are `/` and `/review/:id`, so they do not collide with the JSON routes.

Development, with Node 24 and pnpm:

```sh
pnpm install
pnpm check       # format, type-aware lint, no lint suppressions
pnpm typecheck
pnpm test        # needs the compose Postgres and Redis running
pnpm build
```

## Layout

```
apps/web             TanStack Start: the UI, the REST routes, server functions. Enqueues; never calls the LLM.
apps/worker          BullMQ consumer, sweeper, PDF parsing, the model call, the seed entry.
packages/protocol    Zod contracts shared by web and worker: HTTP shapes, the queue job, expected fields.
packages/extraction  Pure rules: text normalisation, evidence check, carry-over decision, prompt.
packages/database    All SQL: SQLC queries, the postgres.js client, the multi-statement transactions.
db/migrations        dbmate migrations; db/schema.sql is the dump.
```

The split follows what must be provable on its own. `packages/extraction` has no I/O, so the two
rules a reviewer's trust rests on (is this quote in the text, does this review carry) are tested
as plain functions against text parsed from the real fixture PDFs. `packages/database` holds
every state transition as a transaction, so web and worker cannot disagree about what "claimed"
or "superseded" means. Packages are source-only: no build step and no barrel files. Turbo runs
`lint`, `typecheck`, `test` and `build` per package, and the two apps build into the images that
compose runs.

Local and deployed are the same thing: one `docker-compose.yml`, images pinned by digest,
configuration only from environment variables validated at startup, no `NODE_ENV` branches and no
dev-only substitutes. The LLM is faked only inside tests.

## Schema

Five tables ([`db/migrations`](db/migrations)).

- **`documents`**: id, type, title.
- **`document_versions`**: one row per uploaded PDF, with the PDF bytes, the parsed text, the
  document type it was extracted under and a
  status (`queued`, `extracting`, `extracted`, `failed`, `superseded`). The current version is
  the highest version number; there is no pointer to keep in step.
- **`extraction_attempts`**: the job record. Lease token and expiry, model, prompt, raw response,
  error, outcome. A partial unique index allows one `running` attempt per version.
- **`extracted_values`**: unique on `(version_id, field)`. A row is either a value with its quote
  or a gap with a reason; check constraints make anything else impossible. `previous_value_id`
  links to the same field in the version it carried from.
- **`reviews`**: append-only. The latest row per value is its current review. A correction lives
  beside the extracted value and never overwrites it, so what the model said and what the
  reviewer decided are both kept. A carried review is a new row on the new value that points at
  the review it was copied from.

Each version stores its own parsed text, so evidence checks and the review screen for version N
always use version N's text, whatever arrives later. Nothing is ever deleted.

## How extraction is coordinated

Redis holds only BullMQ jobs, and a job is only a version id. Everything a user can see lives in
Postgres: status, attempts, values, reviews, failure reasons.

1. **Upload** writes the PDF and a `queued` version in one transaction, then enqueues the id best
   effort with a one second bound, and answers 202. If Redis is down the upload still succeeds.
2. **Claim**: the worker locks the version row and inserts an attempt with a 30s lease, renewed
   every 10s. A version that already has a live attempt is skipped.
3. **Commit** is one transaction that first flips the attempt to `succeeded` only if the id and
   token match, it is still `running`, the lease has not expired and the version is still
   `extracting`. Zero rows means the worker lost ownership and it writes nothing. Otherwise the
   values, carried reviews and the `extracted` status are written together.
4. **Sweeper** runs every 5s from Postgres alone: it expires lapsed leases, fails versions that
   used three attempts, puts orphaned `extracting` versions back to `queued`, then enqueues every
   queued version.

What follows from that:

- **Restart mid-extraction**: the lease lapses, the sweeper requeues, another attempt runs.
  After three attempts the version is `failed` with the last error and a Retry button.
- **Redis `FLUSHALL`**: nothing of record is lost, and the next sweep re-enqueues every queued
  version. Redis runs with persistence off to keep that honest.
- **Extracting twice**: a second job for the same version finds a live attempt or a finished
  version and does nothing. The unique constraint on `(version_id, field)` is the backstop.
- **Failure is a state**: model errors, timeouts and invalid output fail the attempt with the
  prompt and raw response stored, and retry up to three attempts. A PDF that cannot be parsed
  fails at once, since the same bytes cannot do better. Retry resets the count.
- **An incomplete answer is a failure, not a finding.** If the model leaves expected fields out
  of its reply, the attempt fails and is retried; storing it would turn a model hiccup into gaps
  a reviewer might confirm. A field the model returns as null with a reason is a real gap.
- **Postgres down**: nothing can be claimed or committed; the worker's health check goes stale
  and it resumes when Postgres returns.

## The open decisions

- **What "unchanged" means.** A review carries from the previous extracted version only if the
  previous quote still appears in the new version's text and the extracted value is equal. Text
  is compared after Unicode NFKC and whitespace collapsing, as a substring, so the document can
  reflow or gain paragraphs without disturbing anything. The anchor is the document text, not a
  comparison of two model outputs: value equality can only block a carry, never grant one.
  Otherwise the value is pending with the previous value and review shown beside it.
- **Evidence validation.** The same normalised substring check against that version's own text.
  A quote that is not there, a value with no quote or a field returned twice
  becomes a gap with a reason; a rejected quote is kept for the reviewer to see.
- **A new version while the previous is extracting: supersede.** The new version becomes current
  and queued at once. The old version is marked `superseded` and its attempt cancelled in the
  same transaction, so its late result fails the commit guard. The new version carries from the
  latest version that did finish extracting. Rejecting would make the uploader wait on work
  nobody wants; queueing behind it would spend a model call on a stale document.
- **A wrong type is fixed by re-extracting, not editing.** The type decides which fields are
  extracted, so changing it queues a new version from the same PDF under the new type, through
  the same supersede path as an upload. Each version records its own type, so the old version
  stays readable as what it was. Reviews carry from the latest extracted version of the same
  type, so changing the type and back loses nothing. The type is not detected automatically:
  that would be a second model call with its own failure state before extraction, and a wrong
  guess would still need this action.
- **Corrections are annotations.** `value` is always what the model extracted; the review holds
  the corrected value. Approving a gap confirms the document has no such value.
- **Progress counts are disjoint.** A carried-over value counts as carried over, not as approved
  or corrected, so the four counts sum to the total.
- **The UI polls** every few seconds, and only while a version is `queued` or `extracting`.
  Status changes a handful of times per document; a stream would add a connection to manage and
  a second source of truth for no visible gain.
- **PDF bytes in Postgres.** One system of record, no object store to run for one-page files.
- **Retries are driven by Postgres**, not BullMQ. BullMQ retries are off; the attempt count and
  the limit live where the user-visible outcome lives.

## Tests

`pnpm test` runs 54 tests. The 29 in `packages/extraction` cover normalisation, the evidence
check and the carry-over decision on the fixture PDFs. The 25 in `apps/worker` run the real
pipeline against the compose Postgres and Redis with only the model call faked, each file in its
own throwaway database:

- a hallucinated quote is stored as a gap with its reason;
- the same version extracted twice, including two racing workers, leaves one value per field;
- a lapsed lease is swept and re-run, three attempts end in `failed`, and Retry recovers it;
- a late commit from a lost lease or a superseded version writes nothing;
- invoice v1 to v2 leaves exactly `due_date` and `total_amount` pending;
- after the queue is emptied mid-extraction, every version still ends extracted;
- a type change re-extracts under the new type, leaves the old version untouched, and carries
  reviews when the type is changed back.

Each rule was broken on purpose once to confirm its test fails.

## What was cut, and what comes next

- **No automated tests of the HTTP routes or the UI.** The routes were exercised by hand with
  curl against the running stack; the core rules they call are the tested part.
- **No authentication and no reviewer identity** on reviews.
- **The reason a value stayed pending is not stored.** The UI shows the previous value beside
  the new one, but "quote gone" and "value changed" are not distinguished in the data.
- **Short quotes are a weak spot.** Substring matching has no word boundaries, so a quote like
  `4` matches almost anywhere. The prompt asks for the passage including its label; a minimum
  quote length or a check that the value appears inside the quote would be the next step.
- **No retry backoff**: retries are spaced only by the 5s sweep.
- **The document pane shows parsed text, not the rendered PDF.**

## At 10,000 documents

- Move PDF bytes to object storage and keep a key in Postgres; `bytea` bloats backups and the
  buffer cache.
- The sweeper takes one transaction per unfinished version. Batch it with `SKIP LOCKED` and
  enqueue with a pipeline.
- The list is paged, but every read aggregates progress per version: about 0.7s at 10,000
  documents. Keep the counts in a per-version summary updated on review instead.
- Run several workers; the lease model already allows it. Add per-provider rate limiting and
  backoff, since the model becomes the bottleneck.
- Larger documents need chunked extraction and page-level quote locations.
- Partition or archive `extraction_attempts`: prompts and raw responses are the bulk of the data.
