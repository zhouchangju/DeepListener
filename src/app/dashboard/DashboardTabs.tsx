"use client";

import { useState } from "react";
import { OverviewSection } from "./sections/OverviewSection";
import { MemorySection } from "./sections/MemorySection";
import { WorkloadSection } from "./sections/WorkloadSection";
import { BehaviorSection } from "./sections/BehaviorSection";
import { Tabs } from "@/components/ui/tabs";
import { LayoutDashboard, Brain, Activity, Trophy } from "lucide-react";
import { useTranslations } from "next-intl";
import { DashboardData } from "./types";

interface DashboardTabsProps {
  data: DashboardData;
}

export function DashboardTabs({ data }: DashboardTabsProps) {
  const t = useTranslations("dashboard");
  const [activeTab, setActiveTab] = useState("overview");

  const tabs = [
    { id: "overview", label: t("overview"), icon: LayoutDashboard },
    { id: "memory", label: t("memory"), icon: Brain },
    { id: "workload", label: t("workload"), icon: Activity },
    { id: "behavior", label: t("behavior"), icon: Trophy },
  ];

  return (
    <div className="space-y-6">
      <Tabs
        label={t("tabAria")}
        items={tabs.map(({ id, label, icon: Icon }) => ({
          id,
          label: (
            <>
              <Icon className="size-4" aria-hidden />
              {label}
            </>
          ),
        }))}
        value={activeTab}
        onChange={setActiveTab}
      >
        {activeTab === "overview" && (
          <OverviewSection
            learntCount={data.learntCount}
            totalHours={data.totalHours}
            totalTracks={data.totalTracks}
            totalSentences={data.totalSentences}
          />
        )}
        {activeTab === "memory" && (
          <MemorySection
            stabilityData={data.stabilityData}
            retentionData={data.retentionData}
            leeches={data.leeches}
          />
        )}
        {activeTab === "workload" && (
          <WorkloadSection
            pastData={data.pastData}
            futureData={data.futureData}
            overdueData={data.overdueData}
          />
        )}
        {activeTab === "behavior" && (
          <BehaviorSection
            heatmapData={data.heatmapData}
            radarData={data.radarData}
            tagData={data.tagData}
          />
        )}
      </Tabs>
    </div>
  );
}
