// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import type { ReactNode } from "react";
import { Link } from "../../shell/router";
import { cn } from "../cn";
import { LOADING_DELAY_MS, LoadingBar, Skeleton, useElapsed } from "./Loading";
import "./cardGrid.css";

/**
 * **Card grid** (LAYOUT.md "Card grid"): a collection page's items as cards in as many columns as the work
 * area holds (agents, workflows). For a list of things a person opens: a name, a status and a few facts. A
 * matrix compared across columns, or rows with their own actions, stays a `Table`.
 *
 * Columns come from `auto-fill` at the least card width (`--oaf-container-card`, cardGrid.css), so the grid
 * grows with the screen and needs no breakpoint: three columns at 1440 px, four at 1920, six at 2560, one on a
 * phone. Put it in a `Page width="grid"`, which has no cap.
 *
 * A list (`ul`, named by `label`), one `listitem` per card, so a screen reader announces how many there are.
 */
export function CardGrid({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <ul aria-label={label} className={cn("oaf-card-grid", className)}>
      {children}
    </ul>
  );
}

/** One fact on a card: its name (shown, since a card has no column header) and its value. */
export interface CardFact {
  label: string;
  value: ReactNode;
}

/**
 * **One card, one link.** The whole card opens `href`, but the only focusable thing in it is the title's
 * link: its box is stretched over the card (`after:inset-0`), so a click anywhere on the card follows it,
 * Tab stops once per card, and a screen reader reads the link by the item's name alone, then the status and
 * the facts as the card's text. The card shows the link's focus ring around itself. Anything else
 * interactive goes in `action` only, which sits above the stretched link. The card stays one control and one Tab stop
 * (oaf-ui#334): an action there is a pointer shortcut (`tabIndex={-1}`, `aria-hidden`) to something the page it opens offers
 * too.
 *
 * The title is a heading (`level`, 2 by default) so a screen reader can move card to card by heading. A
 * long name wraps on up to two lines and is cut after that; the full name is the link's name all the same.
 * No `title` attribute: it would be read again as the link's description.
 *
 * A card narrower than 14rem inside (a phone at a large text size: the width is in rem, so it follows the
 * text) reflows instead of squeezing: the status drops under the title, each fact stacks its value under its
 * label, and the name is no longer cut, since its words are all the card has to say (cardGrid.css).
 */
export function LinkCard({
  href,
  title,
  header,
  description,
  leading,
  status,
  facts = [],
  action,
  level = 2,
  className,
}: {
  href: string;
  title: string;
  /**
   * Above the title, across the card: a workflow's flow drawing (`FlowStrip`). Decorative and not interactive (the
   * stretched link covers it); with none, the card starts at its title, unless the page passes the strip's empty space
   * (`FlowStripSpace`) so its title lines up with cards that have a strip.
   */
  header?: ReactNode;
  /** Right after the title row, for a screen reader only: what the header's drawing shows, in words (`FlowSentence`). */
  description?: ReactNode;
  /** Before the title, on its first line: an agent's avatar (decorative, `aria-hidden`). */
  leading?: ReactNode;
  status?: ReactNode;
  facts?: readonly CardFact[];
  /** A pointer shortcut at the card's end edge, above the stretched link (an agent's Run); out of the Tab order. */
  action?: ReactNode;
  level?: 2 | 3;
  className?: string;
}) {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <li
      className={cn(
        "oaf-link-card relative grid content-start gap-stack-sm rounded-lg border border-border bg-surface p-inset-md transition-colors duration-fast",
        "hover:border-border-strong hover:bg-surface-hover has-[a:focus-visible]:focus-ring",
        className,
      )}
    >
      {header}
      <div className="oaf-link-card__head flex min-w-0 items-start justify-between gap-inline-md">
        {leading && <div className="flex shrink-0">{leading}</div>}
        <Heading className="oaf-link-card__title mr-auto min-w-0 font-sans text-ui font-medium text-fg">
          {/* The whole card is this link's target (its `after:` covers the card). */}
          {/* eslint-disable-next-line oaf/control-target */}
          <Link
            href={href}
            className="line-clamp-2 wrap-anywhere text-accent underline-offset-4 after:absolute after:inset-0 after:rounded-lg hover:underline focus-visible:outline-none"
          >
            {title}
          </Link>
        </Heading>
        {status && <div className="oaf-link-card__status flex shrink-0">{status}</div>}
      </div>
      {description}
      {facts.length > 0 && (
        <dl className="oaf-link-card__facts grid grid-cols-details gap-x-inline-md gap-y-stack-xs text-ui">
          {facts.map((fact) => (
            <div key={fact.label} className="oaf-link-card__fact contents">
              <dt className="text-fg-muted">{fact.label}</dt>
              <dd className="min-w-0 wrap-anywhere text-fg">{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {/* Only the action itself is above the stretched link: the rest of its row still opens the card. */}
      {action && <div className="pointer-events-none relative z-10 flex justify-end *:pointer-events-auto">{action}</div>}
    </li>
  );
}

/**
 * An empty or no-match message, at reading width (`max-w-content`, 760) and centred in the work area:
 * a card grid page has no cap, and a `list` page (Connections) is 1040 to 1280 wide, and a message stretched
 * over that reads badly. Wrap the page's `EmptyState` or `NoMatch` in it, inside a grid.
 */
export function CardGridEmpty({ children }: { children: ReactNode }) {
  return (
    <div data-card-grid-empty="" className="w-full max-w-content justify-self-center">
      {children}
    </div>
  );
}

/**
 * The grid while its first page loads (d-activity loading A): nothing for 300 ms (`LOADING_DELAY_MS`, so a
 * fast answer never flashes), then the 3 px activity bar on its top edge and `count` neutral skeleton cards
 * with a slow sheen (`Skeleton`; faintly striped and still under reduced motion), out of the accessibility
 * tree, in an `aria-busy` part. A polite `status` beside that part (not inside it: some screen readers hold
 * back what changes in a busy part) says `label` ("Loading agents") to screen readers once the placeholders
 * show. Paging keeps the page on screen instead (`keepPreviousData`), so this shows only before anything
 * has arrived.
 */
export function CardGridLoading({ label, count = 6, delayMs = LOADING_DELAY_MS }: { label: string; count?: number; delayMs?: number }) {
  const shown = useElapsed(delayMs);
  return (
    <div data-testid="card-grid-loading" data-shown={shown || undefined} className="relative pt-stack-xs">
      {/* Mounted empty and filled when the placeholders show, so the words are announced. */}
      <p role="status" data-loading-label="" className="sr-only">
        {shown && label}
      </p>
      {shown && (
        <div aria-busy="true" data-loading-busy="" className="contents">
          <LoadingBar edge />
          <ul aria-hidden="true" className="oaf-card-grid">
            {Array.from({ length: count }, (_, i) => (
              <li key={i}>
                <Skeleton className="h-24 rounded-lg border border-border" />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
