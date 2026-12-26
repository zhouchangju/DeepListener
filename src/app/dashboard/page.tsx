import { Page } from "@deeplistener/design-system";
import { prisma } from "@/lib/prisma";
import { DashboardTabs } from "./DashboardTabs";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { getTranslations } from "next-intl/server";
import CourseDashboard from "./CourseDashboard";
import { buildDailyStats, buildDashboardData, formatDuration } from "./analytics";
import DatabaseRecoveryState from "@/components/readiness/DatabaseRecoveryState";
import { getDatabaseRouteReadiness } from "@/lib/route-readiness";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const readiness = await getDatabaseRouteReadiness();
  if (!readiness.ok && readiness.check) {
    return <DatabaseRecoveryState check={readiness.check} />;
  }

  const courses = !!process.env.DEEPLISTENER_COURSE_PACK;
  const library = <Suspense fallback={<StatsSkeleton />}><DashboardContent /></Suspense>;
  return (
    <Page className="space-y-8">
      {courses ? <>
        <CourseDashboard />
        <details className="border-t pt-5 space-y-5">
          <summary className="cursor-pointer font-medium">听力资料库 · 素材、记忆与每日记录</summary>
          {library}
        </details>
      </> : library}
    </Page>
  );
}

async function DashboardContent() {
  const now = new Date();

  const [tracks, tags, totalSentences, studySessions, reviewLogs, allReviewItems, leeches] = await Promise.all([
    prisma.track.findMany({
      where: { isArchived: false },
      select: { status: true, trackType: true },
    }),
    prisma.errorTag.findMany({
      include: { _count: { select: { reviewItems: true } } },
    }),
    // Count only non-archived items so the denominator matches the other
    // metrics (tracks, leeches, allReviewItems all filter isArchived:false).
    prisma.reviewItem.count({ where: { isArchived: false } }),
    prisma.studySession.findMany({
      where: {
        date: { gte: new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000) }
      },
      orderBy: { date: 'desc' },
    }),
    prisma.reviewLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 2000,
      select: { createdAt: true, reviewItemId: true, rating: true },
    }),
    prisma.reviewItem.findMany({
      where: { isArchived: false },
      select: {
        due: true,
        stability: true,
        difficulty: true,
        lapse: true,
        sentence: {
          select: {
            track: { select: { trackType: true } }
          }
        }
      },
    }),
    // A "leech" is a card the user keeps forgetting — driven by lapse count,
    // not by FSRS difficulty (dr). Previously `dr: { gt: 8 }` excluded easy
    // cards that had lapsed >5 times and was also corrupted by the dr=0
    // default for vault-created items.
    prisma.reviewItem.findMany({
      where: {
        isArchived: false,
        lapse: { gt: 5 }
      },
      select: { id: true, sentence: { select: { text: true } } },
      take: 5
    })
  ]);

  const dashboardData = buildDashboardData({
    tracks,
    tags,
    totalSentences,
    studySessions,
    reviewLogs,
    allReviewItems,
    leeches,
    now,
  });
  const dailyStats = buildDailyStats(studySessions);
  const t = await getTranslations("dashboard");

  return (
    <div className="space-y-10 w-full pb-10">
      <h1 className="sr-only">{t("srTitle")}</h1>
      <DashboardTabs data={dashboardData} />

      <div>
        <h2 className="text-xl font-bold mb-4">{t("dailyLogTitle")}</h2>
        <div className="bg-card rounded-xl border border-border overflow-hidden">
            {dailyStats.length > 0 ? (
                <div className="divide-y divide-border">
                    {dailyStats.map(([date, data]) => (
                        <div key={date} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-accent">
                            <div className="flex items-center gap-4">
                                <div className="text-sm font-bold text-foreground w-24">{date}</div>
                                <div className="text-lg font-bold text-primary tabular-nums">{formatDuration(data.total)}</div>
                            </div>
                            <div className="flex gap-3 text-xs text-muted-foreground">
                                {data.types['LISTENING'] && (
                                    <span className="bg-muted px-2 py-1 rounded">👂 {formatDuration(data.types['LISTENING'])}</span>
                                )}
                                {data.types['SHADOWING'] && (
                                    <span className="bg-primary/10 text-primary px-2 py-1 rounded">🎤 {formatDuration(data.types['SHADOWING'])}</span>
                                )}
                                {data.types['REVIEW'] && (
                                    <span className="bg-warning/15 text-warning px-2 py-1 rounded">📝 {formatDuration(data.types['REVIEW'])}</span>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                <div className="p-8 text-center text-muted-foreground">{t("noSessions")}</div>
            )}
        </div>
      </div>
    </div>
  );
}

function StatsSkeleton() {
  return (
    <div className="space-y-6 w-full">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
         <Skeleton className="h-64 w-full rounded-xl" />
         <Skeleton className="h-64 w-full rounded-xl" />
         <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    </div>
  )
}
