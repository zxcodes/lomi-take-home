import { cn } from "@/lib/utils";

// A key cap. Inside a button it drops its edge and takes the button's ink, so the shortcut
// reads as part of the label.
function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "pointer-events-none inline-flex h-5 w-fit min-w-5 items-center justify-center gap-1 rounded-sm bg-control px-1.25 font-mono text-2xs tracking-normal text-muted-foreground shadow-edge select-none",
        "in-data-[slot=button]:h-4.5 in-data-[slot=button]:min-w-4.5 in-data-[slot=button]:text-[10.5px] in-data-[slot=button]:shadow-none",
        "in-data-[variant=default]:bg-brand-foreground/16 in-data-[variant=default]:text-current",
        "in-data-[variant=outline]:bg-foreground/8 in-data-[variant=ghost]:bg-foreground/8",
        "[&_svg:not([class*='size-'])]:size-3",
        className,
      )}
      {...props}
    />
  );
}

export { Kbd };
