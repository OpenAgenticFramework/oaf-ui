// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Workspace settings by address** (oaf-ui#109; audit W7). One page, `Workspace settings`, with its
 * sections as links like Connections' (`ConnectionsFrame`): General · Models · Runs · Usage · Alerts ·
 * Notifications · Security · Delete workspace, each at its own address so a link, a reload, a new tab
 * and the browser's history all land on the same one, and `aria-current` says which is open.
 *
 * It used to be one 2,200-px page of inline forms and link cards to sub-pages that each had their own
 * title and a "Back to workspace settings" link. Every setting is now in exactly one section
 * (decision 20, one place for each thing). People is not here: it is its own entry in the navigation.
 *
 * **A section a person may not use is left out**, never shown disabled, by the same actions the
 * sections were gated on before: Models `provider.read`, Usage `usage.read`, Alerts `alert.read`,
 * Notifications `notification_settings.manage`, Security for admins and owners (require two-factor)
 * or whoever holds `assistant.settings.manage` (acting without asking), Delete `tenancy.delete`. Its
 * address opens General instead, so no read of a section somebody cannot use ever starts.
 *
 * **Widths follow the mockups' layouts** (CONTRIBUTING-SCREENS.md): the forms sit at the content
 * width (760 px), and the two sections whose main component is a table (Usage, Alerts) at the list
 * width (1040 px). The left edge stays put either way.
 *
 * **A deleted workspace shows that, on every section**: nothing in it can be changed any more, and
 * what happens next is the one thing to say.
 *
 * Loaded with its route, with its own words (`lazy/settingsFrame.json`).
 */
import { Suspense, type ReactNode } from "react";
import { useCurrentTenant, useMe, useMyActions } from "../../api/react";
import { cn } from "../../ds/cn";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import settingsWords from "../../i18n/lazy/settingsFrame.json";
import { lazyRoute } from "../../lazyRoute";
import { Link } from "../../shell/router";
import { ModelDefaults } from "../m04/ModelDefaults";
import ChatAdapterSettings, { NOTIFICATION_SETTINGS_MANAGE } from "../m13/ChatAdapterSettings";
import Usage, { USAGE_READ } from "../m13/Usage";
import { PROVIDER_MANAGE } from "../m15/assistant";
import { ActWithoutAskingSetting, ASSISTANT_SETTINGS_MANAGE } from "../m15/actWithoutAsking";
import AlertRules, { ALERT_READ } from "./AlertRules";
import { mayInvite } from "./mayInvite";
import RunSettings from "./RunSettings";
import { About, DangerZone, Deleted } from "./Workspace";

addCatalogue(settingsWords);

/**
 * Require two-factor for all members (oaf-ui#56). Loaded when this section draws it, with its own
 * catalogue, so a setting two roles out of five ever see is not loaded for everybody.
 */
const RequireTwoFactor = lazyRoute(() => import("./RequireTwoFactor"));

export type SettingsSection = "general" | "models" | "runs" | "usage" | "alerts" | "notifications" | "security" | "danger";

/** M04: the model defaults are read with this and changed with `provider.manage`. */
const PROVIDER_READ = "provider.read";
const DELETE_ACTION = "tenancy.delete";

/** Each section's address, in the order the links are offered. */
export const SETTINGS_SECTIONS: { id: SettingsSection; path: string }[] = [
  { id: "general", path: "/settings" },
  { id: "models", path: "/settings/models" },
  { id: "runs", path: "/settings/runs" },
  { id: "usage", path: "/settings/usage" },
  { id: "alerts", path: "/settings/alerts" },
  { id: "notifications", path: "/settings/notifications" },
  { id: "security", path: "/settings/security" },
  { id: "danger", path: "/settings/danger" },
];

/** Settings → Models: where the assistant's model is changed (Home links here). */
export const SETTINGS_MODELS_PATH = "/settings/models";

/** The sections this person may use, by what `listRoles` gives their role. */
function useSections(): Set<SettingsSection> {
  const actions = useMyActions();
  const me = useMe();
  const may: Record<SettingsSection, boolean> = {
    general: true,
    models: actions.has(PROVIDER_READ),
    runs: true,
    usage: actions.has(USAGE_READ),
    alerts: actions.has(ALERT_READ),
    notifications: actions.has(NOTIFICATION_SETTINGS_MANAGE),
    security: mayInvite(me.role) || actions.has(ASSISTANT_SETTINGS_MANAGE),
    danger: actions.has(DELETE_ACTION),
  };
  return new Set(SETTINGS_SECTIONS.filter((s) => may[s.id]).map((s) => s.id));
}

/** The settings page for `path` (`/settings` and the section addresses under it). */
export default function Settings({ path }: { path: string }) {
  const tenant = useCurrentTenant();
  const offered = useSections();
  if (tenant.state === "deleted") return <Deleted tenant={tenant} />;
  const asked = SETTINGS_SECTIONS.find((s) => s.path === path)?.id ?? "general";
  const current = offered.has(asked) ? asked : "general";
  return (
    <SettingsFrame current={current} offered={offered}>
      <Section id={current} />
    </SettingsFrame>
  );
}

function Section({ id }: { id: SettingsSection }) {
  const actions = useMyActions();
  const me = useMe();
  switch (id) {
    case "general":
      return <About />;
    case "models":
      return <ModelDefaults mayManage={actions.has(PROVIDER_MANAGE)} />;
    case "runs":
      return <RunSettings />;
    case "usage":
      return <Usage />;
    case "alerts":
      return <AlertRules />;
    case "notifications":
      return <ChatAdapterSettings />;
    case "security":
      return (
        <>
          {actions.has(ASSISTANT_SETTINGS_MANAGE) && <ActWithoutAskingSetting />}
          {/* Admins see it; only an owner may change it, which the section itself says. */}
          {mayInvite(me.role) && (
            <Suspense fallback={null}>
              <RequireTwoFactor />
            </Suspense>
          )}
        </>
      );
    case "danger":
      return <DangerZone />;
  }
}

/** Sections whose main component is a table: the list width. The rest, forms: the content width. */
const LIST_WIDTH: ReadonlySet<SettingsSection> = new Set(["usage", "alerts"]);

export function SettingsFrame({ current, offered, children }: { current: SettingsSection; offered: ReadonlySet<SettingsSection>; children: ReactNode }) {
  const t = useT();
  return (
    <Page className={cn("gap-6", LIST_WIDTH.has(current) ? "max-w-list" : "max-w-content")}>
      <PageHeader title={t("settings.workspace.title")} />
      <nav aria-label={t("settings.sections")}>
        <ul className="flex flex-wrap gap-1 border-b border-border">
          {SETTINGS_SECTIONS.filter((s) => offered.has(s.id)).map((s) => (
            <li key={s.id}>
              <Link
                href={s.path}
                aria-current={s.id === current ? "page" : undefined}
                className={cn(
                  "-mb-px inline-block border-b-2 border-transparent px-3 py-2 text-sm font-medium text-fg-muted hover:text-fg",
                  s.id === current && "border-accent text-fg",
                )}
              >
                {t(`settings.section.${s.id}`)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </Page>
  );
}
