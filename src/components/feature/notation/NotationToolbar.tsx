"use client";

import React from "react";
import { Button } from "@/components/ui/button";
import { NotationType } from "./types";
import { cn } from "@/lib/utils";
import { Zap, Link as LinkIcon, TrendingDown, CircleOff, MousePointer2 } from "lucide-react";
import { useTranslations } from "next-intl";

interface NotationToolbarProps {
  activeTool: NotationType | null;
  onToolChange: (tool: NotationType | null) => void;
}

export const NotationToolbar = ({ activeTool, onToolChange }: NotationToolbarProps) => {
  const t = useTranslations("feature.notation");

  const tools: { type: NotationType; label: string; icon: React.ElementType; color: string }[] = [
    { type: "stress", label: t("stress"), icon: Zap, color: "text-primary bg-primary/10 border-primary/25" },
    { type: "linking", label: t("linking"), icon: LinkIcon, color: "text-warning-text bg-warning/10 border-warning/30" },
    { type: "reduction", label: t("weak"), icon: TrendingDown, color: "text-muted-foreground bg-accent border-border" },
    { type: "elision", label: t("elision"), icon: CircleOff, color: "text-destructive bg-destructive/10 border-destructive/30" },
  ];

  return (
    <div className="flex items-center gap-2 p-2 bg-card rounded-full border border-border shadow-sm self-center">
      <Button
        variant="ghost"
        size="sm"
        className={cn(
          "rounded-full px-3 h-8 text-xs gap-1.5",
          activeTool === null && "bg-muted text-foreground shadow-inner"
        )}
        onClick={() => onToolChange(null)}
      >
        <MousePointer2 className="w-3.5 h-3.5" />
        {t("select")}
      </Button>

      <div className="w-px h-4 bg-border mx-1" />

      {tools.map((tool) => {
        const isActive = activeTool === tool.type;
        const Icon = tool.icon;

        return (
          <Button
            key={tool.type}
            variant="ghost"
            size="sm"
            className={cn(
              "rounded-full px-3 h-8 text-xs gap-1.5 transition-all",
              isActive ? tool.color + " shadow-sm" : "text-muted-foreground hover:text-foreground"
            )}
            onClick={() => onToolChange(tool.type)}
          >
            <Icon className="w-3.5 h-3.5" />
            {tool.label}
          </Button>
        );
      })}
    </div>
  );
};
