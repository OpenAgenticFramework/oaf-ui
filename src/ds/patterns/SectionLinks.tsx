// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **SectionLinks** (mockup route tabs, `nav.oaf-tabs > a.oaf-tab`, COMPONENTS.md "Tabs"): the sections of one
 * page, each at its own address (Settings, Connections, Server). Links, not tab buttons: the browser's
 * history, a new tab, a bookmark and a reload all land on the same section, and `aria-current="page"`
 * says which one is open.
 *
 * - A `nav` named by `label`, then a list of links; the open one has `fg` text and a 2 px accent bar on
 *   the bottom rule, the rest are muted (never colour alone: the bar and the weight of the text).
 * - **They wrap instead of scrolling**: at 390 px none is cut off or hidden off screen, whatever the
 *   language. A section a person may not use is left out by the caller, never shown disabled.
 * - **Every row has its own rule**: each item draws the rule under itself (its gap included) and the
 *   last one stretches to the end of its row, so a wrapped first row's accent bar still sits on a line.
 * - Each link is a `control-md` tall target (44 px on phones and touch).
 *
 * No text inside: `label` and every link's `label` come translated from the caller.
 */
import type { ComponentProps } from "react";
import { Link } from "../../shell/router";
import { cn } from "../cn";

export interface SectionLink<Id extends string = string> {
  id: Id;
  href: string;
  label: string;
}

export function SectionLinks<Id extends string>({
  label,
  links,
  current,
  className,
  ...props
}: { label: string; links: readonly SectionLink<Id>[]; current: Id } & Omit<ComponentProps<"nav">, "aria-label" | "children">) {
  return (
    <nav aria-label={label} className={className} {...props}>
      <ul className="flex flex-wrap">
        {links.map((link) => (
          <li key={link.id} className="border-b border-border pe-inline-lg last:flex-1 last:pe-0">
            <Link
              href={link.href}
              aria-current={link.id === current ? "page" : undefined}
              className={cn(
                "relative inline-flex h-control-md items-center rounded-t-sm px-inline-xs text-sm font-medium text-fg-muted hover:text-fg focus-visible:-outline-offset-2",
                "after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-transparent after:transition-colors after:duration-normal",
                link.id === current && "text-fg after:bg-accent",
              )}
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
