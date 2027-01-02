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
import { CardGridEmpty } from "../../ds/patterns/CardGrid";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import connectionsScreenWords from "../../i18n/lazy/connectionsScreen.json";
import { extensionPackagesQuery } from "./data";
import { ConnectionList, ConnectionRow, RowWhen } from "../connections/ConnectionList";
import { SectionHead } from "../connections/SectionHead";

addCatalogue(connectionsScreenWords);

export default function Extensions() {
  const t = useT();
  const client = useApi();
  const packages = useSuspenseQuery(extensionPackagesQuery(client)).data.items;
  return (
    <>
      <SectionHead title={t("connections.section.extensions")} intro={t("connections.extensions.body")} />
      {packages.length === 0 ? (
        <CardGridEmpty>
          <EmptyState illustration="connections" titleKey="connections.extensions.empty_title" bodyKey="connections.extensions.empty_body" />
        </CardGridEmpty>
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
                  <Disclosure
                    bare
                    className="text-sm"
                    // On a 320 px phone at 200 % text one word of the summary ("Herramientas") is wider than the
                    // row beside the chevron (oaf-ui#468), so a word too long for the line breaks, hyphenated where
                    // the browser can; at the default size every word fits and nothing moves.
                    summary={<span className="min-w-0 hyphens-auto wrap-anywhere">{t("connections.list.tools_of", { name: p.package })}</span>}
                  >
                    <ul aria-label={t("connections.list.tools_of", { name: p.package })} className="flex flex-wrap gap-2">
                      {p.tools.map((tool) => (
                        <li key={tool} className="max-w-full rounded-md border border-border px-2 py-1 font-mono text-xs wrap-anywhere">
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
