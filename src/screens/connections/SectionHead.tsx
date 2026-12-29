// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import type { ReactNode } from "react";

/**
 * The top of one Connections section (the page's `ConnectionsFrame` draws its title and section links).
 *
 * **The section's name is a heading for assistive technology only.** The link that opened the section
 * already says it, in the row above ("AI providers" under the "AI providers" link): the same words again
 * as a visible `h2` were 40 px that told nobody anything new. The `h2` stays in the page's outline
 * (h1 Connections, h2 the section), so a screen reader can still jump to it.
 *
 * What is drawn is a single row, only when there is something for it: the section's one-line `intro` at the
 * start and its one primary `action` at the end (`action` is null while the list is empty: the empty state
 * carries the Add). On a phone the action wraps under the intro.
 */
export function SectionHead({ title, intro, action }: { title: string; intro?: ReactNode; action?: ReactNode }) {
  return (
    <>
      <h2 className="sr-only">{title}</h2>
      {(intro || action) && (
        <div className="flex flex-wrap items-center gap-x-inline-lg gap-y-stack-sm">
          {intro && <p className="oaf-plate min-w-0 text-ui text-fg-muted">{intro}</p>}
          {action && <div className="ms-auto">{action}</div>}
        </div>
      )}
    </>
  );
}
