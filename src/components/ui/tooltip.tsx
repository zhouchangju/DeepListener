"use client";

import { useId, useState, type ReactElement, cloneElement } from "react";

export function Tooltip({
  label,
  children,
}: {
  label: string;
  children: ReactElement<{ "aria-describedby"?: string }>;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <span
      className="relative inline-flex"
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
      onPointerEnter={() => setVisible(true)}
      onPointerLeave={() => setVisible(false)}
      onKeyDown={(event) => {
        if (event.key === "Escape") setVisible(false);
      }}
    >
      {cloneElement(children, { "aria-describedby": id })}
      <span
        id={id}
        role="tooltip"
        hidden={!visible}
        className="absolute top-full right-0 z-50 w-max max-w-56 rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-card"
      >
        {label}
      </span>
    </span>
  );
}
