import * as React from "react";

import { cn } from "@/lib/utils";

// Inputs are wells: sunken, with an inset hairline that firms on hover.
function Input({
  className,
  type,
  variant = "default",
  ...props
}: React.ComponentProps<"input"> & { variant?: "default" | "code" | "search" }) {
  return (
    <input
      type={type}
      data-slot="input"
      data-variant={variant}
      className={cn(
        "h-9 w-full min-w-0 rounded-lg border-0 bg-surface-sunken px-2.5 text-sm shadow-inset transition-shadow duration-150 ease-out outline-none placeholder:text-faint-foreground hover:shadow-inset-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:outline-2 aria-invalid:outline-destructive",
        "file:mr-2 file:h-6 file:rounded-md file:border-0 file:bg-control file:px-2 file:text-xs file:font-medium file:text-foreground file:shadow-edge",
        type === "file" && "py-1.5 text-ui",
        variant === "code" && "font-mono tracking-normal",
        // A toolbar search: room for a leading 16px glyph, 13px text, no native clear button.
        variant === "search" && "pl-8 text-ui [&::-webkit-search-cancel-button]:appearance-none",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
