// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { cn } from "../cn";

/**
 * M16: the builder's three panes (design 7.3 step 4): the conversation in the left quarter, the live
 * log in the next quarter, and what is being built in the right half. Each pane is a labelled region
 * and slides in when the view opens, one after the other; the motion is `motion-safe` only, so under
 * `prefers-reduced-motion` the panes are simply there.
 *
 * **Below 1280px the panes are tabs** (OpenAgenticFramework#654): three columns at 1024px squeezed
 * the chat, the log and the diagram until text overlapped. One pane shows at a time, chosen from a
 * tab row above them, and the third tab carries a badge while a card waits for the person, so a
 * request is not missed while they read the chat. All three stay mounted, so switching keeps each
 * pane's scroll and what was typed.
 *
 * **The conversation and the log keep their height** (OpenAgenticFramework#600): each is a panel of
 * fixed height whose content scrolls inside it (`StickyScroll`), so the page does not grow with
 * every message or step. Side by side they fill the screen below the header; as tabs, each takes
 * most of the screen below the tab row.
 *
 * The agent builder's split view (oaf-ui#20) and the workflow builder (oaf-ui#28) share it.
 */
/** A pane of fixed height: a column whose scrolling part takes what is left. */
// Side by side, the two panels stay in view while the page scrolls the (taller) right half: after an
// approval the page had scrolled down the agent, leaving the chat column a blank area (#643).
const PANEL = "flex h-[70dvh] min-h-80 flex-col overflow-hidden xl:sticky xl:top-4 xl:h-[calc(100dvh-11rem)] xl:self-start";

const PANES = ["chat", "log", "main"] as const;
type Pane = (typeof PANES)[number];

const SHOW_PANE = "oaf:show-pane";

/**
 * Brings `pane` on screen when the panes are tabs, before the caller scrolls to or focuses something
 * inside it: a hidden pane can be neither. Side by side it changes nothing anybody sees.
 */
export function showPane(pane: Pane): void {
  window.dispatchEvent(new CustomEvent<Pane>(SHOW_PANE, { detail: pane }));
}

export function SplitPanes({
  chat,
  log,
  main,
  labels,
  waiting,
}: {
  chat: ReactNode;
  log: ReactNode;
  main: ReactNode;
  /** The accessible names of the three regions, in the person's language. */
  labels: { chat: string; log: string; main: string };
  /** Cards waiting for the person in the main pane, and how to say so; the tab's badge below 1280px. */
  waiting?: { count: number; label: string };
}) {
  const [shown, setShown] = useState<Pane>("chat");
  const tabs = useRef<Record<Pane, HTMLButtonElement | null>>({ chat: null, log: null, main: null });
  const id = (name: Pane) => `split-pane-${name}`;
  useEffect(() => {
    const on = (e: Event) => {
      const pane = (e as CustomEvent<Pane>).detail;
      // Synchronously, so the caller's focus lands on a pane that is already shown.
      if (PANES.includes(pane)) flushSync(() => setShown(pane));
    };
    window.addEventListener(SHOW_PANE, on);
    return () => window.removeEventListener(SHOW_PANE, on);
  }, []);
  const onKey = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = PANES[(PANES.indexOf(shown) + step + PANES.length) % PANES.length];
    setShown(next);
    tabs.current[next]?.focus();
  };
  const pane = (name: Pane) =>
    cn(
      "grid min-w-0 content-start gap-3 rounded-lg border border-border bg-surface p-3 motion-safe:animate-in motion-safe:fade-in motion-safe:fill-mode-both",
      shown !== name && "max-xl:hidden",
    );
  const badge = waiting && waiting.count > 0 ? waiting : null;
  return (
    <div data-testid="split-panes" className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)]">
      <div role="tablist" data-testid="split-tabs" className="flex gap-1 rounded-lg border border-border bg-surface p-1 xl:hidden" onKeyDown={onKey}>
        {PANES.map((name) => (
          <button
            key={name}
            ref={(el) => {
              tabs.current[name] = el;
            }}
            type="button"
            role="tab"
            id={`${id(name)}-tab`}
            aria-selected={shown === name}
            aria-controls={id(name)}
            tabIndex={shown === name ? 0 : -1}
            onClick={() => setShown(name)}
            className={cn(
              "inline-flex min-h-target min-w-0 flex-1 items-center justify-center gap-2 rounded-md border-y-2 border-transparent px-2 py-1 text-center text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent",
              shown === name ? "bg-accent-subtle text-fg" : "text-fg-muted hover:bg-surface-muted hover:text-fg",
            )}
          >
            <span className="min-w-0">{labels[name]}</span>
            {name === "main" && badge && (
              <span data-testid="split-tab-badge" className="inline-flex min-w-5 shrink-0 items-center justify-center rounded-full border border-status-waiting_for_person bg-status-waiting_for_person-bg px-inline-xs text-xs font-semibold text-status-waiting_for_person-fg">
                <span aria-hidden>{badge.count}</span>
                <span className="sr-only">{badge.label}</span>
              </span>
            )}
          </button>
        ))}
      </div>
      <section id={id("chat")} aria-label={labels.chat} data-pane="chat" className={cn(pane("chat"), PANEL, "motion-safe:slide-in-from-left-4 motion-safe:duration-300")}>
        {chat}
      </section>
      <section id={id("log")} aria-label={labels.log} data-pane="log" className={cn(pane("log"), PANEL, "motion-safe:slide-in-from-left-4 motion-safe:delay-100 motion-safe:duration-300")}>
        {log}
      </section>
      <section id={id("main")} aria-label={labels.main} data-pane="main" className={cn(pane("main"), "motion-safe:slide-in-from-right-4 motion-safe:delay-200 motion-safe:duration-300")}>
        {main}
      </section>
    </div>
  );
}
