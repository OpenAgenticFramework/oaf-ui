// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The conversation follows its latest answer** (oaf-ui#145, N4): in the panel's scrolling view (the
 * right panel, or the phone's sheet: `.oaf-panel-view`), a conversation that grows (a new message, the
 * run's steps, the answer) keeps its end in view above the composer's dock, **while the person was at
 * the end**. Someone who scrolled up to read an earlier answer stays where they are.
 *
 * - "At the end" is read on each scroll of the view, before it grows, within `SLACK` px (a fraction of a
 *   line, so a rounded `scrollTop` still counts). A view with nothing to scroll is at its end.
 * - Sending is a choice to see the reply: `follow()` scrolls to the end and keeps following from there.
 * - Growth is seen by a `ResizeObserver` on the conversation; without one (old browsers, jsdom) the
 *   history keeps its place, as before.
 */
import { useEffect, useRef, type RefObject } from "react";

export const SLACK = 24;

/** The panel's scrolling view the element sits in, if any. */
function viewOf(el: Element | null): HTMLElement | null {
  return el?.closest<HTMLElement>(".oaf-panel-view") ?? null;
}

function atEnd(view: HTMLElement): boolean {
  return view.scrollHeight - view.clientHeight - view.scrollTop <= SLACK;
}

function toEnd(view: HTMLElement) {
  view.scrollTop = view.scrollHeight;
}

/** Keeps the view at the conversation's end while the person was there; `follow()` sends them there. */
export function useFollowLatest(conversation: RefObject<HTMLElement | null>): { follow(): void } {
  const following = useRef(true);

  useEffect(() => {
    const el = conversation.current;
    const view = viewOf(el);
    if (!el || !view) return;
    following.current = atEnd(view);
    const onScroll = () => {
      following.current = atEnd(view);
    };
    view.addEventListener("scroll", onScroll, { passive: true });
    if (typeof ResizeObserver === "undefined") return () => view.removeEventListener("scroll", onScroll);
    const grew = new ResizeObserver(() => {
      if (following.current) toEnd(view);
    });
    grew.observe(el);
    return () => {
      view.removeEventListener("scroll", onScroll);
      grew.disconnect();
    };
  }, [conversation]);

  // Called from an event handler (the send), never during render.
  const follow = () => {
    following.current = true;
    const view = viewOf(conversation.current);
    if (view) toEnd(view);
  };

  return { follow };
}
