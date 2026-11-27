import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import * as React from "react";

import { cn } from "@/lib/utils";

// A badge is a glyph and a word in a tone. Fill is reserved for rows that still need a
// decision, so the eye lands on them first.
const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-sm px-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground [&>svg]:pointer-events-none [&>svg]:size-3.5!",
  {
    variants: {
      variant: {
        default: "",
        outline: "shadow-[inset_0_0_0_1px_var(--border)]",
      },
      tone: {
        none: "",
        success: "text-success",
        danger: "text-danger",
        warning: "text-warning",
        info: "text-info",
        pending: "text-pending",
        working: "text-working",
        ready: "text-ready",
      },
      fill: {
        true: "bg-current/12",
        false: "",
      },
    },
    defaultVariants: {
      variant: "default",
      tone: "none",
      fill: false,
    },
  },
);

function Badge({
  className,
  variant = "default",
  tone = "none",
  fill = false,
  asChild = false,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span";

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      data-tone={tone}
      className={cn(badgeVariants({ variant, tone, fill }), className)}
      {...props}
    />
  );
}

export { Badge };
