"use client";

import { Captions } from "lucide-react";
import { Button } from "@/components/ui/button";

interface VideoSubtitleBarProps {
  visible: boolean;
  subtitle: string | null;
  onVisibleChange: (visible: boolean) => void;
}

export function VideoSubtitleBar({
  visible,
  subtitle,
  onVisibleChange,
}: VideoSubtitleBarProps) {
  return (
    <section className="border-b border-media-text/15 bg-media-canvas text-media-text">
      {visible && (
        <div
          aria-live="off"
          className="flex min-h-16 items-center justify-center bg-black/80 px-6 py-3"
        >
          <p className="line-clamp-2 max-w-4xl text-center text-base font-medium leading-6 text-media-text [text-shadow:0_1px_3px_var(--media-canvas)] sm:text-lg">
            {subtitle ?? "\u00a0"}
          </p>
        </div>
      )}

      <div className="flex justify-end px-3 py-1.5">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-pressed={visible}
          className="text-media-text/90 hover:bg-media-text/10 hover:text-media-text"
          onClick={() => onVisibleChange(!visible)}
        >
          <Captions aria-hidden="true" />
          {visible ? "Hide subtitles" : "Show subtitles"}
        </Button>
      </div>
    </section>
  );
}

