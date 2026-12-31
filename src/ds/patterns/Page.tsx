// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { useEffect, type ReactNode } from "react";
import { useT } from "../../i18n";
import { cn } from "../cn";
import "./page.css";

/**
 * M16: the frame every signed-in page sits in, so nothing on a page can push the layout wider than
 * the screen and every page sits in the middle of the work area (the space right of the drawer).
 *
 * **Pick a width, never write one** (decision 25, CONTRIBUTING-SCREENS §1, `src/ds/LAYOUT.md`). The
 * column is centred in the work area (`page.css`); its cap follows what the page is:
 *
 * - `form` (640): a one-screen form or step flow (account, a policy, sign-up, a new thing).
 * - `content` (760): reading and detail pages, the conversation, settings sections that are forms.
 * - `list` (1040, 1280 from 1920 px): a collection page whose table or list is the main component
 *   (connections, people): it grows on a wide screen and keeps a reading cap.
 * - `wide` (the work area, up to 2240): the runs pages, the list and every run (agent, assistant and
 *   workflow, loading included) and the pending requests, so going from a row to its run never moves the
 *   column's edges; only a very wide screen reaches the cap, and the column is centred there.
 * - `grid`: no cap, the whole work area, for a collection page drawn as a `CardGrid` (agents,
 *   workflows): its columns grow with the screen, so a wide screen shows more cards, not empty space.
 * - `full`: the whole work area, for a page whose main component is a diagram (the builders' split
 *   views), like the canvas pages.
 *
 * Canvas pages (the agent and workflow pages) do not use `Page`: they are full bleed.
 *
 * **One column that is allowed to be narrower than its content.** A grid's implicit column grows to
 * the widest thing in it; a run id in a heading is one unbreakable word wider than a phone, and it
 * made the whole page scroll sideways. `grid-cols-1` is `minmax(0, 1fr)`, so the column is the
 * page's width and long words wrap inside it instead.
 *
 * **One rhythm between a page's sections** (the mockups' `.oaf-page`): `stack-xl` (32), `stack-lg` (24) on a
 * phone. A page never writes its own gap. What reads as one section is one child: the head (back link, title,
 * meta line), section links with their section, and a search with the list it narrows each group their parts
 * at `stack-xs` to `stack-md` (LAYOUT.md, "A page's rhythm").
 */
export const PAGE_CLASS = "grid grid-cols-1 gap-stack-lg tablet:gap-stack-xl";
/**
 * The workbench's rhythm (the run page): its head, its one-line failure and the workbench `stack-md` apart at every
 * width, so the workbench starts high and the page fits the window (wave 2 run-1; LAYOUT.md "A page's rhythm").
 */
export const PAGE_WORKBENCH_CLASS = "grid grid-cols-1 gap-stack-md";

export type PageRhythm = "sections" | "workbench";

export type PageWidth = "form" | "content" | "list" | "wide" | "grid" | "full";

/** The cap of each width, the token `page.css` reads (`none`: the whole work area). */
export const PAGE_WIDTH: Record<PageWidth, string> = {
  form: "--oaf-layout-form",
  content: "--oaf-layout-content",
  list: "--oaf-layout-list",
  wide: "--oaf-layout-wide",
  grid: "none",
  full: "none",
};

/**
 * The widths whose page is one plate (TOKENS.md "Page ground"): a form or a reading page is mostly text straight on
 * the page (labels, hints, details, notes), so the whole column takes the page colour and the dot grid shows in the
 * work area around it. A collection page (list, wide, grid) keeps the grid between its cards and rows, and plates
 * its loose lines one by one; `full` is a diagram page with a ground of its own.
 */
export const PLATED_WIDTHS: ReadonlySet<PageWidth> = new Set<PageWidth>(["form", "content"]);

/**
 * `width` defaults to `content`, the mockups' default column; every page names its own all the same,
 * so the choice is visible where the page is written.
 */
export function Page({ width = "content", rhythm = "sections", children, className }: { width?: PageWidth; rhythm?: PageRhythm; children: ReactNode; className?: string }) {
  return (
    <div
      data-page=""
      data-width={width}
      data-rhythm={rhythm === "workbench" ? "workbench" : undefined}
      className={cn(rhythm === "workbench" ? PAGE_WORKBENCH_CLASS : PAGE_CLASS, PLATED_WIDTHS.has(width) && "oaf-plate", className)}
    >
      {children}
    </div>
  );
}

/**
 * M16: a page's own title and, at the far end, its primary action. It stays on screen when the page
 * has nothing to show, so an empty list is still visibly the page it is (the empty state below it
 * says why it is empty). `children` sit right beside the title (an agent's state, say).
 *
 * The title wraps anywhere: it is often an id, and an id is one word wider than a phone.
 *
 * **As tall as a control whether or not it has an action** (`min-h-control-md`: 36, 44 on phones and
 * touch), so what follows it (a frame's section links) sits at the same height on every section, with
 * or without a button in the header, and no frame needs a wrapper for it.
 *
 * **The title sits on a plate** (`oaf-plate`, TOKENS.md "Page ground"): the page colour, solid, spread 8 px around the
 * title, its leading part and what sits beside it, so the page's dot grid never falls under a glyph. Paint only: the
 * header's layout does not change. The action is a control, a solid surface of its own.
 *
 * **On a phone (below 600 px) the action takes its own row** under the title, from the page's left edge
 * (`page.css`; `shell.css` takes back the room the first row keeps for the menu button), as the mockups'
 * `.oaf-page-header__actions` does: beside the title it wrapped one button per row in what the menu button
 * leaves.
 */
export function PageHeader({
  title,
  section,
  leading,
  action,
  children,
}: {
  title: ReactNode;
  /**
   * The section of a page that has several at their own addresses (Settings, Connections): it leads the document
   * title (`Models - Workspace settings - OpenAgenticFramework`, oaf-ui#165), so two tabs of the same page can be told
   * apart. The h1 stays the page's plain name.
   */
  section?: string;
  leading?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  usePageTitle(typeof title === "string" ? title : undefined, section);
  return (
    <div data-page-header="" className="flex min-h-control-md flex-wrap items-center gap-3">
      {/* On a plate (TOKENS.md "Page ground"): the title and what sits beside it never draw over a dot of the page grid. */}
      <div className="oaf-plate mr-auto flex min-w-0 flex-wrap items-center gap-3">
        {/* Before the h1 and outside it, so the heading (and the document title) stay the plain name. */}
        {leading}
        <h1 className="min-w-0 text-2xl font-semibold wrap-anywhere text-fg">{title}</h1>
        {children}
      </div>
      {action}
    </div>
  );
}

/**
 * M16: the document title is the page's own heading and then the product, `<page> - OpenAgenticFramework`
 * (WCAG 2.4.2), so a run's page and the pending actions page can be told apart in tabs, history and a
 * screen reader's page announcement.
 *
 * **Called by whatever draws a page's `h1`** (`PageHeader`, the signed-out frame, the setup wizard's
 * frame and the health page), never by a screen for itself: the title is the heading the page already
 * shows, through the catalogue, so it follows the reader's language and cannot drift from the heading.
 * A heading that is not plain text leaves the bare product name, which the routing test refuses.
 *
 * A page with sections at their own addresses passes the open section's name too, and the title leads with it:
 * `<section> - <page> - OpenAgenticFramework` (oaf-ui#165). The heading stays the page's name.
 */
export function usePageTitle(title: string | undefined, section?: string): void {
  const t = useT();
  const product = t("app.title");
  useEffect(() => {
    document.title = title ? `${section ? `${section} - ` : ""}${title} - ${product}` : product;
  }, [title, section, product]);
}
