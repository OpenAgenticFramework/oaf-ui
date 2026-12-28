// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The run page's bottom panel** (runs step 2, ph3, as ph.html's "Timeline and logs"): a workflow run's timeline and
 * log, an agent run's events. Its tools act on the log: "Only the selected step", "Wrap" and "Download"; it folds to
 * its head.
 *
 * With two parts (Timeline and Logs) it is two tabs while the panel is narrower than 1000 px, and the two side by
 * side from there, each under its own small heading. Measured on the panel itself, so a person who widens the
 * right panel gets the tabs back.
 */
import { ChevronDown, ChevronUp, Download, WrapText } from "lucide-react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../../ds/components/button";
import { useT } from "../../i18n";
import type { DockFold } from "./RunWorkbench";

/** From this width of the panel, its parts sit side by side. */
export const DOCK_SIDE_BY_SIDE = 1000;

export interface DockPart {
  id: string;
  label: string;
  /** How many rows, said after the label ("Logs 14"). */
  count?: number;
  content: ReactNode;
}

export interface LogTools {
  /** Only the chosen step's rows: off while no step is chosen. */
  only: boolean;
  onOnly(only: boolean): void;
  canOnly: boolean;
  wrap: boolean;
  onWrap(wrap: boolean): void;
  onDownload(): void;
}

export function RunDock({ title, parts, tab, onTab, tools, fold }: { title: string; parts: DockPart[]; tab: string; onTab(id: string): void; tools: LogTools; fold: DockFold }) {
  const t = useT();
  const id = useId();
  const root = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const sideBySide = parts.length > 1 && width >= DOCK_SIDE_BY_SIDE;
  const tabs = parts.length > 1 && !sideBySide;
  const headingId = `${id}-dock`;

  const toolbar = !fold.folded && (
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t("run_page.dock.tools", { name: title })}>
      <Button variant={tools.only ? "primary" : "ghost"} size="sm" aria-pressed={tools.only} disabled={!tools.canOnly} onClick={() => tools.onOnly(!tools.only)} data-testid="dock-only">
        {t("run_page.dock.only")}
      </Button>
      <Button variant={tools.wrap ? "secondary" : "ghost"} size="sm" aria-pressed={tools.wrap} onClick={() => tools.onWrap(!tools.wrap)} data-testid="dock-wrap">
        <WrapText aria-hidden />
        {t("run_page.dock.wrap")}
      </Button>
      <Button variant="ghost" size="sm" onClick={tools.onDownload} data-testid="dock-download">
        <Download aria-hidden />
        {t("run_page.dock.download")}
      </Button>
    </div>
  );
  const foldButton = (
    <Button
      variant="ghost"
      size="icon"
      aria-expanded={!fold.folded}
      aria-controls={`${id}-body`}
      aria-label={t(fold.folded ? "run_page.dock.unfold" : "run_page.dock.fold", { name: title })}
      onClick={fold.toggle}
      data-testid="dock-fold"
    >
      {fold.folded ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
    </Button>
  );
  const label = (part: DockPart) => (
    <>
      {part.label}
      {part.count !== undefined && <span className="ms-1.5 text-caption text-fg-muted tabular-nums">{part.count}</span>}
    </>
  );

  return (
    <section ref={root} aria-labelledby={headingId} className="flex min-h-0 flex-1 flex-col" data-testid="dock">
      {tabs ? (
        <TabsPrimitive.Root value={tab} onValueChange={onTab} className="flex min-h-0 flex-1 flex-col">
          <div className="flex min-h-11 flex-none flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-inset-sm py-1">
            <h2 id={headingId} className="sr-only">
              {title}
            </h2>
            <TabsPrimitive.List aria-label={title} className="inline-flex gap-1" data-pane-stop="">
              {parts.map((part) => (
                <TabsPrimitive.Trigger
                  key={part.id}
                  value={part.id}
                  className="inline-flex h-control-sm items-center rounded-md px-3 text-sm font-medium text-fg-muted hover:bg-surface-hover hover:text-fg aria-selected:bg-selected aria-selected:text-fg"
                >
                  {label(part)}
                </TabsPrimitive.Trigger>
              ))}
            </TabsPrimitive.List>
            <span className="flex-1" />
            {toolbar}
            {foldButton}
          </div>
          {!fold.folded && (
            <div id={`${id}-body`} className="flex min-h-0 flex-1 flex-col">
              {parts.map((part) => (
                <TabsPrimitive.Content key={part.id} value={part.id} className="oaf-bench-scroll" data-testid={`dock-${part.id}`}>
                  {part.content}
                </TabsPrimitive.Content>
              ))}
            </div>
          )}
        </TabsPrimitive.Root>
      ) : (
        <>
          <div className="flex min-h-11 flex-none flex-wrap items-center gap-x-3 gap-y-1 border-b border-border py-1 ps-inset-md pe-inset-sm">
            <h2 id={headingId} tabIndex={-1} data-pane-stop="" className="text-lg font-semibold text-fg">
              {parts.length === 1 ? label({ ...parts[0], label: title }) : title}
            </h2>
            <span className="flex-1" />
            {toolbar}
            {foldButton}
          </div>
          {!fold.folded && (
            <div id={`${id}-body`} className={parts.length > 1 ? "grid min-h-0 flex-1 grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" : "flex min-h-0 flex-1 flex-col"}>
              {parts.map((part, n) => (
                <section key={part.id} aria-label={part.label} className={n > 0 ? "oaf-bench-scroll border-s border-border" : "oaf-bench-scroll"} data-testid={`dock-${part.id}`}>
                  {parts.length > 1 && <h3 className="sticky top-0 z-[1] border-b border-border bg-surface px-inset-md py-1.5 text-caption font-medium text-fg-muted">{label(part)}</h3>}
                  {part.content}
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** Saves `text` as a file the person downloads, named `name`. */
export function downloadText(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
