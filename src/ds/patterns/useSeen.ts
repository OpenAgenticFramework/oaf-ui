// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { useCallback, useEffect, useState } from "react";

/** The fallback for `--oaf-motion-attention-seen-after` when the token cannot be read (tests, old engines). */
export const SEEN_AFTER_MS = 4800;

/** Reads a CSS time (`4800ms`, `4.8s`) as milliseconds; `undefined` when it is not one. */
export function parseCssTime(value: string): number | undefined {
  const m = /^\s*(-?[\d.]+)\s*(ms|s)\s*$/.exec(value);
  if (!m) return undefined;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return undefined;
  return m[2] === "s" ? n * 1000 : n;
}

function seenAfterOf(el: Element): number {
  const raw = getComputedStyle(el).getPropertyValue("--oaf-motion-attention-seen-after");
  return parseCssTime(raw) ?? SEEN_AFTER_MS;
}

export interface UseSeenOptions {
  /** Watch only while true (a badge that is not asking for attention does not need it). Default true. */
  enabled?: boolean;
  /** Overrides the token, in milliseconds. */
  afterMs?: number;
}

/**
 * **Has the person seen this?** (d-outcome, "Loop and stop rule"; WCAG 2.2.2): what asks for attention
 * with a loop (Needs you's slow ring) stops once it was seen, so nothing moves for more than 5 s after
 * that.
 *
 * Seen means the pointer entered it or focus moved into it (at once), or it stayed in view with the tab
 * visible for `--oaf-motion-attention-seen-after` (4.8 s, two rings). Leaving the view or hiding the tab
 * restarts that wait. Once seen the element gets `data-seen` (which stops the `fb-ring-attention` loop in
 * CSS) and stays seen while it is mounted. Where `IntersectionObserver` is missing the element counts as
 * in view.
 *
 * Returns the ref to put on the element and whether it was seen.
 */
export function useSeen<T extends Element = HTMLElement>({ enabled = true, afterMs }: UseSeenOptions = {}): {
  ref: (el: T | null) => void;
  seen: boolean;
} {
  const [el, setEl] = useState<T | null>(null);
  const [seen, setSeen] = useState(false);
  const ref = useCallback((node: T | null) => setEl(node), []);

  useEffect(() => {
    if (!el) return;
    if (seen) {
      el.setAttribute("data-seen", "");
      return;
    }
    if (!enabled) return;
    const wait = afterMs ?? seenAfterOf(el);
    let inView = typeof IntersectionObserver === "undefined";
    let timer: ReturnType<typeof setTimeout> | undefined;

    const mark = () => {
      el.setAttribute("data-seen", "");
      setSeen(true);
    };
    const stop = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    };
    const check = () => {
      if (inView && document.visibilityState === "visible") {
        if (timer === undefined) timer = setTimeout(mark, wait);
      } else stop();
    };

    el.addEventListener("pointerenter", mark);
    el.addEventListener("focusin", mark);
    document.addEventListener("visibilitychange", check);
    const io =
      typeof IntersectionObserver === "undefined"
        ? undefined
        : new IntersectionObserver((entries) => {
            for (const entry of entries) inView = entry.isIntersecting;
            check();
          });
    io?.observe(el);
    check();

    return () => {
      stop();
      el.removeEventListener("pointerenter", mark);
      el.removeEventListener("focusin", mark);
      document.removeEventListener("visibilitychange", check);
      io?.disconnect();
    };
  }, [el, enabled, seen, afterMs]);

  return { ref, seen };
}
