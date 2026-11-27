import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";

import { cn } from "@/lib/utils";

// An unboxed notice row: a toned glyph, a title, a muted description. It sits where the
// content it describes would be, so it needs no frame of its own.
const alertVariants = cva(
  "group/alert flex w-full items-start gap-2.5 text-left text-sm [&>svg]:mt-0.5 [&>svg]:shrink-0 [&>svg]:text-current [&>svg:not([class*='size-'])]:size-4",
  {
    variants: {
      tone: {
        none: "[&>svg]:text-muted-foreground",
        success: "[&>svg]:text-success",
        danger: "[&>svg]:text-danger",
        warning: "[&>svg]:text-warning",
        info: "[&>svg]:text-info",
        pending: "[&>svg]:text-pending",
        working: "[&>svg]:text-working",
      },
    },
    defaultVariants: {
      tone: "none",
    },
  },
);

function Alert({
  className,
  tone = "none",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      data-tone={tone}
      role={tone === "danger" ? "alert" : "status"}
      className={cn(alertVariants({ tone }), className)}
      {...props}
    />
  );
}

function AlertContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-content"
      className={cn("flex min-w-0 flex-1 flex-col", className)}
      {...props}
    />
  );
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-title"
      className={cn("text-sm font-strong text-foreground", className)}
      {...props}
    />
  );
}

function AlertDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn("text-ui text-pretty text-muted-foreground", className)}
      {...props}
    />
  );
}

/** The dot an alert leads with when its state has no glyph: queued, pending. */
function AlertDot({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="alert-dot"
      aria-hidden="true"
      className={cn(
        "mt-1.75 size-1.5 shrink-0 rounded-full bg-current group-data-[tone=pending]/alert:text-pending",
        className,
      )}
      {...props}
    />
  );
}

export { Alert, AlertContent, AlertDescription, AlertDot, AlertTitle };
