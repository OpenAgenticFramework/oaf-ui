// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Helpers shared by the layout primitives (RightPanel, Ribbon, NavDrawer, Sheet): breakpoints, a
 * controlled-or-uncontrolled state hook and the "is this key press for a text field" test. See LAYOUT.md.
 */
import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

/** The redesign's breakpoints (TOKENS.md "Sizes and widths"); media queries cannot read CSS variables. */
export const MOBILE_QUERY = "(max-width: 599px)";
/** Where a canvas page's right panel lies over the stage instead of beside it (below 960 px, LAYOUT.md "RightPanel"). */
export const OVERLAY_PANEL_QUERY = "(max-width: 959px)";
/** Where the shell docks the nav drawer (an immersive view never docks it). */
export const DOCK_QUERY = "(min-width: 1024px)";

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", cb);
      return () => mql.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/**
 * A value that the parent may own (`value` given) or leave to the component (`defaultValue`). The
 * setter always reports through `onChange`, and only stores the value when uncontrolled.
 */
export function useControllable<T>(value: T | undefined, defaultValue: T | (() => T), onChange?: (next: T) => void): [T, (next: T) => void] {
  const [inner, setInner] = useState<T>(defaultValue);
  const controlled = value !== undefined;
  const current = controlled ? value : inner;
  const latest = useRef({ controlled, onChange });
  useLayoutEffect(() => {
    latest.current = { controlled, onChange };
  });
  const set = useCallback((next: T) => {
    if (!latest.current.controlled) setInner(next);
    latest.current.onChange?.(next);
  }, []);
  return [current, set];
}

/** True when the key press belongs to something that types: an input, a textarea, a select or an editable region. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag !== "INPUT") return false;
  const type = (target as HTMLInputElement).type;
  return !["button", "checkbox", "radio", "range", "reset", "submit", "color", "file", "image"].includes(type);
}

/**
 * Whether Esc pressed on `event.target` should close a layout container. Not when an inner layer (a menu,
 * a select, a popover) already handled it (Radix marks that with `preventDefault`), and not from a text
 * field unless the field opts in with `data-esc-closes` (the field a diagram node opened).
 */
export function escapeShouldClose(event: { key: string; defaultPrevented: boolean; target: EventTarget | null }): boolean {
  if (event.key !== "Escape" || event.defaultPrevented) return false;
  if (isTypingTarget(event.target)) return event.target instanceof HTMLElement && event.target.closest("[data-esc-closes]") !== null;
  return true;
}

/** Whether a modal layer (a dialog, the overlay nav drawer) is open: global shortcuts stand aside then. */
export function modalIsOpen(): boolean {
  return document.querySelector('[aria-modal="true"], [role="dialog"][data-state="open"], [role="alertdialog"]') !== null;
}

/** The selected tab inside `root`, else its first focusable element, else `root` itself. */
export function focusInto(root: HTMLElement | null): void {
  if (!root) return;
  const target =
    root.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ??
    root.querySelector<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])') ??
    root;
  target.focus();
}
