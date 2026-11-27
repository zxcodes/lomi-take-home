import { ArrowDown01Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Slot } from "radix-ui";
import * as React from "react";

import { cn } from "@/lib/utils";

// A data table inside a card: fixed layout so column widths come from the colgroup, a sunken
// 36px header band, 56px rows (a title over a meta line) separated by hairlines, 16px at the
// leading edge and 12px between cells. Cells clip to one line each; long text truncates.
function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div data-slot="table-container" className="relative w-full overflow-x-auto">
      <table
        data-slot="table"
        className={cn("w-full table-fixed border-collapse text-ui", className)}
        {...props}
      />
    </div>
  );
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("bg-surface-sunken [&_tr]:border-b [&_tr]:border-border", className)}
      {...props}
    />
  );
}

/** `aria-busy` while the next rows load: the current rows stay, dimmed, instead of a skeleton. */
function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn(
        "transition-opacity duration-150 ease-out aria-busy:opacity-60 [&_tr:last-child]:border-0",
        className,
      )}
      {...props}
    />
  );
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn("border-t border-border bg-surface-sunken font-medium", className)}
      {...props}
    />
  );
}

/** Body rows tint on hover. A row with a `TableRowLink` is one target, ringed on focus. */
function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-b border-border transition-colors duration-150 ease-out",
        "in-data-[slot=table-body]:hover:bg-foreground/4",
        "has-data-[slot=table-row-link]:relative",
        className,
      )}
      {...props}
    />
  );
}

/**
 * The row's primary link, usually its title. It stretches over the whole row, so a click,
 * middle-click or keyboard focus anywhere on the row is the link's. Controls that must stay
 * clickable sit above it in a `relative z-10` box. Pass the router's link as the child.
 */
function TableRowLink({ className, ...props }: React.ComponentProps<typeof Slot.Root>) {
  return (
    <Slot.Root
      data-slot="table-row-link"
      className={cn(
        "block truncate font-strong text-foreground outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring",
        className,
      )}
      {...props}
    />
  );
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-9 px-3 text-left align-middle text-xs font-medium whitespace-nowrap text-muted-foreground first:pl-4 last:pr-3",
        className,
      )}
      {...props}
    />
  );
}

/**
 * A sortable column's header control. The `th` carries `aria-sort`; this button changes it.
 * The active column shows a down chevron, the others a neutral up/down glyph.
 */
function TableSortButton({
  className,
  active,
  children,
  ...props
}: React.ComponentProps<"button"> & { active: boolean }) {
  return (
    <button
      type="button"
      data-slot="table-sort-button"
      data-active={active}
      className={cn(
        "-mx-1 inline-flex h-6 cursor-pointer items-center gap-1 rounded-sm px-1 transition-colors duration-150 ease-out outline-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
        className,
      )}
      {...props}
    >
      {children}
      <HugeiconsIcon
        icon={active ? ArrowDown01Icon : UnfoldMoreIcon}
        strokeWidth={1.75}
        aria-hidden="true"
        className="size-3"
      />
    </button>
  );
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn("h-14 truncate px-3 align-middle first:pl-4 last:pr-3", className)}
      {...props}
    />
  );
}

function TableCaption({ className, ...props }: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-ui text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableRowLink,
  TableSortButton,
  TableCell,
  TableCaption,
};
