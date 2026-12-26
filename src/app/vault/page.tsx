import { Page, PageHeader } from "@deeplistener/design-system";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import VaultPageClient from "./VaultPageClient";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { getTranslations } from "next-intl/server";
import { getVaultPageData, type VaultSearchParams } from "./vault-query";
import DatabaseRecoveryState from "@/components/readiness/DatabaseRecoveryState";
import { getDatabaseRouteReadiness } from "@/lib/route-readiness";

export const dynamic = "force-dynamic";

export default async function VaultPage({
  searchParams,
}: {
  searchParams?: Promise<VaultSearchParams>;
}) {
  const readiness = await getDatabaseRouteReadiness();
  if (!readiness.ok && readiness.check) {
    return <DatabaseRecoveryState check={readiness.check} />;
  }

  const resolvedSearchParams = await searchParams;
  const t = await getTranslations("vault");

  return (
    <Page>
      <PageHeader
        title={t("pageTitle")}
        description={t("pageSubtitle")}
        actions={<Button asChild><Link href="/review">{t("startReview")}</Link></Button>}
      />
      <Suspense fallback={<VaultListSkeleton />}>
        <VaultContent searchParams={resolvedSearchParams} />
      </Suspense>
    </Page>
  );
}

async function VaultContent({ searchParams }: { searchParams: VaultSearchParams }) {
  const data = await getVaultPageData(searchParams);

  return (
    <VaultPageClient
      {...data}
    />
  );
}

function VaultListSkeleton() {
  return (
    <div className="space-y-4">
      {[1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="flex flex-col gap-2 p-4 border rounded-xl">
          <div className="flex justify-between">
             <Skeleton className="h-6 w-32" />
             <Skeleton className="h-6 w-16" />
          </div>
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ))}
    </div>
  );
}
