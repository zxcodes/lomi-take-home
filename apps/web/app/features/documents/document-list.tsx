import { DocumentBucket, type DocumentList, type DocumentSort } from "@doc-review/protocol/api";
import { DocumentType } from "@doc-review/protocol/documents";
import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  File02Icon,
  Search01Icon,
  Upload04Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { Navigate, useLoaderData, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
  TableSortButton,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useShortcut } from "@/lib/use-shortcut";

import { DOCUMENT_TYPE_LABEL } from "./document-labels";
import { DocumentListSkeleton } from "./document-list-skeleton";
import {
  documentListQueryOptions,
  type DocumentListSearch,
  lastPage,
  PAGE_SIZES,
} from "./document-queries";
import { DocumentRow } from "./document-row";
import { DocumentTableColumns } from "./document-table-columns";
import { UploadDocumentDialog } from "./upload-document-dialog";
import { UploadVersionDialog } from "./upload-version-dialog";

const BUCKET_LABEL = {
  all: "All",
  review: "To review",
  progress: "In progress",
  failed: "Failed",
  reviewed: "Reviewed",
} as const satisfies Record<DocumentBucket, string>;

/** Search typing reaches the URL (and the server) once it pauses this long. */
const SEARCH_DEBOUNCE_MS = 250;

export function DocumentListPage() {
  const search = useSearch({ from: "/" });
  const { now: loadedAt } = useLoaderData({ from: "/" });
  const listQuery = useQuery(documentListQueryOptions(search));
  const [uploadOpen, setUploadOpen] = useState(false);
  // An id, not the row: the dialog reads the live row so its status warning stays current.
  const [versionTargetId, setVersionTargetId] = useState<string | null>(null);
  useShortcut("u", () => setUploadOpen(true));

  // The loader always fills the cache first; without data there is nothing to show yet.
  const list = listQuery.data;
  if (list === undefined) return <DocumentListSkeleton />;

  const versionTarget = list.items.find((document) => document.id === versionTargetId) ?? null;
  const databaseEmpty =
    list.counts.all === 0 && search.type === undefined && search.q === undefined;
  const last = lastPage(list);
  // A filter or a deletion can leave the open page past the end: move to the last page.
  const pastTheEnd =
    !listQuery.isPlaceholderData && list.items.length === 0 && list.total > 0 && search.page > last;

  return (
    <main className="mx-auto flex w-full max-w-300 flex-col gap-5 p-6">
      <header className="flex items-start gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="m-0 text-xl font-semibold tracking-tight">Documents</h1>
          <p className="m-0 text-ui text-muted-foreground">
            Each extracted value is checked against its quote in the document text.
          </p>
        </div>
        <ThemeToggle />
        <Button onClick={() => setUploadOpen(true)}>
          <HugeiconsIcon icon={Upload04Icon} strokeWidth={1.75} />
          Upload document <Kbd>U</Kbd>
        </Button>
      </header>
      {databaseEmpty ? null : <ListToolbar list={list} search={search} />}
      <Card>
        {databaseEmpty ? (
          <NoDocuments onUpload={() => setUploadOpen(true)} />
        ) : list.total === 0 ? (
          <NoMatch q={search.q} />
        ) : (
          <DocumentTable
            list={list}
            search={search}
            busy={listQuery.isPlaceholderData}
            // Relative times count from data the server and the browser share, never
            // `Date.now()` during render; a poll moves the clock forward with the data.
            now={Math.max(loadedAt, listQuery.dataUpdatedAt)}
            onUploadVersion={setVersionTargetId}
          />
        )}
      </Card>
      {pastTheEnd ? <Navigate to="/" search={{ ...search, page: last }} replace /> : null}
      <UploadDocumentDialog open={uploadOpen} onOpenChange={setUploadOpen} />
      <UploadVersionDialog document={versionTarget} onClose={() => setVersionTargetId(null)} />
    </main>
  );
}

/** Writes list state to the URL. Every change but paging starts again at page 1. */
function useUpdateListSearch() {
  const navigate = useNavigate({ from: "/" });
  return (patch: Partial<DocumentListSearch>, replace = false) => {
    void navigate({
      search: (previous) => ({ ...previous, page: 1, ...patch }),
      replace,
      resetScroll: false,
    });
  };
}

function ListToolbar({ list, search }: { list: DocumentList; search: DocumentListSearch }) {
  const update = useUpdateListSearch();
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <Tabs
        value={search.bucket}
        onValueChange={(value) => {
          const bucket = DocumentBucket.safeParse(value);
          if (bucket.success) update({ bucket: bucket.data });
        }}
      >
        <TabsList aria-label="Status">
          {DocumentBucket.options.map((bucket) => (
            <TabsTrigger key={bucket} value={bucket}>
              {BUCKET_LABEL[bucket]}
              {/* Natural width, so every tab has the same padding around its count. Tabular
                  digits keep the width steady unless the number of digits changes. */}
              <span className="text-xs text-faint-foreground tabular-nums">
                {list.counts[bucket]}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <span className="flex-1" />
      <NativeSelect
        aria-label="Document type"
        value={search.type ?? ""}
        onChange={(event) => {
          const type = DocumentType.safeParse(event.target.value);
          update({ type: type.success ? type.data : undefined });
        }}
      >
        <NativeSelectOption value="">All types</NativeSelectOption>
        {DocumentType.options.map((type) => (
          <NativeSelectOption key={type} value={type}>
            {DOCUMENT_TYPE_LABEL[type]}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <SearchBox committed={search.q} onCommit={(q) => update({ q }, true)} />
    </div>
  );
}

function NoDocuments({ onUpload }: { onUpload: () => void }) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <HugeiconsIcon icon={File02Icon} strokeWidth={1.75} />
        </EmptyMedia>
        <EmptyTitle>No documents yet</EmptyTitle>
        <EmptyDescription>
          Upload a PDF and choose its type. Values appear here once extraction finishes.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button onClick={onUpload}>
          <HugeiconsIcon icon={Upload04Icon} strokeWidth={1.75} />
          Upload document
        </Button>
      </EmptyContent>
    </Empty>
  );
}

function NoMatch({ q }: { q: string | undefined }) {
  const update = useUpdateListSearch();
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <HugeiconsIcon icon={Search01Icon} strokeWidth={1.75} />
        </EmptyMedia>
        <EmptyTitle>No documents match</EmptyTitle>
        <EmptyDescription>
          Nothing matches these filters{q === undefined ? "" : ` and “${q}”`}.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          variant="outline"
          size="sm"
          onClick={() => update({ bucket: "all", type: undefined, q: undefined })}
        >
          Clear filters
        </Button>
      </EmptyContent>
    </Empty>
  );
}

function DocumentTable({
  list,
  search,
  busy,
  now,
  onUploadVersion,
}: {
  list: DocumentList;
  search: DocumentListSearch;
  /** True while these are the previous query's rows, kept on screen until the next arrive. */
  busy: boolean;
  now: number;
  onUploadVersion: (documentId: string) => void;
}) {
  const update = useUpdateListSearch();
  const last = lastPage(list);
  return (
    <>
      <Table className="min-w-240">
        <DocumentTableColumns />
        <TableHeader>
          <TableRow>
            <SortableHead label="Document" sort="title" current={search.sort} />
            <TableHead>Status</TableHead>
            <SortableHead label="Review" sort="pending" current={search.sort} />
            <SortableHead label="Updated" sort="updated" current={search.sort} />
            <TableHead>
              <span className="sr-only">Action</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody aria-busy={busy}>
          {list.items.map((document) => (
            <DocumentRow
              key={document.id}
              document={document}
              query={search.q}
              now={now}
              onUploadVersion={onUploadVersion}
            />
          ))}
        </TableBody>
      </Table>
      <ListFooter
        list={list}
        page={search.page}
        last={last}
        pageSize={search.pageSize}
        onPage={(page) => update({ page })}
        onPageSize={(pageSize) => update({ pageSize })}
      />
    </>
  );
}

const SORT_DIRECTION = {
  updated: "descending",
  title: "ascending",
  pending: "descending",
} as const satisfies Record<DocumentSort, "ascending" | "descending">;

function SortableHead({
  label,
  sort,
  current,
}: {
  label: string;
  sort: DocumentSort;
  current: DocumentSort;
}) {
  const update = useUpdateListSearch();
  const active = current === sort;
  return (
    <TableHead aria-sort={active ? SORT_DIRECTION[sort] : "none"}>
      <TableSortButton active={active} onClick={() => update({ sort })}>
        {label}
      </TableSortButton>
    </TableHead>
  );
}

/**
 * The search field. Typing stays local and instant; the URL follows once typing pauses, as a
 * replace so history keeps one entry per search. `/` focuses it from anywhere on the page.
 */
function SearchBox({
  committed,
  onCommit,
}: {
  committed: string | undefined;
  onCommit: (q: string | undefined) => void;
}) {
  const [draft, setDraft] = useState(committed ?? "");
  // The URL value the draft last agreed with. When the URL changes from elsewhere (Clear
  // filters, back), the draft follows; our own commits are recorded first, so they do not.
  const [synced, setSynced] = useState(committed);
  if (committed !== synced) {
    setSynced(committed);
    setDraft(committed ?? "");
  }
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // A pending commit must not fire after the list has gone, or it would navigate back to it.
  useEffect(() => () => clearTimeout(timer.current), []);

  useShortcut("/", () => input.current?.focus());

  function change(value: string) {
    setDraft(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const next = value.trim() === "" ? undefined : value.trim();
      setSynced(next);
      onCommit(next);
    }, SEARCH_DEBOUNCE_MS);
  }

  return (
    <label className="relative w-70">
      <HugeiconsIcon
        icon={Search01Icon}
        strokeWidth={1.75}
        aria-hidden="true"
        className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-faint-foreground"
      />
      <Input
        ref={input}
        type="search"
        aria-label="Search title or file name"
        placeholder="Search title or file name"
        autoComplete="off"
        maxLength={200}
        value={draft}
        onChange={(event) => change(event.target.value)}
        variant="search"
      />
      {draft === "" ? <Kbd className="absolute top-2 right-2">/</Kbd> : null}
    </label>
  );
}

function ListFooter({
  list,
  page,
  last,
  pageSize,
  onPage,
  onPageSize,
}: {
  list: DocumentList;
  page: number;
  last: number;
  pageSize: number;
  onPage: (page: number) => void;
  onPageSize: (pageSize: (typeof PAGE_SIZES)[number]) => void;
}) {
  const from = list.total === 0 ? 0 : (list.page - 1) * list.pageSize + 1;
  const to = Math.min(list.total, list.page * list.pageSize);
  return (
    <div className="flex h-12 items-center gap-3 border-t border-border pr-3 pl-4 text-xs text-muted-foreground">
      <span className="tabular-nums">
        {from}–{to} of {list.total}
      </span>
      <span className="flex-1" />
      <label htmlFor="rows-per-page">Rows</label>
      <NativeSelect
        id="rows-per-page"
        size="sm"
        value={String(pageSize)}
        onChange={(event) => {
          const size = PAGE_SIZES.find((option) => String(option) === event.target.value);
          if (size !== undefined) onPageSize(size);
        }}
      >
        {PAGE_SIZES.map((option) => (
          <NativeSelectOption key={option} value={String(option)}>
            {option}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <span className="tabular-nums">
        Page {Math.min(page, last)} of {last}
      </span>
      <Button
        variant="outline"
        size="icon-sm"
        aria-label="Previous page"
        title="Previous page"
        disabled={page <= 1}
        onClick={() => onPage(Math.min(page, last) - 1)}
      >
        <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={1.75} />
      </Button>
      <Button
        variant="outline"
        size="icon-sm"
        aria-label="Next page"
        title="Next page"
        disabled={page >= last}
        onClick={() => onPage(page + 1)}
      >
        <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={1.75} />
      </Button>
    </div>
  );
}
