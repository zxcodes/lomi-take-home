import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import * as React from "react";

import { cn } from "@/lib/utils";

function RadioGroup({
  className,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive.Root>) {
  return (
    <RadioGroupPrimitive.Root
      data-slot="radio-group"
      className={cn("flex flex-col gap-1.5", className)}
      {...props}
    />
  );
}

// A choice is a well, like an input: sunken, with the brand ring when chosen. Its children sit
// beside the radio mark, so a choice can carry a label and a description.
function RadioGroupItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return (
    <RadioGroupPrimitive.Item
      data-slot="radio-group-item"
      className={cn(
        "group/radio flex w-full cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-surface-sunken px-3 py-2.5 text-left text-sm shadow-inset transition-shadow duration-150 ease-out hover:shadow-inset-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:cursor-default disabled:opacity-55 disabled:hover:shadow-inset data-[state=checked]:shadow-[inset_0_0_0_1.5px_var(--brand)]",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className="size-3.5 shrink-0 rounded-full shadow-[inset_0_0_0_1.5px_var(--input)] group-data-[state=checked]/radio:shadow-[inset_0_0_0_4.5px_var(--brand)]"
      />
      {children}
    </RadioGroupPrimitive.Item>
  );
}

export { RadioGroup, RadioGroupItem };
