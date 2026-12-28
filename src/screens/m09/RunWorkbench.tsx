// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The run page's workbench** (runs step 2, mockup ph3, LAYOUT.md "The run page's workbench"): three panes under
 * the run's header, each component of the run in one of them only.
 *
 * - **Main pane**: the diagram of a workflow run, or the answer and the trace of an agent run.
 * - **Right panel**: the run summary while nothing is chosen, or the chosen step.
 * - **Bottom panel**: "Timeline and logs" for a workflow run, "Events" for an agent run; it folds to its head.
 *
 * The right panel's width (336 to 640 px) and the bottom panel's height are the person's: dragged or moved with the
 * arrow keys, Home and End on their handles (`role="separator"`), kept in `localStorage` (`oaf.runs.workbench`), and
 * reset by a double click. Escape anywhere on the workbench (but on a handle) goes back to the run summary. F6 and
 * Shift+F6 move between the run's header and the three panes.
 *
 * Under 960 px the panes stack inside the page and a chosen step is a view pushed in place of the main pane, never
 * a modal (decision 20).
 */
import { RunAnnouncer } from "./runAnnounce";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import { useT } from "../../i18n";
import "./runWorkbench.css";

/** Where the sizes are kept, per person (per browser), like the shell's `oaf.shell`. */
export const WORKBENCH_KEY = "oaf.runs.workbench";

export const SIDE_MIN = 336;
export const SIDE_MAX = 640;
const SIDE_DEFAULT = 440;
/** Under this width of the workbench the right panel starts at its tight width. */
const SIDE_TIGHT_UNDER = 1100;
/** What the main pane keeps beside the right panel at least. */
const MAIN_MIN = 420;
export const DOCK_MIN = 120;
/** What the main pane keeps above the bottom panel at least. */
const MAIN_MIN_HEIGHT = 220;
export const SIDE_STEP = 16;
export const DOCK_STEP = 24;

interface Sizes {
  side?: number;
  dock?: number;
  folded?: boolean;
}

function readSizes(): Sizes {
  try {
    const value = JSON.parse(window.localStorage.getItem(WORKBENCH_KEY) ?? "{}") as unknown;
    if (!value || typeof value !== "object") return {};
    const v = value as Record<string, unknown>;
    return {
      side: typeof v.side === "number" && Number.isFinite(v.side) ? v.side : undefined,
      dock: typeof v.dock === "number" && Number.isFinite(v.dock) ? v.dock : undefined,
      folded: v.folded === true ? true : undefined,
    };
  } catch {
    return {};
  }
}

function writeSizes(sizes: Sizes): void {
  try {
    window.localStorage.setItem(WORKBENCH_KEY, JSON.stringify(sizes));
  } catch {
    // Storage off: the sizes hold for this page only.
  }
}

const clamp = (value: number, min: number, max: number) => Math.round(Math.max(min, Math.min(max, value)));

/** The bottom panel's head: what it needs to fold and to say it folded. */
export interface DockFold {
  folded: boolean;
  toggle(): void;
}

export function RunWorkbench({
  main,
  side,
  dock,
  pushed,
  onEscape,
  dockLabel,
}: {
  main: ReactNode;
  side: ReactNode;
  dock: (fold: DockFold) => ReactNode;
  /** A step is chosen: on a narrow screen it is the view pushed in place of the main pane. */
  pushed: boolean;
  /** Escape on the workbench: back to the run summary. */
  onEscape(): void;
  /** The bottom panel's name, for its handle ("Timeline and logs", "Events"). */
  dockLabel: string;
}) {
  const t = useT();
  const bench = useRef<HTMLDivElement>(null);
  const [sizes, setSizes] = useState<Sizes>(readSizes);
  const [box, setBox] = useState({ width: 0, height: 0, top: 0 });

  // The workbench's own size, and where it starts on the page: it takes what the viewport leaves under the header.
  useLayoutEffect(() => {
    const el = bench.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const top = Math.round(rect.top + window.scrollY);
      setBox((b) => (b.width === Math.round(rect.width) && b.height === Math.round(rect.height) && b.top === top ? b : { width: Math.round(rect.width), height: Math.round(rect.height), top }));
    };
    measure();
    window.addEventListener("resize", measure);
    if (typeof ResizeObserver === "undefined") return () => window.removeEventListener("resize", measure);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    // Something above it (a banner, the header's wrap) moves it down: the page's own size changes then.
    if (el.parentElement) observer.observe(el.parentElement);
    return () => {
      window.removeEventListener("resize", measure);
      observer.disconnect();
    };
  }, []);

  const sideMax = box.width > 0 ? Math.max(SIDE_MIN, Math.min(SIDE_MAX, box.width - MAIN_MIN)) : SIDE_MAX;
  const sideDefault = box.width > 0 && box.width < SIDE_TIGHT_UNDER ? SIDE_MIN : SIDE_DEFAULT;
  const side_ = sizes.side !== undefined ? clamp(sizes.side, SIDE_MIN, sideMax) : sideDefault;
  const dockMax = box.height > 0 ? Math.max(DOCK_MIN, box.height - MAIN_MIN_HEIGHT) : 640;
  const dockDefault = box.height > 0 ? clamp(Math.min(320, Math.max(176, window.innerHeight * 0.28)), DOCK_MIN, dockMax) : 240;
  const dock_ = sizes.dock !== undefined ? clamp(sizes.dock, DOCK_MIN, dockMax) : dockDefault;

  const keep = useCallback((next: Sizes) => {
    setSizes(next);
    writeSizes(next);
  }, []);
  const setSide = (value: number) => keep({ ...sizes, side: clamp(value, SIDE_MIN, sideMax) });
  const setDock = (value: number) => keep({ ...sizes, dock: clamp(value, DOCK_MIN, dockMax), folded: undefined });
  const fold: DockFold = { folded: sizes.folded === true, toggle: () => keep({ ...sizes, folded: sizes.folded ? undefined : true }) };

  // A drag: the pointer is held by the handle until it is let go.
  const drag = (axis: "x" | "y") => (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture?.(e.pointerId);
    const startX = e.clientX;
    const startY = e.clientY;
    const from = axis === "x" ? side_ : dock_;
    const move = (ev: globalThis.PointerEvent) => {
      if (axis === "x") setSide(from + (startX - ev.clientX));
      else setDock(from + (startY - ev.clientY));
    };
    const stop = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", stop);
      handle.removeEventListener("pointercancel", stop);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", stop);
    handle.addEventListener("pointercancel", stop);
  };
  const sideKeys = (e: KeyboardEvent<HTMLButtonElement>) => {
    const by = ({ ArrowLeft: SIDE_STEP, ArrowRight: -SIDE_STEP, ArrowUp: SIDE_STEP, ArrowDown: -SIDE_STEP } as Record<string, number>)[e.key];
    if (by !== undefined) setSide(side_ + by);
    else if (e.key === "Home") setSide(SIDE_MIN);
    else if (e.key === "End") setSide(sideMax);
    else return;
    e.preventDefault();
  };
  const dockKeys = (e: KeyboardEvent<HTMLButtonElement>) => {
    const by = ({ ArrowUp: DOCK_STEP, ArrowDown: -DOCK_STEP } as Record<string, number>)[e.key];
    if (by !== undefined) setDock(dock_ + by);
    else if (e.key === "Home") setDock(DOCK_MIN);
    else if (e.key === "End") setDock(dockMax);
    else return;
    e.preventDefault();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    const target = e.target as HTMLElement;
    if (target.closest('[role="separator"], input, textarea, select, [role="dialog"], [role="menu"]')) return;
    onEscape();
  };

  const style = {
    "--oaf-bench-side": `${side_}px`,
    "--oaf-bench-dock": `${dock_}px`,
    // What the viewport leaves under the header, and a gutter under the workbench.
    "--oaf-bench-h": box.top > 0 ? `max(560px, calc(100dvh - ${box.top}px - var(--oaf-space-stack-lg)))` : undefined,
  } as CSSProperties;

  return (
    <div
      ref={bench}
      className="oaf-bench"
      style={style}
      data-testid="run-workbench"
      data-pushed={pushed || undefined}
      data-folded={fold.folded || undefined}
      onKeyDown={onKeyDown}
    >
      <RunAnnouncer />
      <div className="oaf-bench-pane" data-pane="main">
        <div className="oaf-bench-clip">{main}</div>
      </div>
      <div className="oaf-bench-pane" data-pane="side" data-testid="run-side">
        {/* eslint-disable-next-line oaf/control-target -- a separator: a 24 px hit band in the 16 px gap between panes (runWorkbench.css), also moved by its keys */}
        <button
          type="button"
          role="separator"
          aria-orientation="vertical"
          aria-label={t("run_page.bench.resize_side")}
          aria-valuemin={SIDE_MIN}
          aria-valuemax={sideMax}
          aria-valuenow={side_}
          aria-valuetext={t(sizes.side !== undefined ? "run_page.bench.size_kept" : "run_page.bench.size_default", { size: side_ })}
          title={t("run_page.bench.resize_hint")}
          className="oaf-bench-handle"
          data-testid="run-side-handle"
          onPointerDown={drag("x")}
          onKeyDown={sideKeys}
          onDoubleClick={() => keep({ ...sizes, side: undefined })}
        />
        <div className="oaf-bench-clip">{side}</div>
      </div>
      <div className="oaf-bench-pane" data-pane="dock" data-testid="run-dock">
        {!fold.folded && (
          // eslint-disable-next-line oaf/control-target -- a separator: a 24 px hit band in the 16 px gap between panes (runWorkbench.css), also moved by its keys
          <button
            type="button"
            role="separator"
            aria-orientation="horizontal"
            aria-label={t("run_page.bench.resize_dock", { name: dockLabel })}
            aria-valuemin={DOCK_MIN}
            aria-valuemax={dockMax}
            aria-valuenow={dock_}
            aria-valuetext={t(sizes.dock !== undefined ? "run_page.bench.size_kept" : "run_page.bench.size_default", { size: dock_ })}
            title={t("run_page.bench.resize_hint")}
            className="oaf-bench-handle"
            data-testid="run-dock-handle"
            onPointerDown={drag("y")}
            onKeyDown={dockKeys}
            onDoubleClick={() => keep({ ...sizes, dock: undefined })}
          />
        )}
        <div className="oaf-bench-clip">{dock(fold)}</div>
      </div>
    </div>
  );
}

/**
 * F6 and Shift+F6 move between the page's panes (ph3 section 5): the run's header, the main pane, the right panel and
 * the bottom panel, each by its first heading or tab. Mounted once by the run page.
 */
export function usePaneKeys(root: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "F6") return;
      const el = root.current?.closest<HTMLElement>("[data-page]") ?? root.current;
      if (!el) return;
      // The stops on screen: a pane hidden on a phone (the diagram under a chosen step) is skipped.
      const stops = [...el.querySelectorAll<HTMLElement>("[data-pane-stop]")].filter((s) => s.getClientRects().length > 0);
      if (stops.length === 0) return;
      e.preventDefault();
      const active = document.activeElement;
      const at = stops.findIndex((s) => (s.closest("[data-pane]") ?? s.closest("header") ?? s).contains(active));
      const next = stops[(at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length];
      if (!next.hasAttribute("tabindex") && !next.matches("button, a, [role=tab]")) next.setAttribute("tabindex", "-1");
      next.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [root]);
}
