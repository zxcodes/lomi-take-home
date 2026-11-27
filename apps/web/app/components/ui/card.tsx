import * as React from "react";

import { cn } from "@/lib/utils";

// A panel on the canvas: 14px radius, a hairline edge instead of a border. Rows inside a
// card separate with 1px borders; the card itself has no padding.
function Card({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"div"> & { variant?: "default" | "list" | "padded" }) {
  return (
    <div
      data-slot="card"
      data-variant={variant}
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-xl bg-card text-card-foreground shadow-panel",
        // A list card is an item group: rows separated by hairlines.
        variant === "list" && "divide-y divide-border",
        variant === "padded" && "p-5",
        className,
      )}
      {...props}
    />
  );
}

export { Card };
