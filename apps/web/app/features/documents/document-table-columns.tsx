/**
 * Column widths for the documents table and its skeleton: the document takes what is left,
 * then status 132px, review 38%, updated 112px and the action 128px.
 */
export function DocumentTableColumns() {
  return (
    <colgroup>
      <col />
      <col className="w-33" />
      <col className="w-[38%]" />
      <col className="w-28" />
      <col className="w-32" />
    </colgroup>
  );
}
