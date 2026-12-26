"use client";

import { Button } from "@/components/ui/button";
import { Flame } from "lucide-react";
import { useTranslations } from "next-intl";

interface DifficultySelectorProps {
  value: string;
  onChange: (value: string) => void;
}

const DIFFICULTIES = [
  { value: "NORMAL", labelKey: "normal", color: "text-muted-foreground", iconColor: "text-muted-foreground", borderColor: "border-border", ringColor: "ring-border" },
  { value: "HARD", labelKey: "hard", color: "text-warning-text", iconColor: "text-warning-text", borderColor: "border-warning", ringColor: "ring-warning/30" },
  { value: "VERY_HARD", labelKey: "veryHard", color: "text-destructive", iconColor: "text-destructive", borderColor: "border-destructive", ringColor: "ring-destructive/30" },
] as const;

export default function DifficultySelector({ value, onChange }: DifficultySelectorProps) {
  const t = useTranslations("difficulties");
  return (
    <div className="flex gap-2">
      {DIFFICULTIES.map((diff) => (
        <Button
          key={diff.value}
          variant="outline"
          size="sm"
          className={`gap-1.5 ${value === diff.value ? `${diff.borderColor} bg-muted ring-1 ${diff.ringColor}` : ""}`}
          onClick={() => onChange(diff.value)}
        >
          <Flame className={`h-3.5 w-3.5 ${diff.value === "NORMAL" ? "opacity-0" : diff.iconColor}`} />
          <span className={value === diff.value ? diff.color : "text-muted-foreground"}>{t(diff.labelKey)}</span>
        </Button>
      ))}
    </div>
  );
}
