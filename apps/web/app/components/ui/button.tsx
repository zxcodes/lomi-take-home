import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import * as React from "react";

import { cn } from "@/lib/utils";

// Anatomy from DESIGN.md: 36px default, 10px radius, brand fill with a top sheen for the one
// primary action, a hairline-edged neutral for secondary actions, ghost for quiet ones.
const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border-0 text-sm font-medium whitespace-nowrap transition-[background-color,box-shadow] duration-150 ease-out outline-none select-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring active:scale-98 disabled:pointer-events-none disabled:opacity-50 aria-invalid:outline-2 aria-invalid:outline-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-brand bg-sheen text-brand-foreground shadow-control hover:bg-brand-hover",
        outline: "bg-control text-foreground shadow-edge hover:bg-control-hover",
        secondary: "bg-secondary text-secondary-foreground hover:bg-control-hover",
        ghost:
          "bg-transparent text-muted-foreground hover:bg-foreground/5 hover:text-foreground aria-pressed:bg-plate aria-pressed:text-foreground aria-pressed:shadow-plate",
        destructive: "bg-destructive/10 text-destructive hover:bg-destructive/20",
        link: "h-auto! bg-transparent p-0! text-brand underline underline-offset-3 active:scale-100",
      },
      size: {
        default: "h-9 gap-1.5 px-3",
        xs: "h-6 gap-1 rounded-md px-2 text-xs [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 px-2.5 text-ui",
        lg: "h-10 gap-1.5 px-4",
        icon: "size-9",
        "icon-xs": "size-6 rounded-md [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button };
