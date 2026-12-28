// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **PushList** (agent-detail-4; LAYOUT.md "PushList: a grouped list that pushes a page in place"): the parts of
 * one thing as one grouped list, like iOS Settings. Each row is a 44 px button with an icon, a name and a
 * one-line summary, and a chevron that says it opens something. Choosing a row pushes that part's page in the
 * same place (the caller swaps the list for the page, under a `PushedHead`), never a modal; Back returns to the
 * list with focus on the row that was open.
 *
 * - A list named by `label`; each row's name is its label (`aria-labelledby`) and its summary is its
 *   description (`aria-describedby`), so the name stays short and exact ("AI & Tools").
 * - The summary is one line, cut with an ellipsis; the row grows with larger text.
 * - A part a person may not use is left out by the caller, never shown disabled.
 *
 * No text inside: every label comes translated from the caller.
 */
import { ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";
import { useId } from "react";
import { Button } from "../components/button";
import { cn } from "../cn";
import "./pushList.css";

export interface PushListItem {
  id: string;
  label: string;
  /** One line about what is in it now ("lfm3:latest · web.fetch"). */
  summary?: string;
  icon?: LucideIcon;
}

/** The element id of a row, so a caller can put focus back on it after Back. */
export const pushRowId = (listId: string, itemId: string) => `${listId}-${itemId}`;

export function PushList({ id, label, items, onOpen, className }: { id?: string; label: string; items: readonly PushListItem[]; onOpen(id: string): void; className?: string }) {
  const own = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const listId = id ?? `oaf-push-${own}`;
  return (
    <ul id={listId} aria-label={label} className={cn("oaf-pushlist", className)}>
      {items.map(({ id: itemId, label: name, summary, icon: Icon }) => {
        const rowId = pushRowId(listId, itemId);
        return (
          <li key={itemId}>
            <button
              type="button"
              id={rowId}
              className="oaf-pushlist__row min-h-target"
              aria-labelledby={`${rowId}-label`}
              aria-describedby={summary ? `${rowId}-summary` : undefined}
              onClick={() => onOpen(itemId)}
            >
              {Icon && <Icon aria-hidden className="oaf-pushlist__icon" />}
              <span className="oaf-pushlist__text">
                <span id={`${rowId}-label`} className="oaf-pushlist__label">
                  {name}
                </span>
                {summary && (
                  <span id={`${rowId}-summary`} className="oaf-pushlist__summary">
                    {summary}
                  </span>
                )}
              </span>
              <ChevronRight aria-hidden className="oaf-pushlist__chevron" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The head of a pushed page: Back (named after the list it returns to) and the page's title as a heading. The
 * caller focuses the heading (`titleId`) when a row pushed the page, so it is read next.
 */
export function PushedHead({ back, title, onBack, titleId }: { back: string; title: string; onBack(): void; titleId?: string }) {
  return (
    <div className="oaf-pushed-head">
      <Button variant="ghost" size="sm" className="oaf-pushed-head__back" onClick={onBack}>
        <ChevronLeft aria-hidden />
        {back}
      </Button>
      <h2 id={titleId} tabIndex={-1} className="oaf-pushed-head__title">
        {title}
      </h2>
    </div>
  );
}
