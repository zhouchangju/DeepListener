"use client";

import { useId, type ReactNode } from "react";

export function Tabs<T extends string>({
  label,
  items,
  value,
  onChange,
  children,
}: {
  label: string;
  items: readonly { id: T; label: ReactNode }[];
  value: T;
  onChange: (id: T) => void;
  children: ReactNode;
}) {
  const base = useId();
  return (
    <>
      <div className="flex flex-wrap gap-2 border-b" role="tablist" aria-label={label}>
        {items.map((item, index) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`${base}-${item.id}`}
            aria-selected={value === item.id}
            aria-controls={`${base}-panel`}
            tabIndex={value === item.id ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(event) => {
              const next = {
                ArrowRight: (index + 1) % items.length,
                ArrowLeft: (index + items.length - 1) % items.length,
                Home: 0,
                End: items.length - 1,
              }[event.key];
              if (next === undefined) return;
              event.preventDefault();
              const id = items[next].id;
              document.getElementById(`${base}-${id}`)?.focus();
              onChange(id);
            }}
            className="flex items-center gap-2 border-b-2 border-transparent px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground aria-selected:border-primary aria-selected:text-primary"
          >
            {item.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-${value}`} tabIndex={0}>
        {children}
      </div>
    </>
  );
}
