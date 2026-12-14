import type { ComponentProps } from "react";
import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary disabled:opacity-60",
);

export function Button({ className, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      data-slot="button"
      className={cn(buttonVariants(), className)}
      {...props}
    />
  );
}
