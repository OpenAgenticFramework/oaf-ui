// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **SectionLinks** (mockup route tabs, `nav.oaf-tabs > a.oaf-tab`, COMPONENTS.md "Tabs"): the sections of one
 * page, each at its own address (Settings, Connections, Server). Links, not tab buttons: the browser's
 * history, a new tab, a bookmark and a reload all land on the same section, and `aria-current="page"`
 * says which one is open.
 *
 * - A `nav` named by `label`, then a list of links; the open one has `fg` text and a 2 px bar in the ink on
 *   the rule, the rest are muted (never colour alone: the bar, and in the side list the semibold label; never
 *   a coloured bar, TOKENS.md "No coloured borders").
 * - **They wrap by default** (`overflow="wrap"`): at 390 px none is cut off or hidden off screen, whatever
 *   the language. Every row has its own rule: each item draws the rule under itself (its gap included)
 *   and the last one stretches to the end of its row, so a wrapped first row's bar sits on a line.
 * - **`overflow="scroll"` keeps them on one row that scrolls sideways** (oaf-ui#135, Settings below 960 px; Connections on a phone, oaf-ui#165):
 *   the row is one rule long, the open link is scrolled into view when the section opens, and a link
 *   reached with Tab scrolls itself into view, so none is out of reach.
 * - **`layout="side"` is a list of sections beside the page from 960 px** (`desktop`, oaf-ui#135): one link
 *   per line on a rule at the start edge, the open one semibold in `fg` on the selected tint (no bar at its
 *   start edge: the weight, not the tint, is what tells it from a hovered link); it stays in view
 *   while the section scrolls. Below 960 px it is the row, as `overflow` says. The caller puts the list
 *   and the section side by side (`SECTION_LINKS_SIDE_FRAME`).
 * - A section a person may not use is left out by the caller, never shown disabled.
 * - Each link is drawn 44 px tall and at least 44 wide at every pointer (`min-h-target min-w-target`): in the
 *   side list they stack, so the region is the row itself.
 *
 * No text inside: `label` and every link's `label` come translated from the caller.
 */
import { useLayoutEffect, useRef, type ComponentProps } from "react";
import { Link } from "../../shell/router";
import { cn } from "../cn";

export interface SectionLink<Id extends string = string> {
  id: Id;
  href: string;
  label: string;
}

/**
 * The frame for `layout="side"`: one column below 960 px (the row above the section), and from 960 px
 * the list in a 12rem column beside the section. Put the `SectionLinks` and the section in it.
 */
export const SECTION_LINKS_SIDE_FRAME = "grid grid-cols-1 gap-6 desktop:grid-cols-[12rem_minmax(0,1fr)] desktop:gap-8";

export function SectionLinks<Id extends string>({
  label,
  links,
  current,
  overflow = "wrap",
  layout = "row",
  className,
  ...props
}: {
  label: string;
  links: readonly SectionLink<Id>[];
  current: Id;
  /** Below 960 px with `layout="side"`, always otherwise: `wrap` (the default) or one row that scrolls sideways. */
  overflow?: "wrap" | "scroll";
  /** `side`: a list of sections beside the page from 960 px, the row below that. */
  layout?: "row" | "side";
} & Omit<ComponentProps<"nav">, "aria-label" | "children">) {
  const list = useRef<HTMLUListElement>(null);
  const scroll = overflow === "scroll";
  const side = layout === "side";

  // A scrolling row opens with the open section in view: on a phone the last ones start off screen.
  useLayoutEffect(() => {
    const row = list.current;
    const open = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!scroll || !row || !open || row.scrollWidth <= row.clientWidth) return;
    const start = open.offsetLeft - row.offsetLeft;
    const end = start + open.offsetWidth;
    if (start < row.scrollLeft || end > row.scrollLeft + row.clientWidth) row.scrollLeft = Math.max(0, start - row.clientWidth / 2 + open.offsetWidth / 2);
  }, [scroll, current]);

  return (
    <nav aria-label={label} className={cn(side && "desktop:sticky desktop:top-stack-lg desktop:self-start", className)} {...props}>
      <ul
        ref={list}
        data-overflow={overflow}
        data-layout={layout}
        className={cn(
          // On a plate (TOKENS.md "Page ground"): section links sit on the page, never over a dot of its grid.
          "oaf-plate flex",
          scroll ? "overflow-x-auto overscroll-x-contain [scrollbar-width:thin]" : "flex-wrap",
          side && "desktop:flex-col desktop:flex-nowrap desktop:overflow-visible desktop:border-s desktop:border-border",
        )}
      >
        {links.map((link) => {
          const open = link.id === current;
          return (
            <li
              key={link.id}
              className={cn(
                "border-b border-border pe-inline-lg last:flex-1 last:pe-0",
                scroll && "shrink-0",
                side && "desktop:border-b-0 desktop:pe-0 desktop:last:flex-none",
              )}
            >
              <Link
                href={link.href}
                aria-current={open ? "page" : undefined}
                className={cn(
                  "relative inline-flex min-h-target min-w-target items-center justify-center rounded-t-sm px-inline-xs text-sm font-medium text-fg-muted hover:text-fg focus-visible:-outline-offset-2",
                  scroll && "whitespace-nowrap",
                  "after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-transparent after:transition-colors after:duration-normal",
                  // The side list: a whole-width line per link, the bar on the start rule.
                  side &&
                    "desktop:flex desktop:w-full desktop:justify-start desktop:rounded-none desktop:rounded-e-sm desktop:px-inline-md desktop:whitespace-normal desktop:after:inset-x-auto desktop:after:inset-y-1 desktop:after:-start-px desktop:after:h-auto desktop:after:w-0.5 desktop:hover:bg-surface-muted",
                  open && "text-fg after:bg-fg",
                  open && side && "desktop:bg-selected desktop:font-semibold desktop:after:bg-transparent",
                )}
              >
                {link.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
