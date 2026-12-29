// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { useQuery } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Badge } from "../../ds/patterns/Badge";
import { Banner } from "../../ds/patterns/Banner";
import { usePageTitle } from "../../ds/patterns/Page";
import { useT } from "../../i18n";

/**
 * The phase 0 health page: what the API at the configured address reports about itself.
 *
 * Feedback states (F-097): the check in flight is the activity spinner and its words, as a polite status
 * in a busy region; a server that cannot be reached is the offline banner (amber, WifiOff) with Try again;
 * the status the server reports is a badge, green with a check when it says `ok`, amber otherwise.
 */
export default function HealthPage({ apiBaseUrl }: { apiBaseUrl: string }) {
  const t = useT();
  usePageTitle(t("health.title"));
  const client = useApi();
  const health = useQuery({
    queryKey: ["health"],
    queryFn: async () => {
      const { data } = await client.GET("/v1/health");
      if (!data) throw new Error("health");
      return data;
    },
  });

  return (
    // Outside the shell on purpose (it answers before anybody signs in), but headed like every page.
    <main className="oaf-plate mx-auto grid max-w-xl gap-4 p-8" aria-busy={health.isFetching || undefined}>
      <h1 className="text-2xl font-semibold text-fg">{t("health.title")}</h1>
      {health.isPending && (
        <p role="status" data-testid="health-checking" className="m-0 inline-flex items-center gap-inline-xs text-caption font-medium text-activity">
          <LoaderCircle aria-hidden className="size-3.5 shrink-0 fb-spin" />
          {t("health.loading")}
        </p>
      )}
      {health.isError && (
        <Banner
          tone="offline"
          urgent
          title={t("health.unreachable", { url: apiBaseUrl })}
          actions={
            <Button size="sm" variant="secondary" busy={health.isFetching} busyLabel={t("ds.busy.checking")} onClick={() => void health.refetch()}>
              {t("ds.retry")}
            </Button>
          }
        />
      )}
      {health.data && (
        <ul className="space-y-1">
          <li>
            <Badge tone={health.data.status === "ok" ? "ok" : "warning"} data-testid="health-status">
              {t("health.status", { status: health.data.status })}
            </Badge>
          </li>
          <li>{t("health.version", { version: health.data.version })}</li>
          {/* A build without its commit recorded says so, rather than "Commit:" and nothing after it. */}
          <li>{t("health.commit", { commit: health.data.commit?.trim() || t("health.commit_not_recorded") })}</li>
        </ul>
      )}
    </main>
  );
}
