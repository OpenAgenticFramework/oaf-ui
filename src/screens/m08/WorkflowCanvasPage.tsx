// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The workflow page's frame** (oaf-ui#114; proposal v1 section 4.8, decisions 21–24; LAYOUT.md): the same
 * kind of page as the agent's (`m06/AgentCanvasPage`). The canvas fills the view and ONE right panel holds
 * everything, tabs **Run · Edit · Runs · Versions** (Alt+Shift+U/E/R/V; R is Runs, so Run is U, the proposal's
 * open question 1). Whoever only uses the workflow sees Run and Runs: Edit and Versions are left out, never
 * disabled. The panel's head is the page header (`PanelHeader`: the name as the h1, the badges, ⋯; a second row
 * only for a draft or somebody else's lock). Below 600 px the panel is the bottom sheet, starting as its peek.
 *
 * This component only arranges: the page (`WorkflowPage`) owns the tab, whether the panel is open, and every
 * tab's content. A tab's content mounts the first time it is shown and then stays (its state is kept).
 */
import { Activity, History, Pencil, Play } from "lucide-react";
import { useState, type ReactNode } from "react";
import { PanelHeader, RightPanel, type PanelTab } from "../../ds/components/rightPanel";
import type { RibbonFlag } from "../../ds/components/ribbon";
import { usePageTitle } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { versionFromUrl } from "./versionView";
import "./workflowPage.css";

export type WorkflowTab = "run" | "edit" | "runs" | "versions";
export const WORKFLOW_TABS: readonly WorkflowTab[] = ["run", "edit", "runs", "versions"];

/**
 * The tab the address names (`?tab=edit`), if any. A run named (`?run=`) with no tab opens Runs, and so does a
 * run named with Edit: a run is not edited, and the run in the address wins (as picking one from Edit does).
 * A version named (`?version=`) opens Versions.
 */
export function tabFromUrl(search: string): WorkflowTab | null {
  const params = new URLSearchParams(search);
  const tab = params.get("tab");
  const run = params.get("run");
  if (run && (tab === "edit" || !WORKFLOW_TABS.includes(tab as WorkflowTab))) return "runs";
  // A version named (`?version=`) opens Versions, where it is read: it is not edited, nor a run.
  if (!run && versionFromUrl(search) !== null) return "versions";
  return WORKFLOW_TABS.includes(tab as WorkflowTab) ? (tab as WorkflowTab) : null;
}

/** The tabs a person sees: Run and Runs for everyone, Edit and Versions for whoever may edit. */
export function tabsFor(canEdit: boolean): WorkflowTab[] {
  return canEdit ? ["run", "edit", "runs", "versions"] : ["run", "runs"];
}

export interface WorkflowCanvasPageProps {
  id: string;
  name: string;
  canEdit: boolean;
  tab: WorkflowTab;
  onTabChange(tab: WorkflowTab): void;
  open: boolean;
  onOpenChange(open: boolean): void;
  badges: ReactNode;
  menu: ReactNode;
  /** The head's second row: the save state and Publish, or somebody else's lock. */
  below?: ReactNode;
  flags: RibbonFlag[];
  run: ReactNode;
  edit: ReactNode;
  runs: ReactNode;
  versions: ReactNode;
  /** The canvas or the list of steps. */
  stage: ReactNode;
  /** The floating island over the stage: the run picker, Add step and View as list. */
  tools: ReactNode;
  /** Where focus goes when the panel closes: the step that opened it. */
  returnFocus?(): HTMLElement | null;
}

export function WorkflowCanvasPage(props: WorkflowCanvasPageProps) {
  const { name, canEdit, tab, badges, menu, below, flags } = props;
  const t = useT();
  usePageTitle(name);
  const [wide, setWide] = useState(false);
  const [peek, setPeek] = useState(0);
  const allowed = tabsFor(canEdit);
  const [visited, setVisited] = useState<ReadonlySet<WorkflowTab>>(() => new Set([tab]));
  if (!visited.has(tab)) setVisited(new Set([...visited, tab]));

  const panelTabs: PanelTab[] = [
    { value: "run", label: t("workflowCanvas.tab_run"), icon: Play, shortcut: "U", content: visited.has("run") && <div className="grid h-full">{props.run}</div> },
  ];
  if (allowed.includes("edit"))
    panelTabs.push({ value: "edit", label: t("workflowCanvas.tab_edit"), icon: Pencil, shortcut: "E", content: visited.has("edit") && <div className="grid gap-4 p-4">{props.edit}</div> });
  panelTabs.push({ value: "runs", label: t("workflowCanvas.tab_runs"), icon: Activity, shortcut: "R", content: visited.has("runs") && <div className="p-4">{props.runs}</div> });
  if (allowed.includes("versions"))
    panelTabs.push({ value: "versions", label: t("workflowCanvas.tab_versions"), icon: History, shortcut: "V", content: visited.has("versions") && <div className="p-4">{props.versions}</div> });
  const tabLabel = panelTabs.find((p) => p.value === tab)?.label ?? panelTabs[0].label;

  return (
    <div className="oaf-wf-page" data-canvas-page="" data-testid="workflow-page" style={{ ["--oaf-wf-peek" as string]: `${peek}px` }}>
      {/* The panel comes first: its head is the page header, so the h1 is the first heading and Tab reaches
          Publish and ⋯ before the canvas. */}
      <RightPanel
        id={props.id}
        label={t("workflowCanvas.panel")}
        tabs={panelTabs}
        value={allowed.includes(tab) ? tab : "run"}
        onValueChange={(next) => props.onTabChange(next as WorkflowTab)}
        open={props.open}
        onOpenChange={props.onOpenChange}
        wide={wide}
        onWideChange={setWide}
        onPeekHeightChange={setPeek}
        labels={{ close: t("workflowCanvas.close_panel"), wide: t("workflowCanvas.wide_panel"), tabList: t("workflowCanvas.views"), expand: t("workflowCanvas.open_tab", { tab: tabLabel }) }}
        ribbon={{ flags }}
        returnFocus={props.returnFocus}
        header={<PanelHeader title={name} badges={badges} actions={menu} below={below} />}
      />
      <div className="oaf-wf-page__stage">
        <div role="group" aria-label={t("workflowCanvas.toolbar")} className="oaf-wf-page__tools">
          {props.tools}
        </div>
        {props.stage}
      </div>
    </div>
  );
}
