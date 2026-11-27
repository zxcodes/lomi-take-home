import type { PreviousValueView, ValueView } from "@doc-review/protocol/api";

import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatTimestamp } from "@/features/documents/document-labels";

import {
  collapseText,
  CORRECTION_FORM_ID,
  describeReview,
  quoteInText,
  type RowState,
  sameText,
} from "./review-model";
import { ReviewBadge } from "./row-state";

/**
 * The selected value, always in the same order: Corrected/Extracted, Evidence, Review, then
 * the previous version's value and, while correcting, the new value and note. Rows that do
 * not apply are absent, never empty.
 */
export function Inspector({
  value,
  state,
  version,
  parsedText,
  carriedFrom,
  editing,
}: {
  value: ValueView;
  state: RowState;
  version: number;
  parsedText: string | null;
  carriedFrom: number | null;
  editing: boolean;
}) {
  const corrected = value.review.state === "corrected";
  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex min-w-0 items-center gap-2">
        <h2 className="m-0 truncate font-mono text-sm font-semibold tracking-normal">
          {value.field}
        </h2>
        <Badge variant="outline">{value.valueType}</Badge>
        <span className="flex-1" />
        <ReviewBadge state={state} value={value} carriedFrom={carriedFrom} />
      </div>
      <dl className="m-0 grid grid-cols-[96px_minmax(0,1fr)] items-baseline gap-x-4 gap-y-3">
        {corrected ? (
          <>
            <Term>Corrected</Term>
            <Detail>
              <span className="font-mono text-value font-strong tracking-normal wrap-break-word">
                {value.review.correctedValue}
              </span>
              {value.review.note ? (
                <span className="text-ui text-muted-foreground">{value.review.note}</span>
              ) : null}
            </Detail>
            <Term>Extracted</Term>
            <Detail>
              {value.value === null ? (
                <span className="font-mono text-sm tracking-normal text-muted-foreground">
                  No value
                </span>
              ) : (
                <span className="font-mono text-sm tracking-normal wrap-break-word">
                  {value.value}
                </span>
              )}
              <span className="text-xs text-muted-foreground">
                Kept beside the correction, never overwritten.
              </span>
            </Detail>
          </>
        ) : value.value === null ? (
          <>
            <Term>Extracted</Term>
            <Detail>
              <span className="font-mono text-value font-strong tracking-normal text-warning">
                No value
              </span>
              <span className="text-ui text-muted-foreground">
                {value.gapReason ?? "No reason was stored for this gap."}
              </span>
            </Detail>
          </>
        ) : (
          <>
            <Term>Extracted</Term>
            <Detail>
              <span className="font-mono text-value font-strong tracking-normal wrap-break-word">
                {value.value}
              </span>
            </Detail>
          </>
        )}

        <Term>Evidence</Term>
        <Detail>
          <Evidence value={value} version={version} />
        </Detail>

        <ReviewRow value={value} version={version} carriedFrom={carriedFrom} />

        {value.previous !== null && !value.review.carriedOver ? (
          <PreviousRow
            previous={value.previous}
            current={value.value}
            version={version}
            parsedText={parsedText}
          />
        ) : null}

        {editing ? <CorrectionFields value={value} /> : null}
      </dl>
    </div>
  );
}

function Term({ children }: { children: React.ReactNode }) {
  return <dt className="m-0 text-xs text-muted-foreground">{children}</dt>;
}

function Detail({ children }: { children: React.ReactNode }) {
  return <dd className="m-0 flex min-w-0 flex-col gap-1">{children}</dd>;
}

function Rule() {
  return <hr className="col-span-full m-0 w-full border-0 border-t border-border" />;
}

function Quote({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  return (
    <span
      className={
        muted
          ? "rounded-md bg-surface-sunken px-2.5 py-1.5 font-mono text-code tracking-normal wrap-break-word text-muted-foreground shadow-inset"
          : "rounded-md bg-surface-sunken px-2.5 py-1.5 font-mono text-code tracking-normal wrap-break-word shadow-inset"
      }
    >
      {children}
    </span>
  );
}

function Evidence({ value, version }: { value: ValueView; version: number }) {
  if (value.quote !== null) {
    return (
      <>
        <Quote>{collapseText(value.quote)}</Quote>
        <span className="text-xs text-muted-foreground">
          {value.quoteSpan === null
            ? `Found verbatim in v${version}'s text.`
            : `Found verbatim in v${version}'s text, highlighted on the left.`}
        </span>
      </>
    );
  }
  if (value.rejectedQuote !== null) {
    return (
      <>
        <Quote muted>
          <s>{collapseText(value.rejectedQuote)}</s>
        </Quote>
        <span className="text-xs text-muted-foreground">
          The model quoted this, but it is not in v{version}'s text, so the value was dropped.
        </span>
      </>
    );
  }
  return (
    <span className="text-ui text-muted-foreground">
      None. The model found no passage for this field.
    </span>
  );
}

function ReviewRow({
  value,
  version,
  carriedFrom,
}: {
  value: ValueView;
  version: number;
  carriedFrom: number | null;
}) {
  const { review } = value;
  if (review.state === "pending") return null;
  const decided = review.state === "approved" ? "Approved" : "Corrected";
  const at = review.reviewedAt === null ? "" : ` ${formatTimestamp(review.reviewedAt)}`;
  if (review.carriedOver) {
    const from = carriedFrom ?? value.previous?.version;
    return (
      <>
        <Term>Review</Term>
        <Detail>
          <span className="text-sm">Carried over from v{from}</span>
          <span className="text-xs text-muted-foreground">
            {decided}
            {at}. The v{from} quote is still in v{version}'s text and the value is equal.
          </span>
        </Detail>
      </>
    );
  }
  return (
    <>
      <Term>Review</Term>
      <Detail>
        <span className="text-sm">
          {decided}
          {at}
        </span>
        {review.state === "approved" && review.note ? (
          <span className="text-ui text-muted-foreground">{review.note}</span>
        ) : null}
      </Detail>
    </>
  );
}

function PreviousRow({
  previous,
  current,
  version,
  parsedText,
}: {
  previous: PreviousValueView;
  current: string | null;
  version: number;
  parsedText: string | null;
}) {
  const reviewed = previous.review.state !== "pending";
  const at =
    reviewed && previous.review.reviewedAt !== null
      ? ` ${formatTimestamp(previous.review.reviewedAt)}`
      : "";
  const reviewText = reviewed
    ? `Was ${describeReview(previous.review)}${at}.`
    : "Was not reviewed.";
  // Why the review stayed behind, from what the page can check: the previous quote against
  // this version's text, and the two values.
  const carried = reviewed ? ", so the review did not carry over" : "";
  let evidenceText = "";
  if (previous.quote !== null && !quoteInText(previous.quote, parsedText)) {
    evidenceText = ` This quote is not in v${version}'s text${carried}.`;
  } else if (!sameText(previous.value, current)) {
    evidenceText = ` The quote is still in v${version}'s text but the value differs${carried}.`;
  }
  return (
    <>
      <Rule />
      <Term>In v{previous.version}</Term>
      <Detail>
        {previous.value === null ? (
          <span className="font-mono text-sm tracking-normal text-muted-foreground">
            No value
            {previous.gapReason ? ` (${previous.gapReason})` : ""}
          </span>
        ) : (
          <span className="font-mono text-sm tracking-normal wrap-break-word">
            {previous.value}
          </span>
        )}
        {previous.quote !== null ? <Quote muted>{collapseText(previous.quote)}</Quote> : null}
        <span className="text-xs text-muted-foreground">
          {reviewText}
          {evidenceText}
        </span>
      </Detail>
    </>
  );
}

/**
 * The correction draft. Uncontrolled: the form reads the inputs on submit, so the draft is
 * the DOM's and nothing mirrors it. The inputs belong to the action bar's form by id.
 */
function CorrectionFields({ value }: { value: ValueView }) {
  const corrected = value.review.state === "corrected";
  return (
    <>
      <Rule />
      <dt className="m-0 text-xs text-muted-foreground">
        <label htmlFor="correction-value">New value</label>
      </dt>
      <Detail>
        <Input
          id="correction-value"
          name="correctedValue"
          form={CORRECTION_FORM_ID}
          required
          autoComplete="off"
          variant="code"
          defaultValue={(corrected ? value.review.correctedValue : value.value) ?? ""}
          placeholder={value.valueType}
          ref={selectOnMount}
        />
      </Detail>
      <dt className="m-0 text-xs text-muted-foreground">
        <label htmlFor="correction-note">Note</label>
      </dt>
      <Detail>
        <Textarea
          id="correction-note"
          name="note"
          form={CORRECTION_FORM_ID}
          rows={2}
          placeholder="Optional"
          // The action bar promises Enter saves; Shift+Enter still breaks the line.
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }}
          defaultValue={corrected ? (value.review.note ?? "") : ""}
        />
      </Detail>
    </>
  );
}

/** Focus and select the draft as it appears, so typing replaces the extracted value. */
function selectOnMount(input: HTMLInputElement | null) {
  input?.focus();
  input?.select();
}
