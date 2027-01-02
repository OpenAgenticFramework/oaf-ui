// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agent page as a canvas** (slice C3a; proposal v1 sections 4.5 and 4.7, decisions 13–19;
 * COMPONENTS.md "Canvas page"): the agent's diagram fills the view and ONE right panel opens beside it.
 *
 * - **The panel's head is the page header**: the name as the h1 (two lines at most, the full name in its
 *   title), the status and version badges, ⋯, wide and ×; a second row only while there is a draft (the
 *   autosave state and Publish as the one primary when there is something to publish; slice C3b).
 * - **Leaving a field, a section or the Edit tab writes what is pending** (`onLeaveField`,
 *   `onTabChange`): autosave's "on blur" of section 3.4.
 * - **Tabs Chat · Edit · Runs · Versions** (Alt+Shift+C/E/R/V). Whoever only uses the agent sees Chat
 *   and Runs: Edit and Versions are left out, never disabled. The panel is open on entry, on Chat, or on
 *   Edit when the address (`?tab=edit`) or the draft says so; × and Esc close it and its ribbon, with
 *   flags for unpublished changes and a problem, opens it again. Below 600 px it is a bottom sheet that
 *   starts as its peek. The tab the address names wins over a run named with it, so Back lands on the tab
 *   left. Whoever may edit has Edit in the head's row (`AgentEditButton`) while another tab is shown.
 * - **Edit's sections are one grouped list** (agent-detail-4, `PushList`): Configuration, AI & Tools, Memory,
 *   Triggers & API, Tests, each a 44 px row with a one-line summary read from the diagram. A row pushes its
 *   section in the panel under Back and the section's title (never a modal); Back returns to the list.
 * - **The diagram first at every width**, with its tools in one row above it (agent-detail-2): the run picker
 *   and Diagram | List; the Legend at the row's end, or, on a phone, in the More menu.
 * - **A node opens its place**: Edit at that node's field for an editor (the section is chosen, the field
 *   scrolled to and focused, and Esc from it closes the panel), or the node's read-only details at the top
 *   of Chat for a viewer. The node stays marked until the panel closes or shows another tab, and focus
 *   goes back to it on close.
 *
 * - **A run in Chat moves along the diagram** (slice C3c, `runTrace`): the diagram alone reads the latest
 *   run of Chat (to the draft or to the published version, oaf-ui#141) and marks its path, live for a
 *   moment at least; a request for a tab (Edit › Tests → Chat) also opens the panel.
 * - **Any run of the agent on the diagram** (canvas design note, section 3): the run picker, first in the
 *   diagram's toolbar, lists the agent's recent runs; the run named in the address (`?run=`, which with no
 *   tab opens Runs), else Runs' latest while Runs is the tab, else Chat's own latest as before. A picked run's
 *   run and events go through a run trace store of the same kind (`createRunTraceStore`) and the diagram
 *   marks its path as it marks Chat's runs; "No run" clears the page's store, which Chat's next run fills.
 *
 * Everything the page does with the agent (the lock, the save, publish, run, chat, the actions) is the
 * profile's (`AgentProfile`), handed in as slots: this component only arranges it.
 */
import { Activity, Brain, CircleCheck, Code, Cpu, History, List, MessageSquare, Pencil, Settings, Workflow, type LucideIcon } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { MOBILE_QUERY, OVERLAY_PANEL_QUERY, useMediaQuery } from "../../ds/components/layoutShared";
import { PanelHeader, RightPanel, type PanelTab } from "../../ds/components/rightPanel";
import type { RibbonFlag } from "../../ds/components/ribbon";
import { Segmented } from "../../ds/components/segmented";
import { Button } from "../../ds/components/button";
import { PushedHead, PushList, pushRowId, type PushListItem } from "../../ds/patterns/PushList";
import { usePageTitle } from "../../ds/patterns/Page";
import { RunPicker, type RunPickerProps } from "../../ds/patterns/RunPicker";
import { useLiveRun } from "../../api/poll";
import type { Run } from "../../api/runs";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/agentPage.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import { pickerItems, runFromUrl, runPickerLabels, useAddressMoves, useRecentRuns, useRunCheck, writeRunToUrl } from "../m09/recentRuns";
import { Link } from "../../shell/router";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { AgentRobotAvatar } from "../../ds/avatar";
import { asErrorBody } from "../../api/errors";
import { AgentDiagram, nodeDomId, type OpenNode } from "./AgentDiagram";
import { AgentMenuLegendContext } from "./AgentMenu";
import { createRunTraceStore, runHighlight, useRunTrace, type RunTraceStore } from "./runTrace";
import type { AgentDiagramData, EditSection, NodeTarget } from "./agentDiagramModel";
import type { ProfileTab, ProfileTabProps } from "./profile";
import { RobotTakenNote } from "./RobotChoice";
import { markHeadShown, takenOnArrival, useRemembered } from "./robotSeeds";

addCatalogue(words);
addCatalogue(agentsScreenWords);

export type PanelTabId = "chat" | "edit" | "runs" | "versions";
const PANEL_TABS: readonly PanelTabId[] = ["chat", "edit", "runs", "versions"];

/**
 * The tab the address names (`?tab=edit`), if any. The tab named wins: Back to `?tab=edit&run=…` opens Edit, the
 * tab the person left, with the run still on the diagram (the user's choice R1, 2026-12-30). A run named
 * (`?run=`) with no tab opens Runs.
 */
export function tabFromUrl(search: string): PanelTabId | null {
  const params = new URLSearchParams(search);
  const tab = params.get("tab");
  if (PANEL_TABS.includes(tab as PanelTabId)) return tab as PanelTabId;
  return params.get("run") ? "runs" : null;
}

/**
 * The tab the address asks for among the tabs this person has: the tab named when they have it, else Runs for a run
 * named (a viewer's `?tab=edit&run=` opens Runs, the run first, rev-357 P2-2), else none.
 */
function tabFor(search: string, allowed: readonly PanelTabId[]): PanelTabId | null {
  const named = tabFromUrl(search);
  if (named && allowed.includes(named)) return named;
  return runFromUrl(search) !== null ? "runs" : null;
}

/**
 * A phone folds the sheet to its peek for a run in the address, so the diagram shows it, when the address asks for
 * the run there (Runs, or no tab this person has named). Another tab named with it (Edit, left for another page and
 * come back to) asks for that tab: the sheet opens on it.
 */
function foldsForRun(search: string, allowed: readonly PanelTabId[]): boolean {
  return runFromUrl(search) !== null && tabFor(search, allowed) === "runs";
}

/**
 * The head's Edit (the user's choice E1, 2026-12-30): beside Run for whoever may edit, while Edit is not the tab
 * shown. It opens the Edit tab (the address too, `?tab=edit`), raises a phone's sheet from its peek, and puts focus
 * on the Edit tab, the press having asked for it. Read from the page, which owns the tab.
 */
const EditTabContext = createContext<{ tab: PanelTabId; openEdit(): void } | null>(null);

export function AgentEditButton({ name }: { name: string }) {
  const t = useT();
  const edit = useContext(EditTabContext);
  if (!edit || edit.tab === "edit") return null;
  return (
    <Button size="sm" variant="secondary" aria-label={t("agent_page.edit_name", { name })} onClick={edit.openEdit} data-testid="agent-edit">
      <Pencil aria-hidden />
      {t("agent_page.tab_edit")}
    </Button>
  );
}

/** The store that shows no run: the diagram with "No run" chosen and Chat not run since. */
const NO_TRACE: RunTraceStore = { get: () => null, set: () => undefined, subscribe: () => () => undefined };
const noStore = () => () => undefined;

/** The run a store shows now, heard as it changes. */
function useStoreRun(store: RunTraceStore | undefined): Run | null {
  return useSyncExternalStore(store ? store.subscribe : noStore, () => store?.get()?.run ?? null, () => null);
}

const FOCUSABLE =
  'input:not([type="hidden"]):not(:disabled), textarea:not(:disabled), select:not(:disabled), button:not(:disabled), [role="combobox"]:not(:disabled), [tabindex]:not([tabindex="-1"])';
const squash = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();

/**
 * The control a node's target names inside the Edit tab: the field whose label starts with `text`,
 * else the first control of the section whose heading is `text`, else that heading.
 */
export function findField(root: ParentNode, text: string): HTMLElement | null {
  for (const label of root.querySelectorAll("label")) {
    if (!squash(label.textContent).startsWith(text)) continue;
    const control = label.htmlFor ? document.getElementById(label.htmlFor) : label.querySelector<HTMLElement>(FOCUSABLE);
    // A control that cannot take focus yet (the model, before a provider is chosen): its section instead.
    if (control && !control.matches(":disabled")) return control;
  }
  for (const heading of root.querySelectorAll<HTMLElement>("h2, h3, legend")) {
    if (!squash(heading.textContent).startsWith(text)) continue;
    const section = heading.closest("section, fieldset") ?? heading.parentElement;
    const control = section?.querySelector<HTMLElement>(FOCUSABLE);
    if (control) return control;
    heading.tabIndex = -1;
    return heading;
  }
  return null;
}

const focusOnMount = (el: HTMLElement | null) => el?.focus();

/** Each Edit section's icon in the list of sections. */
const SECTION_ICONS: Record<string, LucideIcon> = { configuration: Settings, ai_tools: Cpu, memory: Brain, triggers_api: Code, tests: CircleCheck };

/**
 * The one-line summary of each Edit section, read from the diagram (what it shows is what the section holds):
 * the model and the tools, the memory, the ways in. A section the diagram says nothing about has a fixed line.
 */
export function sectionSummary(id: string, diagram: AgentDiagramData, t: (key: string, values?: Record<string, unknown>) => string): string | undefined {
  const facet = (name: string) => diagram.agent.facets.find((f) => f.id === name)?.value;
  const few = (names: string[]) => (names.length > 2 ? [...names.slice(0, 2), t("agent_page.sections.more", { count: names.length - 2 })] : names);
  switch (id) {
    case "configuration":
      return t("agent_page.sections.configuration");
    case "ai_tools":
      return [facet("model"), ...few(diagram.capabilities.map((n) => n.title))].filter(Boolean).join(" · ");
    case "memory":
      return facet("memory");
    case "triggers_api":
      return diagram.inputs.length > 0 ? few(diagram.inputs.map((n) => n.title)).join(" · ") : t("agent_page.sections.triggers_none");
    case "tests":
      return t("agent_page.sections.tests");
    default:
      return undefined;
  }
}

export interface CanvasPageProps {
  /** The agent: whose runs the picker lists. */
  agentId: string;
  name: string;
  /** The agent's robot seed (`avatar_seed`): the robot in the head. */
  robotSeed?: string | null;
  /** The agent's uploaded picture (`avatar_file_id`), shown in the head instead of its robot. */
  pictureFileId?: string | null;
  diagram: AgentDiagramData;
  /** Edit and Versions: whoever may edit the agent. */
  canEdit: boolean;
  initialTab: PanelTabId;
  badges: ReactNode;
  menu: ReactNode;
  /** The head's second row (save state, Save, Publish), only while there is a draft. */
  below?: ReactNode;
  flags: RibbonFlag[];
  chat: ReactNode;
  /** The top of the Edit tab: the lock, its notices and the edit actions. */
  editTop: ReactNode;
  sections: ProfileTab[];
  tabProps: ProfileTabProps;
  runs: ReactNode;
  versions: ReactNode;
  /** Moves the panel to a tab from outside (after a publish: Chat). */
  tabRequest?: { tab: PanelTabId; at: number };
  /** Moves the Edit tab to a section from outside (the "no model" notice: AI & Tools). */
  sectionRequest?: { section: string; at: number };
  /** Hears each change of tab, with the tab left (Chat suggests the draft when entered from Edit). */
  onTabChange?(next: PanelTabId, previous: PanelTabId): void;
  /** A field of the Edit tab lost focus, or its section changed: write what is pending. */
  onLeaveField?(): void;
  /** The latest draft run in Chat, which the diagram follows. */
  runTrace?: RunTraceStore;
}

/**
 * A picked run as it happens (`useLiveRun`), written into `store` for the diagram, and heard by the page for
 * the picker's words. Its store is emptied when another run is picked or none.
 */
function PickedRunFeed({ runId, store, onRun }: { runId: string; store: RunTraceStore; onRun(run: Run): void }) {
  const { run, events } = useLiveRun(runId);
  useEffect(() => {
    if (run) {
      store.set({ run, events });
      onRun(run);
    }
  }, [run, events, store, onRun]);
  useEffect(() => () => store.set(null), [store]);
  return null;
}

/**
 * The picker in the diagram's toolbar reads what it shows from here: the diagram keeps its toolbar as it was
 * drawn until the list view changes, so the picker's own props would never move on.
 */
const RunPickerContext = createContext<{ picker: RunPickerProps; notice: ReactNode } | null>(null);

/** The picker and, when the run named is not drawn, the line saying why (read from context: see above). */
function DiagramRunPicker() {
  const value = useContext(RunPickerContext);
  if (!value) return null;
  return (
    <>
      <RunPicker {...value.picker} />
      {value.notice}
    </>
  );
}

/** The diagram with the latest draft run on it: only this re-renders as the run's events arrive. */
function DiagramWithRun({ store, ...props }: Omit<Parameters<typeof AgentDiagram>[0], "run" | "runStatus"> & { store?: RunTraceStore }) {
  const trace = useRunTrace(store);
  // Worked out again only when the diagram or the run changes, not on every render of the page around it.
  const run = useMemo(() => runHighlight(props.data, trace), [props.data, trace]);
  return <AgentDiagram {...props} run={run} runStatus={trace?.run.status} />;
}

export function AgentCanvasPage(props: CanvasPageProps) {
  const { name, diagram, canEdit, badges, menu, below, flags, chat, editTop, sections, tabProps, runs, versions } = props;
  // The robot sent when the agent was made (or copied) was taken just before: said beside the robot in the head, where
  // the person lands, once, until the robot changes. Not a second live region: the Picture field's note is the one
  // that announces a change (and a region drawn with the page is not read anyway).
  const [arrivedTaken] = useState(() => takenOnArrival(props.agentId));
  const robotTaken = useRemembered(props.agentId).taken && arrivedTaken;
  useEffect(() => {
    if (arrivedTaken) markHeadShown(props.agentId);
  }, [arrivedTaken, props.agentId]);
  const headBelow = robotTaken ? (
    <>
      <RobotTakenNote live={false} />
      {below}
    </>
  ) : (
    below
  );
  const t = useT();
  // The panel's h1 is the page header, so the tab is named after it too ("Triage bot - OpenAgenticFramework").
  usePageTitle(name);
  const prefix = `oaf-agent-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const phone = typeof window !== "undefined" && window.matchMedia(MOBILE_QUERY).matches;
  // Heard as the width changes: on a phone the Legend is in the More menu.
  const phoneNow = useMediaQuery(MOBILE_QUERY);
  // Below 960 px the open panel lies over the stage, the tools row's end under it (review 313b P1-1).
  const overlayNow = useMediaQuery(OVERLAY_PANEL_QUERY);
  const allowed: PanelTabId[] = canEdit ? ["chat", "edit", "runs", "versions"] : ["chat", "runs"];
  const [tab, setTabState] = useState<PanelTabId>(() => tabFor(window.location.search, allowed) ?? (allowed.includes(props.initialTab) ? props.initialTab : "chat"));
  // A phone starts with the sheet as its peek, unless the address names a tab (`?tab=chat`): that asks
  // for the tab itself, so the sheet opens on it (oaf-ui#141, A4). A run in the address asks for the run on
  // the diagram: the sheet stays at its peek (Runs chosen, folded) so the marks show, as on the workflow page. A run
  // named with another tab (`?tab=edit&run=`, the tab left before Back) opens the sheet on that tab (`foldsForRun`).
  const [open, setOpen] = useState(() => !phone || (tabFromUrl(window.location.search) !== null && !foldsForRun(window.location.search, allowed)));
  const [wide, setWide] = useState(false);
  // The Edit section pushed in the panel; `null` is the list of sections.
  const [section, setSection] = useState<string | null>(null);
  const sectionsId = `${useId().replace(/[^a-zA-Z0-9_-]/g, "")}-sections`;
  // Focus goes to the pushed section's title when a row pushed it, and back to its row on Back.
  const focusSection = useRef<"title" | string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [details, setDetails] = useState<OpenNode | null>(null);
  // The diagram first at every width (the connectors show the order on a phone too).
  const [listView, setListView] = useState(false);
  // The Legend opened from the More menu, and the button focus goes back to when it closes.
  const [legendOpen, setLegendOpen] = useState(false);
  // Opened from More and still showing: the row keeps no Legend button until it closes (the panel closed meanwhile).
  const [legendFromMenu, setLegendFromMenu] = useState(false);
  const legendFrom = useRef<HTMLElement | null>(null);
  const toolsRoot = useRef<HTMLDivElement | null>(null);
  const legendReturnFocus = useCallback(() => {
    const from = legendFrom.current;
    // ⋯ in a panel that closed to show the Legend (below 960 px) cannot take focus: the row's Legend button, once
    // drawn again, takes it instead.
    if (from && !from.closest('.oaf-rpanel[data-state="closed"]')) return from;
    requestAnimationFrame(() => toolsRoot.current?.querySelector<HTMLElement>(".oaf-ad__tools .oaf-legend__toggle")?.focus());
    return null;
  }, []);
  const onLegendOpenChange = useCallback((next: boolean) => {
    setLegendOpen(next);
    if (!next) setLegendFromMenu(false);
  }, []);
  const openLegend = useCallback((from: HTMLElement | null) => {
    legendFrom.current = from;
    setLegendFromMenu(true);
    // The sheet folds to its peek (the panel closes below 960 px) first: the Legend opens under the tools row, which
    // an open sheet or panel covers (review 313 P1-2, 313b P1-1).
    setOpen(false);
    // After the menu has closed and put focus back on ⋯, so the legend's own focus move comes last.
    requestAnimationFrame(() => setLegendOpen(true));
  }, []);
  // The Legend lives in More on a phone, and below 960 px while the panel lies open over the row (or its Legend,
  // opened from there, still shows).
  const legendInMenu = phoneNow || (overlayNow && (open || legendFromMenu));
  // 600 to 959 px with the panel open: the row ends at the panel's leading edge. When what is left there cannot
  // hold the row's controls (600 to 639 px, and up to about 768 px at 200 % text: narrower than the run picker),
  // the panel covers the stage, as the sheet does on a phone, rather than draw controls under it (review 313c P2-1;
  // HIG split-views.md: a split view wants a regular width). The row's box does not depend on the panel's, so the
  // check is stable once the stage is hidden.
  const panelCovers = usePanelCoversRow(toolsRoot, !phoneNow && overlayNow && open, wide);
  const [peek, setPeek] = useState(0);
  const [focusRequest, setFocusRequest] = useState<{ target: NodeTarget; at: number } | null>(null);
  // The run picked for the diagram: `undefined` follows the default, `null` is "No run" chosen. A picked
  // run has a store of its own, shown at once (no "working for a moment" hold: it is not a new chat run),
  // and Chat's runs keep writing the page's store meanwhile.
  const [picked, setPicked] = useState<string | null | undefined>(() => runFromUrl(window.location.search) ?? undefined);
  const recent = useRecentRuns({ agentId: props.agentId });
  const [pickedTrace] = useState(() => createRunTraceStore(0));
  const [drawnRun, setDrawnRun] = useState<Run | undefined>(undefined);
  // The run Chat had shown when the pick (or "No run") was made. A run Chat starts after that (another id in
  // the page's store) puts the pick away, so Chat's run shows as it always did (canvas review round 1).
  const chatTrace = useStoreRun(props.runTrace);
  const chatRun = chatTrace?.id ?? null;
  const [chatRunAtPick, setChatRunAtPick] = useState(chatRun);
  const lastNode = useRef<string | null>(null);
  const panelId = `${prefix}-panel`;
  // A tab's content mounts the first time it is shown and then stays mounted (its state is kept), so
  // entering the page does not start the reads of four views at once.
  const [visited, setVisited] = useState<ReadonlySet<PanelTabId>>(() => new Set([tab]));
  if (!visited.has(tab)) setVisited(new Set([...visited, tab]));

  // Whatever moved the tab (a click, a shortcut, a node, a request), the page hears it once.
  const tabNow = useRef(tab);
  useLayoutEffect(() => {
    if (tabNow.current !== tab) {
      const previous = tabNow.current;
      tabNow.current = tab;
      props.onTabChange?.(tab, previous);
    }
  });
  const setTab = useCallback((next: string) => {
    setTabState(next as PanelTabId);
    setSelected(null);
    lastNode.current = null;
    // The address says which tab is shown, so a reload or a shared link opens the same one.
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    window.history.replaceState(window.history.state, "", url);
  }, []);

  // A request from outside (after a publish: Chat) moves the tab once, while rendering (no effect).
  const request = props.tabRequest;
  const [seenRequest, setSeenRequest] = useState(request?.at);
  if (request && request.at !== seenRequest) {
    setSeenRequest(request.at);
    if (allowed.includes(request.tab)) {
      setTabState(request.tab);
      setSelected(null);
      setDetails(null);
      // Asked for from inside the page (a test in Chat): the panel shows it, also from its peek.
      setOpen(true);
    }
  }
  const sectionAsked = props.sectionRequest;
  const [seenSection, setSeenSection] = useState(sectionAsked?.at);
  if (sectionAsked && sectionAsked.at !== seenSection) {
    setSeenSection(sectionAsked.at);
    if (sections.some((s) => s.id === sectionAsked.section)) setSection(sectionAsked.section);
  }

  const openPanel = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setSelected(null);
      setDetails(null);
    }
  };

  // Stable for the diagram (memoised), always calling the latest handler.
  const openNode = useRef<(node: OpenNode) => void>(() => undefined);
  const onOpenNode = useCallback((node: OpenNode) => openNode.current(node), []);
  const openNodeNow = (node: OpenNode) => {
    const target: NodeTarget | undefined = node.node?.target ?? node.facet?.target ?? (node.agent ? diagram.agent.target : undefined);
    lastNode.current = node.id;
    if (canEdit && target) {
      setTabState("edit");
      if (sections.some((s) => s.id === target.section)) setSection(target.section as EditSection);
      setFocusRequest({ target, at: Date.now() });
    } else {
      setTabState("chat");
      setDetails(node);
    }
    setSelected(node.id);
    setOpen(true);
  };
  useLayoutEffect(() => {
    openNode.current = openNodeNow;
  });

  // A section pushed or put back by a person: focus its title, or the row it came from.
  useEffect(() => {
    const target = focusSection.current;
    focusSection.current = null;
    if (target === null) return;
    if (target === "title") document.getElementById(`${sectionsId}-title`)?.focus();
    else document.getElementById(pushRowId(sectionsId, target))?.focus();
  }, [section, sectionsId]);
  const pushSection = (next: string | null) => {
    focusSection.current = next === null ? section : "title";
    setSection(next);
    props.onLeaveField?.();
  };

  // A node's field: wait for its section (some load with it), then scroll to it and focus it. Esc from
  // that field closes the panel (`data-esc-closes`, LAYOUT.md), and focus goes back to the node.
  useEffect(() => {
    if (!focusRequest) return;
    let frame = 0;
    let tries = 0;
    const root = () => document.getElementById(panelId);
    const step = () => {
      const panel = root();
      const field = focusRequest.target.find && panel ? findField(panel.querySelector('[data-edit-sections]') ?? panel, focusRequest.target.find) : null;
      if (field) {
        field.setAttribute("data-esc-closes", "");
        field.addEventListener("blur", () => field.removeAttribute("data-esc-closes"), { once: true });
        field.scrollIntoView?.({ block: "center" });
        field.focus({ preventScroll: true });
        return;
      }
      if (++tries < 90) frame = requestAnimationFrame(step);
      else root()?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [focusRequest, panelId]);

  const detailsView = details && (
    <div key={details.id} className="oaf-ad-details" data-testid="node-details">
      {/* Focus moves here when a node is opened, so its details are read next (the node keeps the mark). */}
      <h2 ref={focusOnMount} tabIndex={-1} className="text-sm font-semibold">
        {t("agent_page.details_title")}
      </h2>
      <dl className="grid gap-1 text-sm">
        <dt className="sr-only">{details.facet ? details.facet.label : (details.node?.kind ?? t("agent_page.stage_agent"))}</dt>
        <dd className="font-medium text-fg">{details.facet ? details.facet.label : details.node ? details.node.title : diagram.agent.title}</dd>
        <dd className="text-fg-muted">{details.facet ? details.facet.value : details.node ? details.node.kind : diagram.agent.kind}</dd>
        {details.node?.notes.map((note) => (
          <dd key={note} className="text-fg-muted">
            {note}
          </dd>
        ))}
      </dl>
      <Button
        size="sm"
        variant="secondary"
        className="w-fit"
        onClick={() => {
          setDetails(null);
          setSelected(null);
        }}
      >
        {t("agent_page.details_back")}
      </Button>
    </div>
  );

  const pushed = section === null ? undefined : sections.find((s) => s.id === section);
  const sectionItems: PushListItem[] = sections.map((s) => ({ id: s.id, label: t(s.labelKey), summary: sectionSummary(s.id, diagram, t), icon: SECTION_ICONS[s.id] }));

  const panelTabs: PanelTab[] = [
    {
      value: "chat",
      label: t("agents.page.chat"),
      icon: MessageSquare,
      shortcut: "C",
      content: visited.has("chat") && (
        <div className="grid gap-4 p-4">
          {detailsView}
          {chat}
        </div>
      ),
    },
  ];
  if (canEdit) {
    panelTabs.push({
      value: "edit",
      label: t("agent_page.tab_edit"),
      icon: Pencil,
      shortcut: "E",
      content: visited.has("edit") && (
        <div
          className="grid gap-4 p-4"
          onBlur={(e) => {
            // A field left for another place (not a click inside the same control's popover).
            if (e.target.matches("input, textarea, select, [role='combobox']")) props.onLeaveField?.();
          }}
        >
          {editTop}
          {pushed ? (
            <section key={pushed.id} aria-labelledby={`${sectionsId}-title`} className="grid gap-4" data-edit-sections="" data-section={pushed.id}>
              <PushedHead
                back={t("agent_page.sections.back")}
                title={t(pushed.labelKey)}
                onBack={() => pushSection(null)}
                titleId={`${sectionsId}-title`}
              />
              {pushed.render(tabProps)}
            </section>
          ) : (
            <PushList id={sectionsId} label={t("agent_page.edit_sections")} items={sectionItems} onOpen={(id) => pushSection(id)} />
          )}
        </div>
      ),
    });
  }
  panelTabs.push({ value: "runs", label: t("agents.page.runs"), icon: Activity, shortcut: "R", content: visited.has("runs") && <div className="p-4">{runs}</div> });
  if (canEdit) panelTabs.push({ value: "versions", label: t("agents.profile.versions"), icon: History, shortcut: "V", content: visited.has("versions") && <div className="p-4">{versions}</div> });

  const tabLabel = panelTabs.find((p) => p.value === tab)?.label ?? panelTabs[0].label;

  // The address moved by history (back, forward, a link to this page with another run or tab): read the
  // run and the tab from it again.
  const moves = useAddressMoves();
  const [movesSeen, setMovesSeen] = useState(moves);
  if (moves !== movesSeen) {
    setMovesSeen(moves);
    setPicked(runFromUrl(window.location.search) ?? undefined);
    setChatRunAtPick(chatRun);
    const named = tabFor(window.location.search, allowed);
    if (named) setTabState(named);
    // A link to a run on a phone folds the sheet to its peek, so the diagram shows it.
    if (phone && foldsForRun(window.location.search, allowed)) setOpen(false);
  }
  // Chat started a run since the pick: the pick goes (the address too, below), and Chat's run shows.
  const chatMoved = picked !== undefined && chatRun !== null && chatRun !== chatRunAtPick;
  if (chatMoved) {
    setPicked(undefined);
    setChatRunAtPick(chatRun);
  }
  const addressRun = picked ?? null;
  useEffect(() => {
    // Only the pick's going is written here; a pick made by hand writes the address itself.
    if (addressRun === null && runFromUrl(window.location.search)) writeRunToUrl(null);
  }, [addressRun]);

  // The run named: the one picked, else Runs' latest while Runs is the tab, else Chat's own. It is drawn only
  // once read and found to be this agent's: another agent's run, or an unknown id, draws nothing and says so.
  const shownRun: string | null = chatMoved ? null : picked !== undefined ? picked : tab === "runs" ? (recent.data?.[0]?.id ?? null) : null;
  const check = useRunCheck(shownRun, { kind: "agent", id: props.agentId });
  const drawnId = check.state === "ok" ? shownRun : null;
  // With no run picked and Chat's own on the diagram, the picker names Chat's run, so "No run" can be chosen.
  const chatShown = picked === undefined && shownRun === null ? chatRun : null;
  const pickerValue = chatShown ?? (check.state === "ok" || check.state === "pending" ? shownRun : null);
  // The head's Edit: the Edit tab chosen as a press on the tab would, the sheet raised from its peek, and focus on the
  // tab once it can take it (the button itself leaves the row while Edit is the tab). The sheet's body may still be
  // hidden for a frame or more as it opens (at once under reduced motion, rev-357 P2-3), so each frame tries again
  // until the tab holds focus, for a second at most.
  const openEdit = () => {
    setTab("edit");
    setDetails(null);
    setOpen(true);
    let tries = 0;
    const step = () => {
      const tabEl = document.getElementById(panelId)?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      tabEl?.focus();
      if ((!tabEl || document.activeElement !== tabEl) && ++tries < 60) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  const pickRun = (runId: string | null) => {
    setPicked(runId);
    setChatRunAtPick(chatRun);
    writeRunToUrl(runId);
  };
  // What the diagram reads: the picked run's store; nothing while "No run" (or a refused run) holds and Chat
  // has not run since; else Chat's own store, which "No run" leaves as it is.
  const store = drawnId ? pickedTrace : picked !== undefined && !chatMoved ? NO_TRACE : props.runTrace;
  const drawn = chatShown !== null ? (chatTrace ?? undefined) : drawnId !== null && drawnRun?.id === drawnId ? drawnRun : undefined;
  const refusedRun = shownRun !== null && (check.state === "foreign" || check.state === "missing" || check.state === "error");
  const runNotice =
    refusedRun ? (
      <p role="status" className="flex basis-full flex-wrap items-center gap-x-3 px-2 text-sm text-fg" data-testid="canvas-run-refused" data-reason={check.state}>
        {check.state === "foreign" && (
          <>
            <span>{t("agent_page.run_picker.other_agent")}</span>
            <Link href={`/runs/${encodeURIComponent(shownRun)}`} className="text-accent underline underline-offset-4">
              {t("agent_page.run_picker.open_run")}
            </Link>
          </>
        )}
        {check.state === "missing" && <span>{t("agent_page.run_picker.not_found")}</span>}
        {check.state === "error" && <ApiErrorMessage error={asErrorBody(check.error)} />}
      </p>
    ) : null;
  const pickerProps: RunPickerProps = {
    className: "oaf-ad__picker",
    runs: pickerItems(recent.data, drawn),
    value: pickerValue,
    // A refused run is named: "No run" puts the notice away.
    refused: refusedRun,
    onChange: pickRun,
    onAllRuns: () => {
      setTab("runs");
      setOpen(true);
    },
    labels: runPickerLabels(t, "agent_page.run_picker"),
    loading: recent.isPending,
  };

  return (
    <div ref={toolsRoot} className="oaf-agent-page" data-canvas-page="" data-panel-covers={panelCovers || undefined} style={{ ["--oaf-agent-peek" as string]: `${peek}px` }}>
      {/* The panel comes first: its head is the page header, so the h1 is the first heading and Tab reaches
          Publish and ⋯ before the diagram. */}
      <AgentMenuLegendContext.Provider value={legendInMenu ? openLegend : null}>
        <EditTabContext.Provider value={canEdit ? { tab, openEdit } : null}>
          <RightPanel
            id={panelId}
            label={t("agent_page.panel")}
            tabs={panelTabs}
            value={tab}
            onValueChange={setTab}
            open={open}
            onOpenChange={openPanel}
            wide={wide}
            onWideChange={setWide}
            onPeekHeightChange={setPeek}
            labels={{ close: t("agent_page.close_panel"), wide: t("agent_page.wide_panel"), tabList: t("agent_page.views"), expand: t("agent_page.open_tab", { tab: tabLabel }) }}
            ribbon={{ flags }}
            returnFocus={() => (lastNode.current ? document.getElementById(nodeDomId(prefix, lastNode.current)) : null)}
            header={<PanelHeader title={name} leading={<AgentRobotAvatar agentId={props.agentId} robotSeed={props.robotSeed} pictureFileId={props.pictureFileId} size={32} />} badges={badges} actions={menu} below={headBelow} />}
          />
        </EditTabContext.Provider>
      </AgentMenuLegendContext.Provider>
      <div className="oaf-agent-page__stage">
        {drawnId && <PickedRunFeed key={drawnId} runId={drawnId} store={pickedTrace} onRun={setDrawnRun} />}
        <RunPickerContext.Provider value={{ picker: pickerProps, notice: runNotice }}>
          <DiagramWithRun
            store={store}
            data={diagram}
            idPrefix={prefix}
            selected={selected}
            listView={listView}
            onOpen={onOpenNode}
            legendInMenu={legendInMenu}
            legendOpen={legendOpen}
            onLegendOpenChange={onLegendOpenChange}
            legendReturnFocus={legendReturnFocus}
            toolbar={
              <>
                <DiagramRunPicker />
                <Segmented
                  iconOnly
                  label={t("agent_page.show_as")}
                  value={listView ? "list" : "diagram"}
                  onValueChange={(next) => setListView(next === "list")}
                  options={[
                    { value: "diagram", label: t("agent_page.show_diagram"), icon: Workflow },
                    { value: "list", label: t("agent_page.view_as_list"), icon: List },
                  ]}
                />
              </>
            }
          />
        </RunPickerContext.Provider>
      </div>
    </div>
  );
}

/** What the tools row holds that a person presses. */
const ROW_CONTROLS = "button, a[href], input, select, [role=radio], .oaf-segmented__item";

/**
 * True while the tools row (`.oaf-ad__tools` inside `root`) cannot hold its controls: one of them reaches past
 * the row's own box (the box ends at the open panel's leading edge below 960 px). Checked again whenever the row or
 * a control changes size (the text size, the run picked, the panel made wide). `active` false: never.
 */
function usePanelCoversRow(root: { current: HTMLElement | null }, active: boolean, wide: boolean): boolean {
  const [covers, setCovers] = useState(false);
  useLayoutEffect(() => {
    const row = active ? root.current?.querySelector<HTMLElement>(".oaf-ad__tools") : null;
    if (!row || typeof ResizeObserver === "undefined") return;
    // The controls themselves, not the row's groups: a group (the picker's) shrinks to the row while its buttons spill out.
    const controls = [...row.querySelectorAll<HTMLElement>(ROW_CONTROLS)];
    const check = () => {
      const box = row.getBoundingClientRect();
      const boxes = controls.map((control) => control.getBoundingClientRect()).filter((r) => r.width > 0);
      setCovers(box.width < 1 || boxes.some((r) => r.right > box.right + 1 || r.left < box.left - 1));
    };
    // An observer reports each box once when it starts watching it: that is the first check.
    const observer = new ResizeObserver(check);
    observer.observe(row);
    for (const control of controls) observer.observe(control);
    return () => observer.disconnect();
  }, [root, active, wide]);
  return active && covers;
}
