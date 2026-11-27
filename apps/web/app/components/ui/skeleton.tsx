import { cn } from "@/lib/utils";

// A bone: a short track-coloured bar where a value will appear.
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn("h-2 w-30 rounded-full bg-track shadow-track", className)}
      {...props}
    />
  );
}

export { Skeleton };
