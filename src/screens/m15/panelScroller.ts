// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The box that scrolls what a panel's tab shows (oaf-ui#405). Usually the tab's view. At large text in a short window
 * the view is at its floor and lays out at its full height, so it does not scroll and the docked panel around it is the
 * one scroller (layout.css). Used to bring a request on screen: scrolling a box that does not scroll does nothing.
 */
export function scrollerOf(view: HTMLElement): HTMLElement {
  if (view.scrollHeight > view.clientHeight + 1) return view;
  return view.closest<HTMLElement>(".oaf-rpanel") ?? view;
}
