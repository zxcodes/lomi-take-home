# Doc review

PDFs go in, an LLM extracts the expected fields with a verbatim quote for each, and a reviewer
approves or corrects every value. When a revised PDF arrives, reviews whose evidence did not
change carry over and only the changed values come back for review.

Brief: [`docs/brief.md`](docs/brief.md). Architecture sketch:
[`docs/arch-tldraw.png`](docs/arch-tldraw.png). UI mocks drawn before each build, including the
ones not picked: [`.mocks/`](.mocks). In one line: **Postgres remembers, Redis
delivers.**

Live: <https://lomilabs-th.farmaan.dev>. One EC2 instance running the same
`docker-compose.yml`, with Caddy on the host for TLS ([`deploy/Caddyfile`](deploy/Caddyfile)).

## Run it

Needs Docker, Node 24 and pnpm.

```sh
pnpm run setup
```

This installs dependencies, creates `.env`, asks for an OpenRouter key
(<https://openrouter.ai/keys>) and starts the stack. It is `pnpm run setup` because plain
`pnpm setup` is pnpm's own command. With Docker alone, this does the same:

```sh
cp .env.example .env      # then set OPENROUTER_API_KEY
docker compose up --build
```

`pnpm db:reset` wipes the database and starts again from the seed.

Open <http://localhost:4000>. `.env.example` uses `openrouter/free`, which is slow and flaky;
set `EXTRACTION_MODEL=anthropic/claude-sonnet-5.5` to judge extraction quality.

What to click first:

1. Three seeded documents go from `queued` to `extracted`. Open the invoice.
2. Left: the parsed text with every quote highlighted. Right: the fields, the selected value's
   evidence, and one action bar. `A` approves, `C` corrects, `J`/`K` move. Review all five.
3. **Upload new version** → `fixtures/documents/invoice-001.v2.pdf`. Three values carry over;
   `due_date` and `total_amount` are pending with the v1 value and review beside them.
4. Switch back to v1: read-only and unchanged.

| Route                          | What it does                                                   |
| ------------------------------ | -------------------------------------------------------------- |
| `POST /documents`              | Multipart `type`, `file`, optional `title`. 202.               |
| `POST /documents/:id/versions` | Multipart `file`. 202. Supersedes an unfinished version.       |
| `GET /documents`               | Paged: `bucket`, `type`, `q`, `sort`, `page`, `pageSize`.      |
| `GET /documents/:id`           | Current version with values. `?version=N` for an older one.    |
| `GET /documents/:id/progress`  | Pending, approved, corrected, carried-over counts.             |
| `POST /values/:id/review`      | `{"decision":"approved"}` or `{"decision":"corrected", …}`.    |
| `POST /documents/:id/approve`  | Approves every pending value that has evidence. Gaps stay.     |
| `POST /documents/:id/retry`    | Requeues a failed current version.                             |
| `POST /documents/:id/type`     | `{"type":"lease"}`. Re-extracts the same PDF as a new version. |

The UI is at `/` and `/review/:id`. Checks: `pnpm check`, `pnpm typecheck`, `pnpm test` (needs
the compose Postgres and Redis), `pnpm build`.

## Layout

```
apps/web             TanStack Start: UI, REST routes, server functions. Enqueues; never calls the LLM.
apps/worker          BullMQ consumer, sweeper, PDF parsing, the model call, the seed.
packages/protocol    Zod contracts shared by web and worker.
packages/extraction  Pure rules: normalisation, evidence check, carry-over decision, prompt.
packages/database    All SQL: SQLC queries and the multi-statement transactions.
db/migrations        dbmate migrations.
```

The split follows what must be provable alone. `packages/extraction` has no I/O, so the evidence
and carry-over rules are tested as plain functions. `packages/database` owns every state
transition, so web and worker cannot disagree about "claimed" or "superseded". Local and
deployed are the same `docker-compose.yml`: no `NODE_ENV` branches, no dev-only substitutes.

## Schema

- **`documents`**: id, type, title.
- **`document_versions`**: one per uploaded PDF, with the bytes, the parsed text, the type it
  was extracted under and a status (`queued`, `extracting`, `extracted`, `failed`,
  `superseded`). The current version is the highest number.
- **`extraction_attempts`**: the job record. Lease, model, prompt, raw response, error. At most
  one `running` attempt per version.
- **`extracted_values`**: unique on `(version_id, field)`. Either a value with its quote or a
  gap with a reason. `previous_value_id` links to the same field in the version it carried from.
- **`reviews`**: append-only; the latest row per value is its review. A correction sits beside
  the extracted value and never overwrites it. A carried review is a new row pointing at the
  one it was copied from.

Each version keeps its own text, so its evidence never depends on a later upload. Nothing is
deleted.

## How extraction is coordinated

Redis holds only BullMQ jobs, and a job is only a version id. Everything else is in Postgres.

1. **Upload** writes the PDF and a `queued` version in one transaction, enqueues best effort,
   and answers 202. It succeeds with Redis down.
2. **Claim**: the worker locks the version and inserts an attempt with a 30s lease, renewed
   every 10s.
3. **Commit** is one transaction that proceeds only if the attempt is still running, its lease
   is live and the version is still `extracting`. Otherwise it writes nothing.
4. **Sweeper**, every 5s, from Postgres alone: expires lapsed leases, fails versions after
   three attempts, and enqueues every queued version.

So a worker restart or a Redis `FLUSHALL` loses nothing: the next sweep re-enqueues. A second
job for the same version finds a live attempt or a finished version and does nothing. Model
errors, timeouts and incomplete answers fail the attempt with the prompt and raw response
stored; three failed attempts end in `failed` with a Retry button.

## Open decisions

- **"Unchanged"**: a review carries only if the previous quote is still in the new version's
  text and the value is equal. Text is compared after NFKC and whitespace collapsing, as a
  substring, so the document can reflow. The anchor is the document, never two model outputs.
  A value the model formats differently (say, another letter case) counts as changed and comes
  back pending: an extra review is the safe side. A confirmed gap is also asked again.
- **Evidence**: the same substring check against that version's own text. A missing quote
  makes the value a gap with a reason; the rejected quote is kept for the reviewer.
- **New version mid-extraction: supersede.** The new version is current at once; the old
  attempt is cancelled in the same transaction, so its late result cannot commit.
- **Wrong type**: changing it re-extracts the same PDF as a new version. Each version keeps its
  type, and reviews carry from the latest version of the same type. No auto-detection: it would
  be a second model call before extraction, and a wrong guess would still need this action.
- **Approve all** skips gaps: confirming a missing value is a decision made one at a time.
- **Polling**, only while a version is queued or extracting. Status changes a few times per
  document.
- **PDF bytes in Postgres**: one system of record at this size.
- **Retries are counted in Postgres**, not BullMQ, where the user-visible outcome lives.

## Tests

`pnpm test`: 29 pure tests of normalisation, evidence and carry-over on the fixture PDFs, and
25 that run the real pipeline against Postgres and Redis with only the model faked. They cover
a hallucinated quote, double extraction, lease expiry and the three-attempt limit, late commits,
the invoice v1→v2 carry-over, recovery after the queue is emptied, and a type change.

## What was cut

- No tests of the HTTP routes or the UI; both were exercised by hand.
- No authentication and no reviewer identity on reviews.
- Why a value stayed pending ("quote gone" or "value changed") is shown but not stored.
- Short quotes are weak evidence: `4` matches almost anywhere. Next: require the value inside
  the quote.
- No retry backoff beyond the 5s sweep.
- The document pane shows parsed text, not the rendered PDF.
- No delete or archive for documents.

## At 10,000 documents

- PDF bytes move to object storage.
- The list aggregates progress on every read (about 0.7s at 10,000): keep per-version counts
  updated on review.
- Batch the sweeper with `SKIP LOCKED`; it takes one transaction per unfinished version.
- More workers (the lease model allows it) with per-provider rate limiting and backoff.
- Chunked extraction and page-level quote locations for long documents.
- Archive `extraction_attempts`: prompts and raw responses are most of the data.
