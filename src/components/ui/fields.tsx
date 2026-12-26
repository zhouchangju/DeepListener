import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const field =
  "h-[var(--control-height)] min-w-0 rounded-md border border-input bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input {...props} className={cn(field, className)} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select {...props} className={cn(field, className)} />;
}
