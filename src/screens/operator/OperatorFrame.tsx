// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The operator's server pages in one frame** (oaf-ui#127; audit §1.11, W15). One page, `Server`,
 * with its sections as links like Settings' (`SettingsFrame`, decision 26) and Connections'
 * (`ConnectionsFrame`): Health · Maintenance · Run limits · Telemetry · Trust · Sign-in (who may sign up, and the sign-in providers) · Addresses ·
 * Email · Egress · Keys · Workspaces · Users, each at the address it always had, so a link, a reload, a new tab and the
 * browser's history all land on the same one, and `aria-current` says which is open.
 *
 * The navigation used to hold all nine as entries of their own, and on a 900-px screen the drawer
 * scrolled and the last one was cut. It now holds one, `Server`, that opens Health.
 *
 * `/operator/notifications` is not a section: it is reachable from nowhere today (it says Telegram is
 * not available yet, oaf-api#534), and a section link is a way in.
 *
 * **Widths follow the mockups' layouts** (decision 25, `src/ds/LAYOUT.md`): the frame is the list width
 * (centred in the work area, like every page), the three sections whose main component is a table
 * (Trust, Egress, Workspaces, Users) take all of it, and the forms and reading pages keep to the content width
 * (760 px) inside it, as Settings' sections do. So the title and the links stay put from one section
 * to the next.
 *
 * The links wrap rather than scroll on a phone, so at 390 px none of the twelve is cut off.
 *
 * Loaded with the operator console's chunk, with its own words (`lazy/operatorFrame.json`).
 */
import type { ReactNode } from "react";
import { cn } from "../../ds/cn";
import { Page, PageHeader, type PageWidth } from "../../ds/patterns/Page";
import { SectionLinks } from "../../ds/patterns/SectionLinks";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import frameWords from "../../i18n/lazy/operatorFrame.json";

addCatalogue(frameWords);

export type OperatorSection = "health" | "maintenance" | "run_limits" | "telemetry" | "trust" | "sign_up" | "addresses" | "email" | "egress" | "keys" | "workspaces" | "users";

/** Each section's address and width, in the order the links are offered. */
export const OPERATOR_SECTIONS: { id: OperatorSection; path: string; width: PageWidth }[] = [
  { id: "health", path: "/operator/health", width: "content" },
  { id: "maintenance", path: "/operator/maintenance", width: "content" },
  { id: "run_limits", path: "/operator/run-limits", width: "content" },
  { id: "telemetry", path: "/operator/telemetry", width: "content" },
  { id: "trust", path: "/operator/trust", width: "list" },
  { id: "sign_up", path: "/operator/sign-up", width: "content" },
  { id: "addresses", path: "/operator/addresses", width: "content" },
  { id: "email", path: "/operator/email", width: "content" },
  { id: "egress", path: "/operator/egress", width: "list" },
  { id: "keys", path: "/operator/keys", width: "content" },
  { id: "workspaces", path: "/operator/workspaces", width: "list" },
  { id: "users", path: "/operator/users", width: "list" },
];

/** The section `path` names, or `undefined` for an address under `/operator` that is none of them. */
export function operatorSection(path: string): OperatorSection | undefined {
  return OPERATOR_SECTIONS.find((s) => s.path === path)?.id;
}

/**
 * The frame: the page's one title, `action` at its far end (Health's Refresh), the section links and
 * the section itself. Each section brings its own h2s.
 */
export function OperatorFrame({ current, action, children }: { current: OperatorSection; action?: ReactNode; children: ReactNode }) {
  const t = useT();
  const width = OPERATOR_SECTIONS.find((s) => s.id === current)?.width ?? "content";
  return (
    <Page width="list">
      {/* `PageHeader` is as tall as a button whether or not this section has one (Health's Refresh), so
          the links do not move up and down from one section to the next. */}
      <PageHeader title={t("operator.frame.title")} action={action} />
      <SectionLinks
        label={t("operator.frame.sections")}
        current={current}
        links={OPERATOR_SECTIONS.map((s) => ({ id: s.id, href: s.path, label: t(`operator.frame.section.${s.id}`) }))}
      />
      <div data-section={current} data-width={width} className={cn("grid min-w-0 content-start gap-6", width === "content" && "max-w-content")}>
        {children}
      </div>
    </Page>
  );
}
