// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { useQuery } from "@tanstack/react-query";
import { useApi } from "../../api/react";
import { usePageTitle } from "../../ds/patterns/Page";
import { useT } from "../../i18n";

/** The phase 0 health page: what the API at the configured address reports about itself. */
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
    <main className="mx-auto grid max-w-xl gap-4 p-8">
      <h1 className="text-2xl font-semibold text-fg">{t("health.title")}</h1>
      {health.isPending && <p>{t("health.loading")}</p>}
      {health.isError && (
        <p role="alert" className="text-danger">
          {t("health.unreachable", { url: apiBaseUrl })}
        </p>
      )}
      {health.data && (
        <ul className="space-y-1">
          <li>{t("health.status", { status: health.data.status })}</li>
          <li>{t("health.version", { version: health.data.version })}</li>
          {/* A build without its commit recorded says so, rather than "Commit:" and nothing after it. */}
          <li>{t("health.commit", { commit: health.data.commit?.trim() || t("health.commit_not_recorded") })}</li>
        </ul>
      )}
    </main>
  );
}
