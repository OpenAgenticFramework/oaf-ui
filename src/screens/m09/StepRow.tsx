// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **One row of a run's timeline** (both timelines draw it): the step it belongs to can be shown from a
 * failure's "Show in timeline" link (`stepReveal.ts`). Every row of that step is marked (`data-step`, a
 * tinted row with a rule on its start edge, so the mark is not colour alone); the row the request points
 * at is the current one (`aria-current`, once, not on every row of the step), opens the Details and
 * timeline around it, scrolls into view and takes focus (with the design system's focus ring), and
 * stays in view for a moment while the page above it finishes loading (`keepInView`). Under
 * prefers-reduced-motion the scroll does not animate.
 */
import { useEffect, useRef, type ReactNode } from "react";
import type { RunEvent } from "../../api/runs";
import { cn } from "../../ds/cn";
import { stepOf, type StepReveal } from "./stepReveal";

/** Opens every folded `<details>` the element is inside, so it can be scrolled to. */
function openAround(el: HTMLElement): void {
  for (let d = el.parentElement?.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true;
}

/** How long the row is kept in view while the page around it settles. */
export const SETTLE_MS = 2000;

/** How far (px) a scroll may take the row from the middle of the screen before it counts as the person's. */
const DRIFT_PX = 4;

/**
 * Keeps the row in view while the page above it loads (a canvas, a list): when something around it changes
 * size and the row has left the screen, scrolls to it again. Stops at the first sign the person is moving
 * the page themselves, or after `SETTLE_MS`. The signs: a wheel, a touch, a key, a pointer press, or a
 * scroll that takes the row away from the middle of the screen (dragging the scrollbar sends no pointer
 * event to the page; the page's own scrolls only bring the row nearer). Returns what undoes it.
 */
export function keepInView(el: HTMLElement): () => void {
  if (typeof ResizeObserver === "undefined") return () => undefined;
  const offCentre = () => {
    const { top, bottom } = el.getBoundingClientRect();
    return Math.abs((top + bottom) / 2 - window.innerHeight / 2);
  };
  let nearest = offCentre();
  const observer = new ResizeObserver(() => {
    const { top, bottom } = el.getBoundingClientRect();
    if (bottom < 0 || top > window.innerHeight) el.scrollIntoView({ block: "center", behavior: "auto" });
    nearest = offCentre();
  });
  for (let node: HTMLElement | null = el.parentElement; node; node = node.parentElement) observer.observe(node);
  const moves = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
  const scrolled = () => {
    const now = offCentre();
    if (now > nearest + DRIFT_PX) stop();
    else nearest = Math.min(nearest, now);
  };
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
    for (const type of moves) window.removeEventListener(type, stop);
    window.removeEventListener("scroll", scrolled);
  };
  const timer = setTimeout(stop, SETTLE_MS);
  for (const type of moves) window.addEventListener(type, stop, { passive: true });
  window.addEventListener("scroll", scrolled, { passive: true });
  return stop;
}

export function StepRow({ event, reveal, target, children }: { event: Pick<RunEvent, "payload">; reveal?: StepReveal | null; /** This is the row the request points at. */ target: boolean; children: ReactNode }) {
  const ref = useRef<HTMLLIElement>(null);
  // The request last gone to: when the effect runs again for the same request (StrictMode, or a boundary above
  // that shows the row again), it must not scroll again; it only keeps the row in view.
  const done = useRef(0);
  const step = stepOf(event);
  const marked = reveal != null && step !== null && step === reveal.step;
  const scroll = marked && target ? (reveal?.n ?? 0) : 0;
  useEffect(() => {
    const el = ref.current;
    if (scroll === 0 || !el) return;
    if (done.current !== scroll) {
      done.current = scroll;
      openAround(el);
      el.scrollIntoView({ block: "center", behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      el.focus({ preventScroll: true });
    }
    return keepInView(el);
  }, [scroll]);
  return (
    <li
      ref={ref}
      tabIndex={marked && target ? -1 : undefined}
      data-step={step ?? undefined}
      data-highlighted={marked ? "" : undefined}
      aria-current={marked && target ? "true" : undefined}
      className={cn(
        "flex flex-wrap items-baseline gap-x-3 gap-y-stack-xs border-b border-border pb-2 wrap-anywhere last:border-0 last:pb-0",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        marked && "border-s-2 border-s-accent bg-accent-subtle ps-2",
      )}
    >
      {children}
    </li>
  );
}
