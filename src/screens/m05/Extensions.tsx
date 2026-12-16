// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Extensions (Phase 3 Task 2g, M05 section 3): the packages installed here, **read-only for a
 * workspace**. Installing is the installation operator's (a tenant-scope install is closed in phase 3,
 * P3S-3), so this lists what is there, who signed it and which tools it brings, and offers nothing
 * to change. One row per package (oaf-ui#132): its version and publisher, how many tools it brings
 * (listed under it, folded), and when it was installed.
 */
import { useSuspenseQuery } from "@tanstack/react-query";
import { useApi } from "../../api/react";
import { Wrench } from "lucide-react";
import { Badge } from "../../ds/patterns/Badge";
import { Disclosure } from "../../ds/patterns/Disclosure";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { useT } from "../../i18n";
import { PACKAGES_KEY, PAGE, readAll } from "./data";
import { ConnectionList, ConnectionRow, RowWhen } from "../connections/ConnectionList";

export default function Extensions() {
  const t = useT();
  const client = useApi();
  const packages = useSuspenseQuery({
    queryKey: PACKAGES_KEY,
    queryFn: () => readAll((cursor) => client.GET("/v1/extension-packages", { params: { query: { limit: PAGE, cursor } } })),
  }).data;
  return (
    <>
      <h2 className="text-base font-semibold text-fg">{t("connections.section.extensions")}</h2>
      <p className="text-sm text-fg-muted">{t("connections.extensions.body")}</p>
      {packages.length === 0 ? (
        <EmptyState titleKey="connections.extensions.empty_title" bodyKey="connections.extensions.empty_body" />
      ) : (
        <ConnectionList label={t("connections.section.extensions")}>
          {packages.map((p) => (
            <ConnectionRow
              key={p.id}
              title={p.package}
              // Who signed it by name; the key's id stays off the row (audit W14).
              meta={t("connections.list.extension_meta", { version: p.version, publisher: p.signer.publisher })}
              state={
                <Badge tone="neutral" icon={Wrench}>
                  {t("connections.list.tools_count", { count: p.tools.length })}
                </Badge>
              }
              when={<RowWhen at={p.installed_at} doneKey="connections.list.installed" neverKey="connections.list.never_used" />}
              below={
                p.tools.length > 0 && (
                  <Disclosure bare className="text-sm" summary={t("connections.list.tools_of", { name: p.package })}>
                    <ul aria-label={t("connections.list.tools_of", { name: p.package })} className="flex flex-wrap gap-2">
                      {p.tools.map((tool) => (
                        <li key={tool} className="rounded-md border border-border px-2 py-1 font-mono text-xs">
                          {tool}
                        </li>
                      ))}
                    </ul>
                  </Disclosure>
                )
              }
            />
          ))}
        </ConnectionList>
      )}
    </>
  );
}
