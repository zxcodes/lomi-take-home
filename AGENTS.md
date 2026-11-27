# Doc review agent rules

## Brief and scope

- `docs/brief.md` is the brief. Its deadline, required behaviours and evaluation notes bind every
  change. The owner's architecture diagram is `docs/arch-tldraw.png`.
- A smaller thing done well beats everything half-done. Cut scope deliberately, and record each
  cut and its reason for the README's "What you cut" section in the change that makes it.
- Never create planning, handoff or status docs. The submitted README is the only write-up.

## Invariants

Postgres remembers, Redis delivers. Each rule exists because the brief tests it.

- Postgres is the system of record: documents, versions, parsed text, attempts, values, reviews.
  Redis and BullMQ only deliver job ids. Never store anything in Redis that must survive.
- Enqueue is best effort. Nothing may depend on a Redis job existing: the sweeper finds queued
  versions and expired leases in Postgres and re-enqueues them, which is what survives a restart
  or `FLUSHALL`.
- Uploads never wait on the LLM: save the PDF and a queued version in Postgres, enqueue, return 202.
- `extraction_attempts` is the job record: lease, prompt, raw response, outcome. A worker claims
  a 30s lease and renews it every 10s. An expired lease is requeued automatically up to 3
  attempts, then the version is `failed` with a Retry action.
- A worker commits only while it still owns the attempt. Check ownership in the same transaction
  as the write; a lost lease or superseded version writes nothing.
- Values are unique on (version, field) and are written with the attempt's outcome in one
  transaction. Extracting the same version twice never duplicates values.
- Evidence is validated verbatim against that version's own parsed text: equal after collapsing
  whitespace and Unicode normalisation. A quote that is not in the text, or a field the LLM cannot
  find, is a gap: `null` plus a reason. Never keep an unverified value.
- Carry-over: a v1 review carries to v2 only if v1's quote is still in v2's text and the value is
  equal. Otherwise the v2 value is pending, shown with v1's value and review beside it. Never
  compare two LLM outputs.
- Supersede: a new version becomes current and is queued at once; the previous attempt is
  cancelled and its late result cannot touch the new version. The new version carries from the
  latest extracted version.
- Nothing from an old version is deleted. Old versions stay readable and read-only.
- Store the prompt and raw response on every attempt, including failed ones.
- A failure is a state, not an exception: LLM, parsing and validation errors end in a visible
  `failed` that can be retried.

## Parity

What runs locally runs on the deployed host. No workarounds; everything is reproducible locally.

- One `docker-compose.yml` runs locally and on EC2 behind Caddy, with the same Dockerfiles and
  images. Production adds only TLS termination and real secrets, never a different code path.
  No `profiles` or override files.
- No `NODE_ENV` or `if (dev)` branches that change behaviour. No dev-only substitutes: no
  in-memory queue, SQLite, fake Redis or mock LLM in the running app. The LLM is faked only
  inside tests.
- Configuration comes only from environment variables listed in `.env.example`, validated with
  Zod at startup. A missing variable fails startup; never fall back to a default in code.
- Pin runtime versions once (`.node-version`, `packageManager`, image tags with digests).
  Dockerfiles use the same versions and `pnpm install --frozen-lockfile`.
- Migrations and seeding run the same way everywhere: the compose `migrate` service, then the
  seed service.
- `pnpm dev` is a watch-mode convenience against the compose Postgres and Redis and proves
  nothing. A change is verified only when exercised through `docker compose up --build`.
- Reproduce any bug seen on the deployed host locally in compose before fixing it.

## Mock first

Every UI change or new user-facing feature starts with mocks, then the build:

1. Write a self-contained HTML file in the repo's ignored `.mocks/` folder: Geist, the app's
   tokens with a dark/light toggle, 2–4 variants side by side or behind a switcher, real copy
   from `fixtures/`, and every state: empty, queued, extracting, failed, gaps, carried over,
   changed with previous value, many items.
2. Give the owner the `file://` path. Never publish mocks as hosted artifacts.
3. Build only the variant the owner picks.

## Package boundaries

Scope `@doc-review/*`. Packages are source-only: no build step, no barrel files, no thin
wrappers.

- `apps/web`: UI, REST routes and server functions. Enqueues jobs; never calls the LLM.
- `apps/worker`: BullMQ consumer, sweeper, PDF parsing, LLM call. Serves no HTTP beyond a health
  check.
- `packages/protocol`: runtime-neutral Zod contracts shared by web and worker. No I/O.
- `packages/extraction`: pure text normalisation, evidence check, carry-over decision and prompt
  building. No I/O, database or Redis, so these rules are unit-testable.
- `packages/database`: the typed side of the dbmate migrations: SQLC queries and the postgres.js
  client. All SQL lives here. Never imported by browser code.

## Database and SQLC

- `dbmate` owns migrations: `pnpm db:new <name>`, run in the pinned compose dbmate image; never
  rewrite an applied migration. Migrations apply through the compose `migrate` service;
  `pnpm db:migrate` runs it, then regenerates `db/schema.sql` with the same image's pg_dump, never
  the host's. Never edit it by hand.
- Every new or changed query is a named SQLC query with generated types. Run `pnpm sqlgen`
  twice; the second run must leave no diff. It fails on any sqlc other than the pinned version.
- Never edit generated files. Keep generated queries out of browser code.

## Code and UI

- Strict TypeScript checked by tsrs inside oxlint (`pnpm check`), Zod at trust boundaries (reuse
  existing schemas), Oxfmt/Oxlint, Hugeicons, feature-first folders.
- No lint suppressions (`oxlint-disable`, `eslint-disable`) and no warnings: `pnpm check` fails
  on either. Fix the code; if a rule is wrong for a context, scope it in `oxlint.config.ts` with
  a comment saying why.
- `DESIGN.md` becomes the binding visual contract once the owner picks the first mock. Primitives
  own appearance, consumers own placement; never restyle shadcn primitives or silence the
  `@shadcn/lint` rules. Use shadcn equivalents first (Card, Empty, Alert, Field).
- Copy: no decorative `...`/`…`; stable action labels; keep queued, failed and gap states
  visible with their reasons.

## TanStack routing and data

- One `QueryClient` owns server data. Loaders only warm the cache with
  `ensureQueryData(xQueryOptions())`; components read the same options. Query factories live
  with their feature.
- Refresh by invalidating query keys, not `router.invalidate()`.
- The UI polls with `refetchInterval` only while a version is `queued` or `extracting`, then
  stops. Polling, not streaming: status changes a few times per document.
- Skeletons are immediate: every route has a matching `pendingComponent`. Never preserve
  inferred types by casting.

## React state

- Server data lives in loaders and TanStack Query, never in `useState` filled by an effect.
- Mutations own progress, results and errors; don't mirror them in local flags. Separate a
  failed write from a successful write whose refresh failed.
- Local state is for drafts, selections and overlays. `useEffect` only synchronises with
  external systems.

## Git

- Never create or use worktrees, including from subagents.
- Group commits by concern, one concern each, with an imperative subject.
- Never push or force-push unless the owner asks.
- Agent session logs are submitted as a public gist, never committed.

## Verification

Tests only check the case someone already thought of. Proof comes from exercising a change, and
the suite stays a small guard on what must never silently break.

- Every change: `pnpm check` and `git diff --check`. Export or dependency changes add
  `pnpm knip`; schema or query changes add `pnpm sqlgen` twice; dependency or Dockerfile changes
  add `pnpm build`.
- Then prove the change in the compose stack (`docker compose up --build`): upload, watch the
  status, review. Say what you exercised and what you saw.
- Tests are required for the core, where a wrong answer is invisible:
  - evidence validation: a quote not in the version's text becomes a gap with a reason;
  - idempotent extraction: the same version extracted twice leaves no duplicate values;
  - lease expiry, sweeper recovery and the 3-attempt limit ending in `failed`;
  - a late commit from a lost lease or a superseded version writes nothing;
  - carry-over on the v1→v2 invoice fixture leaves exactly the changed fields pending;
  - recovery after Redis `FLUSHALL`: every queued or mid-extraction version completes or is
    visibly retryable.
- Core tests run against the real Postgres and Redis from compose; only the LLM is faked. Assert
  an observable outcome that a plausible broken implementation would fail. Never turn missing
  infrastructure into a pass.
- Never write tests that restate schemas, markup or call counts, or that render components with
  mocked server functions.
- Report proof gaps honestly.

## Tools

- Local ports, bound to 127.0.0.1: web 4000, Postgres 54330, Redis 63790. The owner's other app
  holds port 3000; never touch it.
- Host-side tools use `DATABASE_URL`/`REDIS_URL` from `.env`; services inside compose reach
  `postgres:5432` and `redis:6379`.
- Browser checks run only when the owner asks; otherwise say the UI change was not
  browser-checked.
