import type { createPostgresClient } from "@doc-review/database/client";
import {
  type AttemptLease,
  claimVersion,
  commitExtraction,
  failAttempt,
  type FailureKind,
} from "@doc-review/database/extraction";
import {
  getVersionSource,
  recordPrompt,
  recordRawResponse,
  renewLease,
  storeParsedText,
} from "@doc-review/database/queries/extraction";
import { ModelOutput } from "@doc-review/extraction/model-output";
import { normaliseText } from "@doc-review/extraction/normalise";
import { buildExtractionPrompt, type ExtractionPrompt } from "@doc-review/extraction/prompt";
import { validateModelOutput } from "@doc-review/extraction/validation";
import { EXPECTED_FIELDS } from "@doc-review/protocol/expected-fields";
import { z } from "zod";

import { describeError, type Log } from "./log.ts";
import { type CallModel, ModelCallError } from "./model.ts";
import { parsePdf } from "./pdf.ts";

type Sql = ReturnType<typeof createPostgresClient>;

/** How long an attempt owns its version without renewing. */
const LEASE_MS = 30_000;
/** Renewal period: two renewals can fail before the lease lapses. */
const LEASE_RENEW_MS = 10_000;
/** Longest wait for the model; the lease is renewed meanwhile. */
const MODEL_TIMEOUT_MS = 120_000;

export type ExtractionTiming = {
  readonly leaseMs: number;
  readonly renewMs: number;
  readonly modelTimeoutMs: number;
};

export const EXTRACTION_TIMING: ExtractionTiming = {
  leaseMs: LEASE_MS,
  renewMs: LEASE_RENEW_MS,
  modelTimeoutMs: MODEL_TIMEOUT_MS,
};

export type ExtractionDeps = {
  readonly sql: Sql;
  readonly callModel: CallModel;
  /** Stored on each attempt: the model id the call asks for. */
  readonly modelId: string;
  readonly timing: ExtractionTiming;
  readonly log: Log;
};

export type ExtractionOutcome =
  /** Done, failed, superseded or unknown: nothing to do. */
  | "finished"
  /** Another attempt holds a live lease. */
  | "busy"
  /** The attempt limit was already used: the version is now failed. */
  | "exhausted"
  | "extracted"
  /** This attempt failed; the version is queued again or failed, as the limit decides. */
  | "failed"
  /** The lease or the version moved on before the result: nothing was written. */
  | "lost";

class LeaseLostError extends Error {
  constructor() {
    super("The attempt lost its lease.");
    this.name = "LeaseLostError";
  }
}

// Renews the lease until stopped. A renewal that matches no row means the lease is gone
// (expired, cancelled by a new version, or failed by the sweeper): the signal aborts so the
// model call stops and nothing more is written. A renewal that errors (Postgres briefly away)
// is tried again on the next tick; if the lease lapses meanwhile, that tick finds no row.
function keepLease(deps: ExtractionDeps, lease: AttemptLease) {
  const lost = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;
  const tick = async () => {
    try {
      const renewed = await renewLease(deps.sql, { ...lease, leaseMs: deps.timing.leaseMs });
      if (renewed === null) {
        deps.log("lease_lost", { attemptId: lease.attemptId });
        lost.abort(new LeaseLostError());
        return;
      }
    } catch (error) {
      deps.log("lease_renew_failed", { attemptId: lease.attemptId, error: describeError(error) });
    }
    if (!stopped) timer = setTimeout(() => void tick(), deps.timing.renewMs);
  };
  timer = setTimeout(() => void tick(), deps.timing.renewMs);
  return {
    signal: lost.signal,
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}

function formatPrompt(prompt: ExtractionPrompt): string {
  return `[system]\n${prompt.system}\n\n[user]\n${prompt.user}`;
}

type ParsedOutput =
  | { readonly ok: true; readonly output: ModelOutput }
  | { readonly ok: false; readonly error: string };

// A NUL in a value or quote cannot be stored, and the text it is checked against has none.
function withoutNul(text: string | null): string | null {
  return text?.replaceAll("\u0000", "") ?? null;
}

function parseModelOutput(raw: string): ParsedOutput {
  let json: ReturnType<typeof JSON.parse>;
  try {
    json = JSON.parse(raw);
  } catch (error) {
    return { ok: false, error: `The model output is not JSON: ${describeError(error)}` };
  }
  const parsed = ModelOutput.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      error: `The model output does not match the schema: ${z.prettifyError(parsed.error)}`,
    };
  }
  return {
    ok: true,
    output: {
      fields: parsed.data.fields.map((entry) => ({
        field: entry.field,
        value: withoutNul(entry.value),
        quote: withoutNul(entry.quote),
        reason: withoutNul(entry.reason),
      })),
    },
  };
}

/**
 * One attempt at a version: claim it, parse the PDF once, ask the model, check every quote
 * against this version's text and commit, renewing the lease throughout. Every failure ends as
 * a state in Postgres, unforeseen errors included; it throws only when Postgres cannot be
 * written at all, and then the lease lapses and the sweeper recovers the version.
 */
export async function extractVersion(
  deps: ExtractionDeps,
  versionId: string,
): Promise<ExtractionOutcome> {
  const claimed = await claimVersion(deps.sql, versionId, deps.timing.leaseMs);
  if (claimed.outcome !== "claimed") {
    deps.log("claim_skipped", { versionId, outcome: claimed.outcome });
    return claimed.outcome;
  }
  const { claim } = claimed;
  const lease: AttemptLease = { attemptId: claim.attemptId, leaseToken: claim.leaseToken };
  const fields = { versionId, attemptId: claim.attemptId, attemptNo: claim.attemptNo };
  deps.log("attempt_started", fields);

  const fail = async (kind: FailureKind, error: string, rawResponse: string | null) => {
    const written = await failAttempt(deps.sql, lease, { kind, error, rawResponse });
    deps.log("attempt_failed", { ...fields, error, outcome: written });
    return written === "written" ? "failed" : "lost";
  };

  const keeper = keepLease(deps, lease);
  try {
    const source = await getVersionSource(deps.sql, { versionId });
    // Unreachable: the claim just locked this row, and versions are never deleted.
    if (source === null) throw new Error(`Version ${versionId} vanished after its claim`);

    let text = source.parsedText;
    if (text === null) {
      try {
        text = await parsePdf(source.pdf);
      } catch (error) {
        return await fail(
          "permanent",
          `The PDF could not be parsed: ${describeError(error)}`,
          null,
        );
      }
      if (normaliseText(text) === "") {
        return await fail(
          "permanent",
          "The PDF has no text layer to extract from (it may be a scanned image).",
          null,
        );
      }
      await storeParsedText(deps.sql, { ...lease, parsedText: text });
    }

    const expected = EXPECTED_FIELDS[claim.documentType];
    const prompt = buildExtractionPrompt(claim.documentType, expected, text);
    const recorded = await recordPrompt(deps.sql, {
      ...lease,
      model: deps.modelId,
      prompt: formatPrompt(prompt),
    });
    if (recorded === null) return "lost";

    const timeout = AbortSignal.timeout(deps.timing.modelTimeoutMs);
    let raw: string;
    try {
      raw = await deps.callModel(prompt, AbortSignal.any([keeper.signal, timeout]));
    } catch (error) {
      if (keeper.signal.aborted) return "lost";
      const message = timeout.aborted
        ? `The model did not answer within ${deps.timing.modelTimeoutMs / 1_000}s.`
        : `The model call failed: ${describeError(error)}`;
      return await fail("retryable", message, error instanceof ModelCallError ? error.raw : null);
    }
    if (keeper.signal.aborted) return "lost";
    // Postgres text cannot hold NUL; keep the rest of the response for debugging.
    raw = raw.replaceAll("\u0000", "\uFFFD");
    if ((await recordRawResponse(deps.sql, { ...lease, rawResponse: raw })) === null) return "lost";

    const parsed = parseModelOutput(raw);
    if (!parsed.ok) return await fail("retryable", parsed.error, raw);

    // The prompt asks for every field, with null where the document has none. An answer that
    // leaves fields out is an incomplete reply, not a finding: storing it would turn a model
    // hiccup into gaps a reviewer might confirm. It is retried like any other bad output.
    const returned = new Set(parsed.output.fields.map((entry) => entry.field));
    const missing = expected.filter((field) => !returned.has(field.field));
    if (missing.length > 0) {
      return await fail(
        "retryable",
        `The model returned ${expected.length - missing.length} of ${expected.length} expected fields (missing: ${missing.map((field) => field.field).join(", ")}).`,
        raw,
      );
    }

    const results = validateModelOutput(expected, parsed.output, text);
    const written = await commitExtraction(deps.sql, lease, {
      results,
      parsedText: text,
      rawResponse: raw,
    });
    const outcome = written === "written" ? "extracted" : "lost";
    deps.log("attempt_finished", { ...fields, outcome });
    return outcome;
  } catch (error) {
    // Anything unforeseen (a value Postgres rejects, a bug) still ends as a visible failure
    // with its real cause, instead of an attempt that sits until its lease lapses. If Postgres
    // itself is gone this write throws too, and the sweeper recovers the version later.
    return await fail("retryable", `Unexpected error: ${describeError(error)}`, null);
  } finally {
    keeper.stop();
  }
}
