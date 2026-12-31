// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { ChevronUp, X } from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { cn } from "../cn";
import { Button } from "./button";
import { escapeShouldClose, focusInto, useControllable } from "./layoutShared";
import "./layout.css";

export interface BottomSheetLabels {
  /** The expand button's name while it is a peek: "Open Chat". */
  expand: string;
  /** The × that folds it back to the peek: "Close panel". */
  collapse: string;
}

export interface BottomSheetProps {
  id?: string;
  /** The region's accessible name. */
  label: string;
  /** Always visible: the peek (the panel head on the agent page). Its measured height is the peek. */
  peek: ReactNode;
  /** Shown only while expanded (tabs and their content). */
  children: ReactNode;
  expanded?: boolean;
  /** Uncontrolled start; the agent page starts as the peek (false). */
  defaultExpanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  labels: BottomSheetLabels;
  /** Reports the peek's height, so the host can keep that much room at the bottom of its content. */
  onPeekHeightChange?: (px: number) => void;
  className?: string;
}

/** How far (px) a drag on the grabber must travel to raise or fold the sheet; less is a tap. */
export const GRAB_DISTANCE = 24;
const TAP_SLOP = 6;

export interface SheetBehaviour {
  /** The peek (head) and the body: the measured peek, and where focus goes on raise. */
  peekRef: RefObject<HTMLDivElement | null>;
  bodyRef: RefObject<HTMLDivElement | null>;
  /** The expand button, which takes focus when the sheet folds by its × or Esc. */
  expandRef: RefObject<HTMLButtonElement | null>;
  /** Raise or fold by a button or Esc: focus goes into the body, or to the expand button. */
  change(next: boolean): void;
  /** The grabber's pointer handlers. */
  grab: Pick<HTMLAttributes<HTMLDivElement>, "onPointerDown" | "onPointerUp" | "onPointerCancel">;
  /** Esc folds it (focus inside, no inner layer handled it, not from a text field). */
  onKeyDown(e: KeyboardEvent<HTMLElement>): void;
  /** The measured peek, for the fold (`--oaf-sheet-peek`). */
  style: CSSProperties | undefined;
}

/**
 * **What makes a sheet a sheet** (`BottomSheet`, and `RightPanel` below 600 px): its measured peek, the focus moves of
 * its buttons and Esc, and the grabber. `active` false (the right panel docked at a wider view) measures nothing and
 * moves no focus, so one element can switch between a sheet and a docked panel without being mounted again
 * (oaf-ui#151).
 */
export function useSheet({
  expanded,
  setExpanded,
  active = true,
  onPeekHeightChange,
}: {
  expanded: boolean;
  setExpanded(next: boolean): void;
  active?: boolean;
  onPeekHeightChange?: (px: number) => void;
}): SheetBehaviour {
  const [peekHeight, setPeekHeight] = useState(0);
  const peekRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const expandRef = useRef<HTMLButtonElement>(null);
  const focusAfter = useRef<"body" | "toggle" | null>(null);
  const reportHeight = useRef(onPeekHeightChange);
  useLayoutEffect(() => {
    reportHeight.current = onPeekHeightChange;
  });

  useLayoutEffect(() => {
    const el = peekRef.current;
    if (!el || !active) return;
    const measure = () => {
      const h = Math.round(el.getBoundingClientRect().height);
      if (h <= 0) return; // not laid out (hidden, or no layout engine): the CSS falls back to the header height
      setPeekHeight(h);
      reportHeight.current?.(h);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [active]);

  useEffect(() => {
    const target = focusAfter.current;
    focusAfter.current = null;
    if (target === "body" && expanded) focusInto(bodyRef.current);
    if (target === "toggle" && !expanded) expandRef.current?.focus();
  }, [expanded]);

  const change = (next: boolean) => {
    focusAfter.current = next ? "body" : "toggle";
    setExpanded(next);
  };

  // The grabber: where a drag began, and whether it moved past a tap.
  const grabbed = useRef<{ y: number; id: number } | null>(null);
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    grabbed.current = { y: e.clientY, id: e.pointerId };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const start = grabbed.current;
    grabbed.current = null;
    if (!start || start.id !== e.pointerId) return;
    const dy = e.clientY - start.y;
    // No focus move for a pointer gesture: the person is looking at the sheet, not tabbing into it. Except when it folds
    // with focus inside its body (the Chat composer, say): the body goes inert, so focus moves to the expand button
    // rather than drop to the page (review 313 P2-4).
    const fold = () => {
      if (bodyRef.current?.contains(document.activeElement)) focusAfter.current = "toggle";
      setExpanded(false);
    };
    if (Math.abs(dy) <= TAP_SLOP) {
      if (expanded) fold();
      else setExpanded(true);
    } else if (dy <= -GRAB_DISTANCE && !expanded) setExpanded(true);
    else if (dy >= GRAB_DISTANCE && expanded) fold();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (!expanded || !escapeShouldClose(e)) return;
    e.preventDefault();
    change(false);
  };

  const style = active && peekHeight > 0 ? ({ "--oaf-sheet-peek": `${peekHeight}px` } as CSSProperties) : undefined;
  return { peekRef, bodyRef, expandRef, change, grab: { onPointerDown, onPointerUp, onPointerCancel: () => (grabbed.current = null) }, onKeyDown, style };
}

/** The grabber strip on top of a sheet: a pointer shortcut only, hidden from assistive technology. */
export function SheetGrabber({ grab }: { grab: SheetBehaviour["grab"] }) {
  return (
    <div className="oaf-bsheet__grabber" aria-hidden data-testid="sheet-grabber" {...grab}>
      <span className="oaf-bsheet__grabber-bar" />
    </div>
  );
}

/** The sheet's own control beside its peek: expand (`aria-expanded`) while a peek, × while raised. */
export function SheetToggle({
  expanded,
  change,
  expandRef,
  labels,
  bodyId,
}: Pick<SheetBehaviour, "change" | "expandRef"> & { expanded: boolean; labels: BottomSheetLabels; bodyId: string }) {
  return (
    <div className="oaf-bsheet__toggle">
      {expanded ? (
        <Button variant="ghost" size="icon" aria-label={labels.collapse} aria-keyshortcuts="Escape" onClick={() => change(false)}>
          <X aria-hidden />
        </Button>
      ) : (
        <Button ref={expandRef} variant="ghost" size="icon" aria-label={labels.expand} aria-expanded={false} aria-controls={bodyId} onClick={() => change(true)}>
          <ChevronUp aria-hidden />
        </Button>
      )}
    </div>
  );
}

/**
 * The phone's (< 600 px) bottom sheet. Folded, it is a **peek**: only its head, at the bottom edge,
 * with an expand button (`aria-expanded`). Expanded, it rises to just under the Menu ribbon with its
 * content. Non-modal (the page behind stays usable). × or Esc (focus inside, no inner layer handled it,
 * not from a text field) fold it and focus the expand button; expanding moves focus into the content.
 * It rises from and falls to its peek (`duration-enter` / `duration-exit`), instantly under reduced motion.
 *
 * **A grabber on top** (HIG `sheets.md`, "Include a grabber in a resizable sheet"): drag it up to raise the
 * sheet, down to fold it, or tap it to switch. It is a pointer shortcut only (hidden from assistive technology):
 * the expand and × buttons stay the sheet's controls for the keyboard and screen readers.
 */
export function BottomSheet(props: BottomSheetProps) {
  const { label, peek, children, labels, onPeekHeightChange, className } = props;
  const autoId = useId();
  const id = props.id ?? `oaf-sheet-${autoId}`;
  const bodyId = `${id}-body`;
  const [expanded, setExpanded] = useControllable(props.expanded, props.defaultExpanded ?? false, props.onExpandedChange);
  const { peekRef, bodyRef, expandRef, change, grab, onKeyDown, style } = useSheet({ expanded, setExpanded, onPeekHeightChange });
  return (
    <section id={id} aria-label={label} className={cn("oaf-bsheet", className)} data-state={expanded ? "expanded" : "peek"} style={style} onKeyDown={onKeyDown}>
      <div ref={peekRef} className="oaf-bsheet__peek">
        <SheetGrabber grab={grab} />
        <div className="oaf-bsheet__peek-row">
          <div className="min-w-0 flex-1">{peek}</div>
          <SheetToggle expanded={expanded} change={change} expandRef={expandRef} labels={labels} bodyId={bodyId} />
        </div>
      </div>
      <div ref={bodyRef} id={bodyId} className="oaf-bsheet__body" inert={!expanded}>
        {children}
      </div>
    </section>
  );
}
