// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The Connections page's frame: its title and the sections it holds (design 6.14, "connections,
 * providers and vault in one place"). AI providers stay where they were, at `/connections`; the
 * workspace's connections to other services, MCP servers, APIs, OAuth apps and extensions sit beside them
 * as sections, each at its own address so a link or a reload lands on the same one.
 *
 * Each section lists its things as `ConnectionList` rows (oaf-ui#132, mockup V4) and has one primary
 * action, its Add; with nothing in it, the Add moves into the empty state.
 *
 * The sections are links, not tab buttons: each is a page of its own, so the browser's history,
 * a new tab and a bookmark all work, and `aria-current` says which one is open.
 */
import type { ReactNode } from "react";
import { useMyActions } from "../../api/react";
import { cn } from "../../ds/cn";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import apisWords from "../../i18n/lazy/apis.json";
import listWords from "../../i18n/lazy/connectionsList.json";
import { Link } from "../../shell/router";

// The APIs section's words, and the lists' (oaf-ui#132), load with this (lazily loaded) page, not with the first load.
addCatalogue(apisWords);
addCatalogue(listWords);

export type ConnectionsSection = "providers" | "services" | "mcp" | "apis" | "oauth_apps" | "extensions";

/** Each section's address, and the action (if any) a section needs before it is offered. */
export const CONNECTION_SECTIONS: { id: ConnectionsSection; path: string; needs?: string }[] = [
  { id: "providers", path: "/connections" },
  { id: "services", path: "/connections/services" },
  { id: "mcp", path: "/connections/mcp" },
  // OpenAgenticFramework#598: added APIs, and Add an API.
  { id: "apis", path: "/connections/apis" },
  // `listOAuthApps` needs `oauth_app.manage` (admin): a section that can only be refused is not offered.
  { id: "oauth_apps", path: "/connections/oauth-apps", needs: "oauth_app.manage" },
  { id: "extensions", path: "/connections/extensions" },
];

export function ConnectionsFrame({ current, children }: { current: ConnectionsSection; children: ReactNode }) {
  const t = useT();
  const actions = useMyActions();
  const sections = CONNECTION_SECTIONS.filter((s) => !s.needs || actions.has(s.needs));
  return (
    <Page width="list">
      <div className="grid gap-1">
        <PageHeader title={t("connections.title")} />
        {/* What the page is for, and the promise about keys every section keeps (mockup V4). */}
        <p className="flex flex-col text-sm text-fg-muted tablet:flex-row tablet:flex-wrap tablet:gap-x-2">
          <span>{t("connections.frame.meta_reach")}</span>
          <span aria-hidden className="hidden tablet:inline">
            ·
          </span>
          <span>{t("connections.frame.meta_vault")}</span>
        </p>
      </div>
      {/* One line of links that scrolls sideways on a phone, as the mockup draws it, rather than two rows. */}
      <nav aria-label={t("connections.sections")} className="overflow-x-auto">
        <ul className="flex gap-1 border-b border-border">
          {sections.map((s) => (
            <li key={s.id}>
              <Link
                href={s.path}
                aria-current={s.id === current ? "page" : undefined}
                className={cn(
                  "-mb-px inline-block border-b-2 border-transparent px-3 py-2 text-sm font-medium whitespace-nowrap text-fg-muted hover:text-fg",
                  s.id === current && "border-accent text-fg",
                )}
              >
                {t(`connections.section.${s.id}`)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </Page>
  );
}
