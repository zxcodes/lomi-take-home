import { ModelOutput } from "@doc-review/extraction/model-output";
import type { ExtractionPrompt } from "@doc-review/extraction/prompt";
import { chat, EventType } from "@tanstack/ai";
import { createOpenRouterText } from "@tanstack/ai-openrouter";

import { describeError } from "./log.ts";

/**
 * The one call to the model: the prompt in, the model's raw structured-output text out. The
 * worker parses and validates the text itself, so a fake in tests replaces only this. It must
 * stop when `signal` aborts.
 */
export type CallModel = (prompt: ExtractionPrompt, signal: AbortSignal) => Promise<string>;

/** A failed model call, with whatever text the model sent before it failed. */
export class ModelCallError extends Error {
  readonly raw: string | null;

  constructor(message: string, raw: string | null) {
    super(message);
    this.name = "ModelCallError";
    this.raw = raw;
  }
}

type OpenRouterModelId = Parameters<typeof createOpenRouterText>[0];

/** The model through TanStack AI's OpenRouter adapter, asking for `ModelOutput` as JSON schema. */
export function openRouterModel(apiKey: string, modelId: string): CallModel {
  // SAFETY: the adapter's model type is a snapshot of OpenRouter's catalog, used only to narrow
  // per-model options, which this call does not set. OpenRouter accepts any id it routes (the
  // id comes from EXTRACTION_MODEL), and an unknown id gets the adapter's generic options.
  const adapter = createOpenRouterText(modelId as OpenRouterModelId, apiKey);

  return async (prompt, signal) => {
    const abortController = new AbortController();
    const abort = () => abortController.abort(signal.reason);
    if (signal.aborted) abort();
    signal.addEventListener("abort", abort, { once: true });
    let streamed = "";
    let complete: string | null = null;
    let runError: string | null = null;
    // A provider error's body (status, message, provider metadata), kept as the raw response.
    let errorBody: string | null = null;
    try {
      // Streamed so the raw text is kept on success too; the awaited form returns only the
      // parsed object. OpenRouter sends `ModelOutput` as a strict json_schema response format.
      const stream = chat({
        adapter,
        threadId: crypto.randomUUID(),
        systemPrompts: [prompt.system],
        messages: [{ role: "user", content: prompt.user }],
        outputSchema: ModelOutput,
        stream: true,
        abortController,
      });
      for await (const chunk of stream) {
        if (chunk.type === EventType.TEXT_MESSAGE_CONTENT) streamed += chunk.delta;
        else if (chunk.type === EventType.RUN_ERROR) {
          runError = chunk.message;
          if (chunk.rawEvent !== undefined) errorBody = JSON.stringify(chunk.rawEvent);
        } else if (chunk.type === EventType.CUSTOM && chunk.name === "structured-output.complete") {
          complete = chunk.value.raw;
        }
      }
    } catch (error) {
      throw new ModelCallError(describeError(error), streamed === "" ? null : streamed);
    } finally {
      signal.removeEventListener("abort", abort);
    }
    signal.throwIfAborted();
    const raw = complete ?? (streamed === "" ? null : streamed);
    if (runError !== null) throw new ModelCallError(runError, raw ?? errorBody);
    if (raw === null) throw new ModelCallError("The model returned no output.", null);
    return raw;
  };
}
