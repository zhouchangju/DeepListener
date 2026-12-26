import { Page, PageHeader } from "@deeplistener/design-system";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, CircleDashed, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { evaluateSetupReadiness, type ReadinessStatus } from "@/lib/setup-readiness";
import { getProviderSummaryAsync } from "@/lib/secrets-store";
import ProviderCardActions from "./ProviderCardActions";
import TranscriptionDecisionGuide from "./TranscriptionDecisionGuide";
import DataSafetyActions from "./DataSafetyActions";
import DatabaseRecoveryDialog from "./DatabaseRecoveryDialog";

export const dynamic = "force-dynamic";

const statusStyles: Record<ReadinessStatus, { className: string }> = {
  ready: {
    className: "border-success/30 bg-success/10 text-success-text",
  },
  action: {
    className: "border-destructive/30 bg-destructive/10 text-destructive",
  },
  limited: {
    className: "border-warning/30 bg-warning/10 text-warning-text",
  },
};

export default async function SetupPage() {
  const t = await getTranslations("setup");
  type SetupKey = Parameters<typeof t>[0];
  const checks = await evaluateSetupReadiness();
  const actions = checks.filter((check) => check.status === "action").length;
  const ready = checks.filter((check) => check.status === "ready").length;
  const providerSummary = await getProviderSummaryAsync();

  return (
    <Page className="max-w-5xl">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-primary">
        <ShieldCheck className="h-4 w-4" />{t("eyebrow")}
      </div>
      <PageHeader
        title={t("heading")}
        description={t("subtitle")}
        actions={<Button asChild variant="outline"><Link href="/setup"><RefreshCw />{t("runAgain")}</Link></Button>}
      />

      <Card className="mb-8 gap-3 border-primary/25 bg-primary/10 py-5 dark:border-primary/20 dark:bg-primary/10">
        <CardContent className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <p className="font-semibold">{actions === 0 ? t("summaryReady") : t("summaryActions", { count: actions })}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t("summaryDetail", { ready, total: checks.length })}</p>
          </div>
          {actions > 0 ? (
            <Button asChild variant="outline">
              <Link href="#setup-readiness-checks">
                {t("reviewChecks")} <ArrowRight />
              </Link>
            </Button>
          ) : (
            <Button asChild>
              <Link href="/library">{t("openLibrary")} <ArrowRight /></Link>
            </Button>
          )}
        </CardContent>
      </Card>

      <TranscriptionDecisionGuide />

      <div id="setup-readiness-checks" className="grid scroll-mt-24 gap-4 md:grid-cols-2">
        {checks.map((check) => {
          const style = statusStyles[check.status];
          const Icon = check.status === "ready" ? CheckCircle2 : check.status === "action" ? AlertTriangle : CircleDashed;
          const statusLabel = check.id === "provider" && check.status === "ready"
            ? t("configured")
            : t(check.status);
          const serverDatabaseNeedsSetup = check.id === "database"
            && check.fixKey === "readiness.database.serverMissingFix";
          return (
            <Card id={check.id === "provider" ? "provider-settings" : undefined} key={check.id} className="gap-4 py-5">
              <CardHeader className="gap-3 px-5">
                <div className="flex items-start justify-between gap-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Icon className="h-5 w-5 text-muted-foreground" /> {t(`readiness.${check.id}.label` as SetupKey)}
                  </CardTitle>
                  <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${style.className}`}>{statusLabel}</span>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 px-5 text-sm">
                <p className="text-muted-foreground">{t(`status${check.status[0].toUpperCase()}${check.status.slice(1)}` as SetupKey)}</p>
                <details className="rounded-lg border bg-background/60 px-3 py-2">
                  <summary className="cursor-pointer font-medium text-foreground">{t("showDetails")}</summary>
                  <div className="mt-2 space-y-3 text-muted-foreground">
                    <p>{t(check.detailKey as SetupKey, check.values)}</p>
                    {check.fixKey && (
                      <>
                        <p className="rounded-lg bg-muted px-3 py-2 font-medium text-foreground">
                          {t("nextPrefix")} {t(check.fixKey as SetupKey, check.values)}
                        </p>
                        {serverDatabaseNeedsSetup && <DatabaseRecoveryDialog />}
                      </>
                    )}
                  </div>
                </details>
                {check.id === "provider" && (
                  <ProviderCardActions summary={providerSummary} />
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <DataSafetyActions />

      <div className="mt-8 flex gap-3 rounded-xl border border-warning/30 bg-warning/10 p-5 text-sm">
        <ShieldAlert className="h-5 w-5 shrink-0 text-warning-text" />
        <div>
          <p className="font-semibold text-warning-text">{t("safetyNotice.title")}</p>
          <p className="mt-1 text-warning-text">{t("safetyNotice.body")}</p>
        </div>
      </div>

      <div className="mt-8 rounded-xl border bg-card p-5 text-sm text-muted-foreground">
        {t("providerNote")}
      </div>
    </Page>
  );
}
