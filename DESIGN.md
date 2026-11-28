# Design contract

Binding for every UI change. Source: the owner's picked mocks, `.mocks/workspace.html` (reviewer
screen, "A2") and `.mocks/documents-table.html` (list screen, variant A "Status tabs"). Tokens live in
`apps/web/app/styles.css`; primitives in `apps/web/app/components/ui/` own appearance, consumers
own placement only (enforced by `@shadcn/lint` and `doc-review-design` in `oxlint.config.ts`).
Merge classes with `cn` from `@/lib/utils`, which knows the custom groups below.

## Tokens

The theme follows the system (`prefers-color-scheme`) until the reviewer uses the theme toggle
in the page header; the choice is kept in a `theme` cookie and rendered as `<html data-theme>`. Every value is
declared once per mode in `styles.css`.

| Role                          | Token / class                                                       | Light                   | Dark                   |
| ----------------------------- | ------------------------------------------------------------------- | ----------------------- | ---------------------- |
| Canvas                        | `bg-background`                                                     | oklch(0.96 0.003 270)   | oklch(0.14 0.003 270)  |
| Panel (card, popover)         | `bg-card`, `bg-popover`                                             | oklch(1 0.0015 270)     | 0.18 / 0.25            |
| Sunken (text pane, wells)     | `bg-surface-sunken`                                                 | oklch(0.955 0.003 270)  | oklch(0.215 0.003 270) |
| Ink                           | `text-foreground`, `text-muted-foreground`, `text-faint-foreground` | 0.2 / 0.5 / 0.66        | 0.96 / 0.72 / 0.56     |
| Hairline                      | `border-border`                                                     | oklch(0.915 0.0039 270) | white 8%               |
| Brand (primary action, focus) | `bg-brand`, `outline-ring`                                          | oklch(0.53 0.21 268)    | oklch(0.57 0.2 268)    |
| Selection plate               | `bg-plate shadow-plate`                                             | panel + inset 1px       | white 8%               |
| Track / thumb                 | `bg-track shadow-track`, `bg-thumb shadow-thumb`                    | black 5%                | black 36%              |
| Quote mark, to review         | `bg-mark`                                                           | warning 18%             | warning 20%            |
| Quote mark, reviewed          | `bg-mark-reviewed`                                                  | success 14%             | success 14%            |
| Quote mark, selected          | `bg-mark-strong ring-mark-ring`                                     | brand 22% / 55%         | brand 38% / 75%        |

Tones (`text-*`, `fill-*`, Badge `tone`): `success` approved/extracted, `ready` corrected,
`info` carried over and read-only, `warning` gaps and changes, `danger` failed and errors,
`pending` queued/new, `working` extracting.

Elevation is hairline shadows, never borders on surfaces: `shadow-panel` (cards),
`shadow-edge` (outline buttons, kbd), `shadow-control` + `bg-sheen` (primary button),
`shadow-inset` / `shadow-inset-hover` (inputs), `shadow-overlay` (dialogs, `bg-overlay`
backdrop).

Radius: `rounded-mark` 3px (quote marks), `sm` 6 (badges, kbd), `md` 8 (quotes, xs buttons),
`lg` 10 (buttons, inputs, rows), `xl` 14 (cards, split frame), `2xl` 16 (dialogs).

## Type

Geist for UI, Geist Mono for field names, values, quotes, file names and document text (mono
always `tracking-normal`). Body: 14/20, weight 450 (`font-book`), letter-spacing -0.01em.

| Class        | Size/leading                             | Use                                      |
| ------------ | ---------------------------------------- | ---------------------------------------- |
| `text-2xs`   | 11/16                                    | kbd                                      |
| `text-name`  | 11.5/16                                  | field name in a row (mono, muted)        |
| `text-xs`    | 12/16                                    | badges, group labels, dt, helper text    |
| `text-code`  | 12.5/20 (`leading-5.5` in the text pane) | quotes, parsed text                      |
| `text-ui`    | 13/18                                    | secondary copy, meta lines, descriptions |
| `text-sm`    | 14/20                                    | body, row titles, buttons                |
| `text-title` | 15/20 semibold                           | reviewer screen title                    |
| `text-base`  | 16 semibold                              | dialog title                             |
| `text-value` | 20/26 `font-strong`                      | the inspected value (mono)               |
| `text-xl`    | 20/28 semibold                           | list page title                          |

Weights: 450 `font-book`, 500 `font-medium` (buttons, labels), 550 `font-strong` (emphasis,
row values, titles of panes), 600 `font-semibold` (page and dialog titles).

## Spacing and layout

4px grid. List page: `max-w-300` centred, `p-6`, `gap-5`: header, toolbar, table card.

**Documents table.** All list state lives in the URL of `/` (`bucket`, `type`, `q`, `sort`,
`page`, `pageSize`; defaults omitted, invalid values fall back). Any change but paging returns
to page 1.

- Toolbar: status Tabs `All · To review · In progress · Failed · Reviewed`, each with its count
  (faint, for the current type and search); then, right-aligned, the type NativeSelect and a
  280px search ("Search title or file name", `/` focuses it, a `Kbd` shows while empty). Typing
  reaches the URL after 250ms as a replace.
- Table (`components/ui/table.tsx` owns the look): fixed layout, sunken 36px header band with
  `text-xs` muted labels, 56px rows with hairlines, `pl-4` leading edge, `px-3` cells, hover
  tint. Columns: Document (rest), Status 132px, Review 38%, Updated 112px, action 128px.
  Document, Review (most pending) and Updated (newest) sort: a button in a `th` with `aria-sort`.
- Row: title (`font-strong`) over `Type · vN · file.pdf` (`text-xs` muted, file mono); search
  hits are marked in both. The title is a stretched link, so the whole row opens the reviewer
  and the action (Retry when failed, else "New version") sits above it.
- Review cell: extracted shows a 72×6 meter, "**N** of M to review" or "All M reviewed", then
  "N carried over" and toned "N gaps"; failed shows the stored reason in danger; extracting
  "Attempt N of 3"; queued "Waiting for a worker". Updated is relative ("9 min ago") from a
  clock in loader and query data, with the UTC time as its title.
- Footer, 48px: "1–15 of 59", Rows 15/30/50 (15 by default), "Page X of Y", previous/next icon buttons.
- States: route skeleton (same header, tab labels with "–", eight bone rows); "No documents
  yet" with Upload (no toolbar); "No documents match" with Clear filters; while a new page or
  filter loads, the previous rows stay, dimmed (`aria-busy`); a page past the end moves to the
  last page.

**Reviewer frame.** Full viewport (`h-svh`), `px-4 pt-3 pb-4 gap-3`: a head line, then one
card split into two equal panes (`grid-cols-2`, a 1px divider). Below 860px (`split:`
breakpoint) the panes stack and the page scrolls; the text pane caps at 320px.

- Pane head: 44px, `px-4`, bottom hairline.
- Pane strip: one line under the head, `px-4 py-2`, toned 16px glyph, `text-ui` muted.
- Pane foot (review pane only): 56px, `px-4`, top hairline. It holds every action.
- Left pane (`bg-surface-sunken`): "Parsed text", file name, legend; then the version's own
  `parsedText`, mono, line breaks kept and long lines wrapped (`whitespace-pre-wrap`), so the pane
  never scrolls sideways and no quote sits off screen. Every located quote is marked. A mark is
  18px tall in the 22px line, so marks on adjacent lines never touch, is never wider than the pane
  (a longer quote wraps inside its box), and has 4px side padding cancelled by an equal negative margin to keep the columns aligned.
- Right pane, top to bottom: progress head (`N of M to review`, 88×6 meter, breakdown),
  strips, the field list (max 46% height, scrolls), the inspector (scrolls), error strips,
  the action bar.

**Type badge and Change type.** In the reviewer head the type is an outline badge. On the
current version it is a button with a chevron that opens the Change type dialog; on an older
version it is plain and shows that version's own type. The dialog lists every type as a radio
choice (a sunken well with the brand ring when chosen) with its expected fields in mono `text-xs`;
the current type is listed, disabled and marked "Current". One confirm: "Change and re-extract".
When an extracted current version has no value at all, a warning strip in the review pane reads
"No field was found. Is this a lease?" with a Change type button.

**Approve all.** An outline `xs` button at the right end of the progress head, shown on the
current version when two or more pending values have an extracted value. It opens a confirm
dialog ("Approve 5 values") that says gaps stay pending. Gaps are never approved in bulk.

**Field row.** Uniform 48px, `grid-cols-[16px_1fr_auto]`, `gap-2.5`, `px-2`, `rounded-lg`:
glyph, then field name (`text-name`) over value (`text-ui font-strong` mono), then the row
badge. Rows sit 2px apart. Selected row: `bg-plate shadow-plate`, unchanged on hover; other rows
hover at `bg-foreground/4`. Groups: "To review" (changed, then gaps, then
new, each in expected-field order) then "Reviewed", each with a count. Display order is
keyboard order. Changed rows show `~~old~~ → new`; gaps show "No value" in warning.

**Inspector.** `p-4 gap-4`. Header: field name (mono 14 semibold), value-type outline badge,
review badge on the right. Then a `96px | 1fr` definition grid, always in this order, rows
that do not apply are absent:

1. `Corrected` (value + note) and `Extracted` ("Kept beside the correction, never
   overwritten."), or `Extracted` alone; a gap shows "No value" with its reason.
2. `Evidence`: the quote in a sunken well ("Found verbatim in vN's text, highlighted on the
   left."), or the struck-through rejected quote ("The model quoted this, but it is not in vN's text, so the value was dropped."), or "None.
   The model found no passage for this field."
3. `Review`: "Approved / Corrected {time}", or "Carried over from vN" with why.
4. Rule, then `In vN`: the previous value, its quote, what its review was and why it did not
   carry over. Omitted for carried-over values.
5. While correcting: rule, `New value` (mono input, selected on open), `Note` (optional).

**Action bar.** Left edge: the primary action for the selected value; right edge:
"N to review · i of M" and previous/next icon buttons.

| Selected value          | Actions                                                                                        |
| ----------------------- | ---------------------------------------------------------------------------------------------- |
| Pending                 | **Approve `A`** (gap: **Confirm no value**), Correct `C` (gap: Enter value)                    |
| Correcting              | **Save correction `↵`**, Cancel `Esc`                                                          |
| Corrected               | Edit correction `C`, Approve extracted instead (gap: Confirm no value instead)                 |
| Approved / carried over | Correct `C` (gap: Enter value)                                                                 |
| Read-only version       | "vN is read-only", Go to vCurrent                                                              |
| Not extracted           | queued/extracting: what happens next; failed: **Retry extraction**; superseded: Go to vCurrent |

A decision auto-advances to the next value still to review. While a write is in flight the
buttons disable and their glyph becomes a spinner; labels never change.

**Not-ready frame.** Queued, extracting, failed and superseded use the same split: the text
pane shows the parsed text if stored, else "No parsed text yet" with why; the review pane shows
"N fields for {type} documents", the status as an Alert, and one skeleton row per expected field.

## State vocabulary

Version status (badge: glyph + word, unfilled):

| State      | Glyph             | Tone    | Copy                                              |
| ---------- | ----------------- | ------- | ------------------------------------------------- |
| queued     | dot               | pending | Queued · "Waiting for a worker"                   |
| extracting | spinner           | working | Extracting · "Attempt N of 3"                     |
| extracted  | CheckmarkCircle02 | success | Extracted                                         |
| failed     | AlertCircle       | danger  | Failed · the stored reason, always visible        |
| superseded | Layers01          | pending | Superseded · "vN arrived while vM was extracting" |

Value state (row glyph, row badge; only undecided badges are filled):

| State                                    | Glyph             | Tone    | Row badge        | Inspector badge                   |
| ---------------------------------------- | ----------------- | ------- | ---------------- | --------------------------------- |
| new (pending)                            | dot               | pending | New (filled)     | Pending                           |
| changed (pending, differs from previous) | GitCompare        | warning | Changed (filled) | Changed · pending                 |
| gap (no value)                           | DashedLineCircle  | warning | Gap (filled)     | Gap · pending                     |
| approved                                 | CheckmarkCircle02 | success | Approved         | Approved                          |
| corrected                                | PencilEdit02      | ready   | Corrected        | Corrected                         |
| carried over                             | ArrowTurnBackward | info    | Carried over     | Carried over · approved/corrected |

Notices: read-only (SquareLock02, info), no passage (DashedLineCircle, warning), errors
(AlertCircle, danger), supersede warning in the version dialog (Alert02, warning).

## Keyboard

On the reviewer screen: `J` / `↓` next value, `K` / `↑` previous, `A` approve or confirm no
value (pending only), `C` correct / enter value / edit correction, `Enter` saves the
correction (form submit), `Esc` cancels it. Nothing fires with Cmd/Ctrl/Alt held or while a
dialog is open; only `Esc` fires while typing. Every shortcut has a visible button; shortcuts
show as `Kbd` inside the button. Every control has a 2px brand focus outline; icon-only buttons
carry an `aria-label` and a `title` naming the key.

## Copy

- Stable action labels; no decorative `...` or `…`. Active work shows a Spinner.
- Queued, failed and gap states always show their reason; never hide a gap.
- Sentences end with a period; values, fields, quotes and file names are mono.
- Times render as `Nov 27, 09:12 UTC` so server and browser agree.
- Status changes are polled every 2s only while something is queued or extracting; say "This
  page checks every few seconds" where values are awaited.
