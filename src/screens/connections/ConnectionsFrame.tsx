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
import { Page, PageHeader } from "../../ds/patterns/Page";
import { SectionLinks } from "../../ds/patterns/SectionLinks";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import apisWords from "../../i18n/lazy/apis.json";
import listWords from "../../i18n/lazy/connectionsList.json";
import connectionsScreenWords from "../../i18n/lazy/connectionsScreen.json";

// The APIs section's words, and the lists' (oaf-ui#132), load with this (lazily loaded) page, not with the first load.
addCatalogue(apisWords);
addCatalogue(listWords);
addCatalogue(connectionsScreenWords);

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
      {/* `data-menu-drop` (LAYOUT.md, as on Runs): on a phone at a large text size the room beside the menu button is
          narrower than a word of the intro ("workspace's" at 320 px and 200 %), so the block drops under the button
          and uses the page's width (oaf-ui#468). At the default text size nothing moves. */}
      <div className="grid gap-1" data-menu-drop="">
        <PageHeader title={t("connections.title")} section={t(`connections.section.${current}`)} />
        {/* What the page is for, and the promise about keys every section keeps (mockup V4). */}
        <p className="oaf-plate flex w-fit flex-col text-sm text-fg-muted tablet:flex-row tablet:flex-wrap tablet:gap-x-2">
          <span>{t("connections.frame.meta_reach")}</span>
          <span aria-hidden className="hidden tablet:inline">
            ·
          </span>
          <span>{t("connections.frame.meta_vault")}</span>
        </p>
      </div>
      {/* The section links and the section they open are one block, stack-md apart, the page gap above it
          as on Settings. Not in the page's head: on a phone the head keeps room beside the menu button and
          the links would wrap in what is left. */}
      <div className="grid grid-cols-1 gap-stack-md">
        {/* One row that scrolls sideways when it does not fit (a phone, 200 % text), as Settings' does (oaf-ui#165): five links wrapped to a second row left
            "Extensions" alone. The open one is scrolled into view, and a link reached with Tab scrolls itself in. `grid-cols-1`: a column that may be narrower than its
            content, or the row that does not wrap would widen the whole page. */}
        <SectionLinks
          label={t("connections.sections")}
          current={current}
          overflow="scroll"
          links={sections.map((s) => ({ id: s.id, href: s.path, label: t(`connections.section.${s.id}`) }))}
        />
        {children}
      </div>
    </Page>
  );
}
