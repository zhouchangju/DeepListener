"use client";

import { useTranslations } from "next-intl";
import type { DashboardData } from "../types";

export function OverviewSection({
  learntCount,
  totalHours,
  totalTracks,
  totalSentences,
}: Pick<DashboardData, "learntCount" | "totalHours" | "totalTracks" | "totalSentences">) {
  const t = useTranslations("dashboard");
  const totals = [
    [t("totalTracksLabel"), totalTracks],
    [t("learntNote"), learntCount],
    [t("vaultSentencesLabel"), totalSentences],
    [t("hoursProgress"), totalHours.toFixed(1)],
  ];
  return (
    <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
      {totals.map(([title, n]) => (
        <div key={title} className="bg-muted/60 p-4 rounded-xl border border-border">
          <dt className="text-muted-foreground text-sm">{title}</dt>
          <dd className="text-2xl font-bold tabular-nums">{n}</dd>
        </div>
      ))}
    </dl>
  );
}
