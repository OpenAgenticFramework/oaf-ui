// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Workspace settings by address** (oaf-ui#109; audit W7). One page, `Workspace settings`, with its
 * sections as links like Connections' (`ConnectionsFrame`): General · Models · Runs · Web access · Usage · Alerts ·
 * Notifications · Teams · API keys · Security · Export data · Delete workspace, each at its own address so a link, a
 * reload, a new tab and the browser's history all land on the same one, and `aria-current` says which is open.
 *
 * It used to be one 2,200-px page of inline forms and link cards to sub-pages that each had their own
 * title and a "Back to workspace settings" link. Every setting is now in exactly one section
 * (decision 20, one place for each thing). People is not here: it is its own entry in the navigation.
 *
 * **A section a person may not use is left out**, never shown disabled, by the same actions the
 * sections were gated on before: Models `provider.read`, Usage `usage.read`, Alerts `alert.read`,
 * Notifications `notification_settings.manage`, Teams and API keys for admins and owners (M01 lets nobody else change a
 * team, or list or make a key: oaf-ui#60, #23), Security for admins and owners (require two-factor)
 * or whoever holds `assistant.settings.manage` (acting without asking), Export data `tenancy.export`, Delete
 * `tenancy.delete`. Its address opens General instead, so no read of a section somebody cannot use ever starts.
 * An address that names no section at all (`/settings/nope`) is not that case: it shows the not-found page
 * (oaf-ui#164), as any other unknown address does. One team's page is under its section (`/settings/teams/<id>`).
 *
 * **The sections are a side list from 960 px**, one row of links that scrolls sideways below that
 * (oaf-ui#135). **Widths follow the mockups' layouts** (CONTRIBUTING-SCREENS.md): the frame is the list
 * width (1040 px) so the side list and a section fit side by side; the forms keep to the content width
 * (760 px) and the sections whose main component is a table (Usage, Alerts, Teams, API keys) take the rest of the
 * row. The frame is centred in the work area and stays put from one section to the next.
 *
 * **A deleted workspace shows that, on every section**: nothing in it can be changed any more, and
 * what happens next is the one thing to say.
 *
 * Loaded with its route, with its own words (`lazy/settingsFrame.json`).
 */
import { Suspense, type ReactNode } from "react";
import { useCurrentTenant, useMe, useMyActions } from "../../api/react";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { SECTION_LINKS_SIDE_FRAME, SectionLinks } from "../../ds/patterns/SectionLinks";
import { cn } from "../../ds/cn";
import { RouteFallback } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import settingsWords from "../../i18n/lazy/settingsFrame.json";
import settingsScreenWords from "../../i18n/lazy/settingsScreen.json";
import { lazyRoute } from "../../lazyRoute";
import NotFoundPage from "../../shell/Blocked";
import { ModelDefaults } from "./Models";
import ChatAdapterSettings, { NOTIFICATION_SETTINGS_MANAGE } from "../m13/ChatAdapterSettings";
import Usage, { USAGE_READ } from "../m13/Usage";
import { PROVIDER_MANAGE } from "../m15/assistant";
import { ActWithoutAskingSetting, ASSISTANT_SETTINGS_MANAGE } from "../m15/actWithoutAsking";
import AlertRules, { ALERT_READ } from "./AlertRules";
import { mayInvite } from "./mayInvite";
import RunSettings from "./RunSettings";
import WebAccess from "./WebAccess";
import { About, DangerZone, Deleted } from "./Workspace";

addCatalogue(settingsWords);
addCatalogue(settingsScreenWords);

/**
 * Require two-factor for all members (oaf-ui#56). Loaded when this section draws it, with its own
 * catalogue, so a setting two roles out of five ever see is not loaded for everybody.
 */
const RequireTwoFactor = lazyRoute(() => import("./RequireTwoFactor"));

/** Settings → API keys (oaf-ui#23): loaded when this section draws it, with its own catalogue. */
const ApiKeys = lazyRoute(() => import("./ApiKeys"));

/** Settings → Teams and Export data (oaf-ui#60): each loaded when its section draws it, with its own catalogue. */
const Teams = lazyRoute(() => import("./Teams"));
const ExportData = lazyRoute(() => import("./ExportData"));

export type SettingsSection = "general" | "models" | "runs" | "web" | "usage" | "alerts" | "notifications" | "teams" | "keys" | "security" | "export" | "danger";

/** M04: the model defaults are read with this and changed with `provider.manage`. */
const PROVIDER_READ = "provider.read";
const DELETE_ACTION = "tenancy.delete";
/** M02: the workspace export; the owner's alone. */
export const EXPORT_ACTION = "tenancy.export";

/** Each section's address, in the order the links are offered. */
export const SETTINGS_SECTIONS: { id: SettingsSection; path: string }[] = [
  { id: "general", path: "/settings" },
  { id: "models", path: "/settings/models" },
  { id: "runs", path: "/settings/runs" },
  { id: "web", path: "/settings/web-access" },
  { id: "usage", path: "/settings/usage" },
  { id: "alerts", path: "/settings/alerts" },
  { id: "notifications", path: "/settings/notifications" },
  { id: "teams", path: "/settings/teams" },
  { id: "keys", path: "/settings/api-keys" },
  { id: "security", path: "/settings/security" },
  { id: "export", path: "/settings/export" },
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
    // Everyone sees which sites agents may open; only an admin changes it (the section says so).
    web: true,
    usage: actions.has(USAGE_READ),
    alerts: actions.has(ALERT_READ),
    notifications: actions.has(NOTIFICATION_SETTINGS_MANAGE),
    teams: mayInvite(me.role),
    keys: mayInvite(me.role),
    security: mayInvite(me.role) || actions.has(ASSISTANT_SETTINGS_MANAGE),
    export: actions.has(EXPORT_ACTION),
    danger: actions.has(DELETE_ACTION),
  };
  return new Set(SETTINGS_SECTIONS.filter((s) => may[s.id]).map((s) => s.id));
}

/** The settings page for `path` (`/settings` and the section addresses under it). */
export default function Settings({ path }: { path: string }) {
  const tenant = useCurrentTenant();
  const offered = useSections();
  // An address that names no section is not a section this person may not use: it leads nowhere (oaf-ui#164).
  const team = teamOf(path);
  const asked = team !== null ? "teams" : SETTINGS_SECTIONS.find((s) => s.path === path)?.id;
  if (!asked) return <NotFoundPage path={path} />;
  if (tenant.state === "deleted") return <Deleted tenant={tenant} />;
  // A section somebody may not use opens General.
  const current = offered.has(asked) ? asked : "general";
  return (
    <SettingsFrame current={current} offered={offered}>
      <Section id={current} teamId={current === "teams" ? team : null} />
    </SettingsFrame>
  );
}

/** The team a `/settings/teams/<id>` address names, or `null` for any other address. */
function teamOf(path: string): string | null {
  const match = /^\/settings\/teams\/([^/]+)$/.exec(path);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

function Section({ id, teamId }: { id: SettingsSection; teamId: string | null }) {
  const actions = useMyActions();
  const me = useMe();
  const tenant = useCurrentTenant();
  switch (id) {
    case "general":
      return <About />;
    case "models":
      return <ModelDefaults mayManage={actions.has(PROVIDER_MANAGE)} />;
    case "runs":
      return <RunSettings />;
    case "web":
      return <WebAccess />;
    case "usage":
      return <Usage />;
    case "alerts":
      return <AlertRules />;
    case "notifications":
      return <ChatAdapterSettings />;
    case "teams":
      return (
        <Suspense fallback={<RouteFallback />}>
          <Teams teamId={teamId} />
        </Suspense>
      );
    case "keys":
      return (
        <Suspense fallback={<RouteFallback />}>
          <ApiKeys />
        </Suspense>
      );
    case "security":
      return (
        <>
          {actions.has(ASSISTANT_SETTINGS_MANAGE) && <ActWithoutAskingSetting />}
          {/* Admins see it; only an owner may change it, which the section itself says. */}
          {mayInvite(me.role) && (
            <Suspense fallback={<RouteFallback />}>
              <RequireTwoFactor />
            </Suspense>
          )}
        </>
      );
    case "export":
      return (
        <Suspense fallback={<RouteFallback />}>
          {/* Keyed on the workspace, so what one workspace's browser storage holds is not read in another. */}
          <ExportData key={tenant.id} />
        </Suspense>
      );
    case "danger":
      return <DangerZone mayExport={actions.has(EXPORT_ACTION)} />;
  }
}

/** Sections whose main component is a table: the list width. The rest, forms: the content width. */
const LIST_WIDTH: ReadonlySet<SettingsSection> = new Set(["usage", "alerts", "teams", "keys"]);

/**
 * The page, its sections as a side list from 960 px and one row that scrolls sideways below that
 * (oaf-ui#135, the user's answer to the mockup's open question: eight sections are more than a row of
 * tabs holds). The frame is the list width so the side list and a form fit side by side; a form
 * section keeps to the content width inside it, a table section takes the rest of the row.
 */
export function SettingsFrame({ current, offered, children }: { current: SettingsSection; offered: ReadonlySet<SettingsSection>; children: ReactNode }) {
  const t = useT();
  return (
    <Page width="list">
      <PageHeader title={t("settings.workspace.title")} section={t(`settings.section.${current}`)} />
      <div className={SECTION_LINKS_SIDE_FRAME}>
        <SectionLinks
          label={t("settings.sections")}
          current={current}
          layout="side"
          overflow="scroll"
          links={SETTINGS_SECTIONS.filter((s) => offered.has(s.id)).map((s) => ({ id: s.id, href: s.path, label: t(`settings.section.${s.id}`) }))}
        />
        {/* The section's forms, details and notes sit straight on the page: one plate under the whole column (TOKENS.md
            "Page ground"), so no dot of the page grid falls under a label or a line. */}
        <div data-section={current} className={cn("oaf-plate grid min-w-0 content-start gap-6", !LIST_WIDTH.has(current) && "max-w-content")}>
          {children}
        </div>
      </div>
    </Page>
  );
}
