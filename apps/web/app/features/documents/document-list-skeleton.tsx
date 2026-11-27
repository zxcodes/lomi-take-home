import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import { DocumentTableColumns } from "./document-table-columns";

const BONE_ROWS = ["1", "2", "3", "4", "5", "6", "7", "8"];
const BUCKET_LABELS = ["All", "To review", "In progress", "Failed", "Reviewed"];

/** The list's pending frame: the same header, toolbar and table geometry, with bones for content. */
export function DocumentListSkeleton() {
  return (
    <main aria-busy="true" className="mx-auto flex w-full max-w-300 flex-col gap-5 p-6">
      <header className="flex items-start gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="m-0 text-xl font-semibold tracking-tight">Documents</h1>
          <p className="m-0 text-ui text-muted-foreground">
            Each extracted value is checked against its quote in the document text.
          </p>
        </div>
      </header>
      <div className="flex h-9 items-center gap-2.5">
        <div className="inline-flex items-center gap-0.5 rounded-lg bg-track p-0.75 shadow-track">
          {BUCKET_LABELS.map((label) => (
            <span
              key={label}
              className="inline-flex h-6.5 items-center gap-1.5 px-2.5 text-ui font-medium text-muted-foreground"
            >
              {label}
              <span className="inline-block min-w-5 text-xs text-faint-foreground">–</span>
            </span>
          ))}
        </div>
      </div>
      <Card>
        <Table>
          <DocumentTableColumns />
          <TableHeader>
            <TableRow>
              <TableHead>Document</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Review</TableHead>
              <TableHead>Updated</TableHead>
              <TableHead>
                <span className="sr-only">Action</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {BONE_ROWS.map((row) => (
              <TableRow key={row}>
                <TableCell>
                  <Skeleton className="w-55" />
                </TableCell>
                <TableCell>
                  <Skeleton className="w-17.5" />
                </TableCell>
                <TableCell>
                  <Skeleton className="w-40" />
                </TableCell>
                <TableCell>
                  <Skeleton className="w-15" />
                </TableCell>
                <TableCell />
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </main>
  );
}
