import { Loading03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { cn } from "@/lib/utils";

function Spinner({
  className,
  ...props
}: Omit<React.ComponentProps<"svg">, "strokeWidth" | "ref">) {
  return (
    <HugeiconsIcon
      icon={Loading03Icon}
      strokeWidth={1.75}
      data-slot="spinner"
      role="status"
      aria-label="Loading"
      className={cn("size-3.5 shrink-0 motion-safe:animate-spin", className)}
      {...props}
    />
  );
}

export { Spinner };
