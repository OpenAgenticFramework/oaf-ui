// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { Maximize2, Minimize2, X, type LucideIcon } from "lucide-react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "../cn";
import { Button } from "./button";
import { escapeShouldClose, focusInto, isTypingTarget, modalIsOpen, MOBILE_QUERY, useControllable, useMediaQuery } from "./layoutShared";
import { Ribbon, type RibbonFlag } from "./ribbon";
import { SheetGrabber, SheetToggle, useSheet } from "./sheet";
import "./layout.css";

export interface PanelTab {
  value: string;
  label: string;
  icon?: LucideIcon;
  /** A letter: Alt+Shift+<letter> opens the panel on this tab (physical key, so Option+Shift on a Mac). */
  shortcut?: string;
  /** A count beside the label ("12"); say what it counts in the label or an sr-only word. */
  count?: ReactNode;
  /** Mounted all the time (each tab keeps its state); hidden while another tab is selected. */
  content: ReactNode;
}

export interface RightPanelLabels {
  /** The × and the sheet's fold button: "Close panel". */
  close: string;
  /** The width toggle (`aria-pressed`); its name never changes: "Wide panel". */
  wide: string;
  /** The tablist's name: "Agent views". */
  tabList: string;
  /** The phone sheet's expand button: "Open Chat" (usually "Open" + the selected tab). */
  expand: string;
}

export interface RightPanelRibbon {
  /** Defaults to the selected tab's label (the ribbon reopens that tab). */
  label?: string;
  /** Defaults to the selected tab's icon. */
  icon?: LucideIcon;
  /** What must stay in view while the panel is closed ("Unpublished", "Needs you", "1 problem"). */
  flags?: readonly RibbonFlag[];
}

export interface RightPanelProps {
  id?: string;
  /** The region's accessible name ("Agent panel"). */
  label: string;
  /** A `PanelHeader`: the page header (h1) on the agent page. */
  header: ReactNode;
  tabs: readonly PanelTab[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  open?: boolean;
  /** Uncontrolled start: open (decision 18). On a phone the sheet starts as its peek unless `peekOnEntry` is false. */
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  wide?: boolean;
  defaultWide?: boolean;
  onWideChange?: (wide: boolean) => void;
  labels: RightPanelLabels;
  /** The ribbon shown while it is closed (≥ 600 px). Omit to name it after the selected tab. */
  ribbon?: RightPanelRibbon;
  /** Where focus goes on close (the diagram node that opened it); the ribbon when it returns nothing. */
  returnFocus?: () => HTMLElement | null | undefined;
  /** Where focus goes on open (a node's field); the selected tab when it returns nothing. */
  initialFocus?: () => HTMLElement | null | undefined;
  /** Below 600 px, start uncontrolled as the folded peek (default true). */
  peekOnEntry?: boolean;
  onPeekHeightChange?: (px: number) => void;
  className?: string;
}

interface PanelContextValue {
  mode: "dock" | "sheet";
  open: boolean;
  wide: boolean;
  setWide(wide: boolean): void;
  close(): void;
  labels: RightPanelLabels;
}

const PanelContext = createContext<PanelContextValue | null>(null);

/**
 * The ONE right panel (agent page, builder): docked to the right edge over the host, full height,
 * non-modal, with tabs. Narrow 440 / wide 640 (toggle) / 336 between 960 and 1279 px; below 600 px it
 * becomes a bottom sheet (`BottomSheet`'s look and behaviour, through `useSheet`) whose peek is the header.
 * Closed (× or Esc), it slides out to the right and its `Ribbon` reopens it; the h1 stays in the accessibility
 * tree. Place it in a `relative` host that fills the view (the canvas page). Contract and examples: ../LAYOUT.md.
 *
 * Both presentations are one element tree: crossing 600 px switches classes and the sheet's own controls, and
 * mounts nothing again (oaf-ui#151).
 */
export function RightPanel(props: RightPanelProps) {
  const { label, header, tabs, labels, ribbon, returnFocus, initialFocus, peekOnEntry = true, onPeekHeightChange, className } = props;
  const autoId = useId();
  const id = props.id ?? `oaf-panel-${autoId}`;
  const isSheet = useMediaQuery(MOBILE_QUERY);
  const [open, setOpen] = useControllable(
    props.open,
    () => (peekOnEntry && window.matchMedia(MOBILE_QUERY).matches ? false : (props.defaultOpen ?? true)),
    props.onOpenChange,
  );
  const [wide, setWide] = useControllable(props.wide, props.defaultWide ?? false, props.onWideChange);
  const [value, setValue] = useControllable(props.value, props.defaultValue ?? tabs[0]?.value ?? "", props.onValueChange);
  const selected = tabs.some((t) => t.value === value) ? value : (tabs[0]?.value ?? "");
  const selectedTab = tabs.find((t) => t.value === selected);

  const panelRef = useRef<HTMLElement>(null);
  const ribbonRef = useRef<HTMLButtonElement>(null);
  const pendingTab = useRef<string | null>(null);
  const wasOpen = useRef(open);
  const focusHooks = useRef({ returnFocus, initialFocus, isSheet });
  useLayoutEffect(() => {
    focusHooks.current = { returnFocus, initialFocus, isSheet };
  });

  useEffect(() => {
    const before = wasOpen.current;
    wasOpen.current = open;
    const root = panelRef.current ?? document.getElementById(id);
    if (open && pendingTab.current !== null) {
      const wanted = pendingTab.current;
      pendingTab.current = null;
      const tab = Array.from(root?.querySelectorAll<HTMLElement>('[role="tab"]') ?? []).find((el) => el.dataset.value === wanted);
      tab?.focus();
      return;
    }
    // The sheet moves focus for its own buttons; the docked panel moves it on every open and close.
    if (before === open || focusHooks.current.isSheet) return;
    if (open) {
      const target = focusHooks.current.initialFocus?.();
      if (target) target.focus();
      else focusInto(root);
      return;
    }
    const active = document.activeElement;
    if (active && active !== document.body && !root?.contains(active)) return; // focus already moved elsewhere: leave it
    (focusHooks.current.returnFocus?.() ?? ribbonRef.current)?.focus();
  }, [open, selected, id]);

  useEffect(() => {
    const shortcuts = tabs.filter((t) => t.shortcut);
    if (shortcuts.length === 0) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
      const tab = shortcuts.find((t) => e.code === `Key${t.shortcut!.toUpperCase()}`);
      if (!tab || isTypingTarget(e.target) || modalIsOpen()) return;
      e.preventDefault();
      pendingTab.current = tab.value;
      setValue(tab.value);
      setOpen(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [tabs, setValue, setOpen]);

  const bodyId = `${id}-body`;
  const { peekRef, bodyRef, expandRef, change, grab, onKeyDown: sheetKeyDown, style: sheetStyle } = useSheet({ expanded: open, setExpanded: setOpen, active: isSheet, onPeekHeightChange });

  const ctx: PanelContextValue = { mode: isSheet ? "sheet" : "dock", open, wide, setWide, close: () => setOpen(false), labels };

  const tabList = (
    <TabsPrimitive.List aria-label={labels.tabList} className="oaf-panel-tabs" inert={!open}>
      {tabs.map((t) => (
        // eslint-disable-next-line oaf/control-target -- drawn in layout.css (.oaf-panel-tab): the header's 56 px tall, at least the 44 px target wide
        <TabsPrimitive.Trigger
          key={t.value}
          value={t.value}
          data-value={t.value}
          className="oaf-panel-tab"
          aria-keyshortcuts={t.shortcut ? `Alt+Shift+${t.shortcut.toUpperCase()}` : undefined}
        >
          {t.icon && <t.icon aria-hidden className="oaf-panel-tab__icon" />}
          <span className="oaf-panel-tab__label">{t.label}</span>
          {t.count !== undefined && <span className="oaf-panel-tab__count">{t.count}</span>}
        </TabsPrimitive.Trigger>
      ))}
    </TabsPrimitive.List>
  );
  const content = (
    <div className="oaf-panel-content" inert={!open}>
      {tabs.map((t) => (
        <TabsPrimitive.Content key={t.value} value={t.value} forceMount hidden={t.value !== selected} className="oaf-panel-view">
          {t.content}
        </TabsPrimitive.Content>
      ))}
    </div>
  );

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (isSheet) return sheetKeyDown(e);
    if (!open || !escapeShouldClose(e)) return;
    e.preventDefault();
    setOpen(false);
  };

  // One tree for both presentations (oaf-ui#151): a view that crosses 600 px (a phone turned) only changes classes,
  // so nothing inside is mounted again (the Chat being written, an open dialog). Docked, the sheet's wrappers take
  // no box (`contents`) and its grabber and toggle are left out in their places.
  return (
    <PanelContext.Provider value={ctx}>
      <TabsPrimitive.Root value={selected} onValueChange={setValue} asChild>
        <section
          ref={panelRef}
          id={id}
          aria-label={label}
          className={cn(isSheet ? "oaf-bsheet" : "oaf-rpanel", className)}
          data-state={isSheet ? (open ? "expanded" : "peek") : open ? "open" : "closed"}
          data-wide={(!isSheet && wide) || undefined}
          style={isSheet ? sheetStyle : undefined}
          onKeyDown={onKeyDown}
        >
          <div ref={peekRef} className={isSheet ? "oaf-bsheet__peek" : "contents"}>
            {isSheet && <SheetGrabber grab={grab} />}
            <div className={isSheet ? "oaf-bsheet__peek-row" : "contents"}>
              <div className={isSheet ? "min-w-0 flex-1" : "contents"}>{header}</div>
              {isSheet && (
                <SheetToggle expanded={open} change={change} expandRef={expandRef} labels={{ expand: labels.expand, collapse: labels.close }} bodyId={bodyId} />
              )}
            </div>
          </div>
          <div ref={bodyRef} id={bodyId} className={isSheet ? "oaf-bsheet__body" : "contents"} inert={isSheet && !open}>
            {tabList}
            {content}
          </div>
        </section>
      </TabsPrimitive.Root>
      {!isSheet && (
        <Ribbon
          ref={ribbonRef}
          side="right"
          label={ribbon?.label ?? selectedTab?.label ?? label}
          icon={ribbon?.icon ?? selectedTab?.icon}
          flags={ribbon?.flags}
          expanded={open}
          controls={id}
          keyshortcuts={selectedTab?.shortcut ? `Alt+Shift+${selectedTab.shortcut.toUpperCase()}` : undefined}
          onClick={() => setOpen(true)}
        />
      )}
    </PanelContext.Provider>
  );
}

export interface PanelHeaderProps {
  /** The full name: the h1's text (its accessible name) and its `title`; shown on at most two lines. */
  title: string;
  titleId?: string;
  /**
   * The title's heading level: 1 where the panel's head is the page header (the agent page, the builder);
   * 2 for a panel beside an ordinary page that has its own h1 (the run page's Explain).
   */
  level?: 1 | 2;
  /** Before the heading, on the first row: the agent's avatar (decorative, `aria-hidden`). */
  leading?: ReactNode;
  /** Status and version badges, beside the actions on the first row (stacked when narrow, in a row when wide). */
  badges?: ReactNode;
  /** The overflow menu (⋯) and any other own action on the first row; the panel adds wide and × after them. */
  actions?: ReactNode;
  /** The second row, only when there is something for it: the save state at the start, the one primary at the end. */
  below?: ReactNode;
  className?: string;
}

/**
 * The panel's head, which is the page header: h1 (≤ 2 lines, full name in `title`) · badges · actions ·
 * the panel's own wide toggle and × (level with the ribbon), then an optional second row. Inside a
 * `RightPanel` it reads the panel's state; elsewhere it is a plain header.
 */
export function PanelHeader({ title, titleId, level = 1, leading, badges, actions, below, className }: PanelHeaderProps) {
  const panel = useContext(PanelContext);
  const Heading = level === 2 ? "h2" : "h1";
  const closedDock = panel?.mode === "dock" && !panel.open;
  return (
    <header className={cn("oaf-panel-head", className)}>
      <div className="oaf-panel-head__row">
        <div className="oaf-panel-head__heading">
          {/* Inside the heading's box, so its floor (--oaf-canvas-name-min) still holds: the actions never move. */}
          {leading && <div className="oaf-panel-head__leading">{leading}</div>}
          {/* tabIndex -1: a page can put focus on its heading when the control that had it goes away. */}
          <Heading id={titleId} className="oaf-panel-head__title" title={title} tabIndex={-1}>
            {title}
          </Heading>
        </div>
        <div className="contents" inert={closedDock}>
          {badges && <div className="oaf-panel-head__badges">{badges}</div>}
          {(actions || panel?.mode === "dock") && (
            <div className="oaf-panel-head__actions">
              {actions}
              {panel?.mode === "dock" && (
                <>
                  <Button variant="ghost" size="icon" className="oaf-panel-head__wide" aria-label={panel.labels.wide} aria-pressed={panel.wide} onClick={() => panel.setWide(!panel.wide)}>
                    {panel.wide ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={panel.labels.close} aria-keyshortcuts="Escape" onClick={panel.close}>
                    <X aria-hidden />
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
      {below && (
        <div className="oaf-panel-head__below" inert={closedDock}>
          {below}
        </div>
      )}
    </header>
  );
}
