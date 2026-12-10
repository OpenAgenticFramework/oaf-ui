// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { useEffect, type ReactNode } from "react";
import { useT } from "../../i18n";
import { cn } from "../cn";

/**
 * M16: the frame every signed-in page sits in, so every page has the same width and nothing on it
 * can push the layout wider than the screen.
 *
 * **One width for every page: the whole work area.** Pages used to pick their own (`max-w-md` up to
 * full width), so the left edge stayed put while the right edge jumped between screens. Then every
 * page was held to `max-w-4xl`, which left most of a wide screen empty. Now every page fills the
 * area beside the navigation, and cards inside a page fill it.
 *
 * **One column that is allowed to be narrower than its content.** A grid's implicit column grows to
 * the widest thing in it; a run id in a heading is one unbreakable word wider than a phone, and it
 * made the whole page scroll sideways. `grid-cols-1` is `minmax(0, 1fr)`, so the column is the
 * page's width and long words wrap inside it instead.
 */
export const PAGE_CLASS = "grid w-full grid-cols-1 gap-4";

export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div data-page="" className={cn(PAGE_CLASS, className)}>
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
 */
export function PageHeader({ title, action, children }: { title: ReactNode; action?: ReactNode; children?: ReactNode }) {
  usePageTitle(typeof title === "string" ? title : undefined);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="mr-auto flex min-w-0 flex-wrap items-center gap-3">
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
 */
export function usePageTitle(title: string | undefined): void {
  const t = useT();
  const product = t("app.title");
  useEffect(() => {
    document.title = title ? `${title} - ${product}` : product;
  }, [title, product]);
}
