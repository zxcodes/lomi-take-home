import type { ValueView } from "@doc-review/protocol/api";
import { Fragment, useEffect, useRef } from "react";

type Segment =
  | { readonly kind: "text"; readonly key: string; readonly text: string }
  | {
      readonly kind: "mark";
      readonly key: string;
      readonly text: string;
      readonly value: ValueView;
    };

/**
 * Splits the text at each value's `quoteSpan` (UTF-16 offsets, which is what string slicing
 * uses). Spans that overlap an earlier one are left unmarked rather than nested.
 */
function segment(text: string, values: readonly ValueView[]): Segment[] {
  const spans = values
    .flatMap((value) => (value.quoteSpan === null ? [] : [{ ...value.quoteSpan, value }]))
    .filter((span) => span.start >= 0 && span.end <= text.length && span.start < span.end)
    .sort((left, right) => left.start - right.start);
  const segments: Segment[] = [];
  let at = 0;
  for (const span of spans) {
    if (span.start < at) continue;
    if (span.start > at) {
      segments.push({ kind: "text", key: `t${at}`, text: text.slice(at, span.start) });
    }
    segments.push({
      kind: "mark",
      key: span.value.id,
      text: text.slice(span.start, span.end),
      value: span.value,
    });
    at = span.end;
  }
  if (at < text.length) segments.push({ kind: "text", key: `t${at}`, text: text.slice(at) });
  return segments;
}

// A mark is shorter than the 22px line so marks on adjacent lines never touch, and its side
// padding is cancelled by an equal negative margin so the monospace columns stay aligned. It is
// never wider than the pane: a quote longer than a line wraps inside its own box.
const MARK_BOX =
  "-mx-1 inline-block max-w-[calc(100%+0.5rem)] px-1 text-left align-baseline leading-4.5 wrap-anywhere whitespace-pre-wrap";

const MARK_CLASS = {
  pending: "cursor-pointer rounded-mark bg-mark focus-visible:outline-2 focus-visible:outline-ring",
  reviewed:
    "cursor-pointer rounded-mark bg-mark-reviewed focus-visible:outline-2 focus-visible:outline-ring",
  selected:
    "cursor-pointer rounded-mark bg-mark-strong ring-[1.5px] ring-mark-ring focus-visible:outline-2 focus-visible:outline-ring",
} as const;

/**
 * The version's own parsed text, monospaced with its line breaks kept and long lines wrapped,
 * so the pane never scrolls sideways and no quote sits off screen. Every located quote is
 * marked. A mark is a button for its value. A button cannot flow across a line break, so a
 * quote that spans lines is one button per line; only the first is a tab stop.
 * The selected mark scrolls into view only when it is off screen.
 */
export function DocumentText({
  text,
  values,
  selectedId,
  onSelect,
}: {
  text: string;
  values: readonly ValueView[];
  selectedId: string | null;
  onSelect: (valueId: string) => void;
}) {
  const selectedRef = useRef<HTMLButtonElement>(null);

  // Scrolling is a DOM side effect of the selection, not state.
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  return (
    <pre className="m-0 px-4.5 pt-4 pb-6 font-mono text-code leading-5.5 tracking-normal wrap-anywhere whitespace-pre-wrap">
      {segment(text, values).map((part) => {
        if (part.kind === "text") return part.text;
        const selected = part.value.id === selectedId;
        const tone = part.value.review.state === "pending" ? "pending" : "reviewed";
        return (
          <Fragment key={part.key}>
            {part.text.split("\n").map((line, index) => (
              <Fragment key={`${part.key}-${index}`}>
                {index > 0 ? "\n" : null}
                {line === "" ? null : (
                  <button
                    type="button"
                    ref={selected && index === 0 ? selectedRef : undefined}
                    tabIndex={index === 0 ? 0 : -1}
                    aria-pressed={selected}
                    aria-label={index === 0 ? `${part.value.field}: ${part.text}` : undefined}
                    aria-hidden={index === 0 ? undefined : true}
                    title={part.value.field}
                    data-field={part.value.field}
                    className={`${MARK_BOX} ${MARK_CLASS[selected ? "selected" : tone]}`}
                    onClick={() => onSelect(part.value.id)}
                  >
                    {line}
                  </button>
                )}
              </Fragment>
            ))}
          </Fragment>
        );
      })}
    </pre>
  );
}
