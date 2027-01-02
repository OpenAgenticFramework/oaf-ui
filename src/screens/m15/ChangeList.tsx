// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The changes the assistant made in a conversation**, newest first (`listAssistantChanges`), each
 * in plain words with `UndoButton` beside it (Phase 3 Task 9a). The builders show it beside their
 * conversation, under the live log.
 *
 * **Changes that can no longer be undone are one row** (OpenAgenticFramework#646): a run of two or
 * more in a row read "Changed the steps / Changed since — can't undo / Ask the assistant to change
 * it" once per edit, ten rows and more. They are "N earlier changes" with one **Ask the assistant to
 * change them**; a change that can still be undone, or was undone, keeps its own row.
 */
import { MessageSquarePlus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "../../ds/components/button";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import builderWords from "../../i18n/lazy/builderWords.json";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import type { Change } from "./BuilderLog";
import { UndoButton } from "./UndoButton";

addCatalogue(builderWords);
addCatalogue(assistantScreenWords);

/** Whether a change can no longer be undone, from the log alone (applied, not undoable). */
const settled = (change: Change) => change.state === "superseded" || (change.state === "applied" && !change.undoable);

/** Settled because the target moved on after it (`UndoButton`'s "Changed since — can't undo"). */
const changedSince = (change: Change) => change.state === "superseded" || (change.state === "applied" && !change.undoable && change.reversing_call !== null);

/**
 * The changes in order, as rows: in each run of settled changes the newest keeps its own row (where
 * an Undo may just have answered "changed since"), and two or more earlier ones after it are one group.
 */
export function groupChanges(changes: readonly Change[]): Change[][] {
  const rows: Change[][] = [];
  let i = 0;
  while (i < changes.length) {
    if (!settled(changes[i])) {
      rows.push([changes[i++]]);
      continue;
    }
    let end = i;
    while (end < changes.length && settled(changes[end])) end++;
    rows.push([changes[i]]);
    const rest = changes.slice(i + 1, end);
    if (rest.length >= 2) rows.push(rest);
    else rows.push(...rest.map((c) => [c]));
    i = end;
  }
  return rows;
}

export function ChangeList({ changes, onUndone, onAsk }: { changes: readonly Change[]; onUndone(): void; onAsk?(message: string): void }) {
  const t = useT();
  const { i18n } = useTranslation();
  if (changes.length === 0) return null;
  const whatOf = (change: Change) => {
    const whatKey = `assistant.workflow_builder.change.${change.operation_id}`;
    return i18n.exists(whatKey) ? t(whatKey) : t("assistant.workflow_builder.change.other", { operation: change.operation_id });
  };
  return (
    <div className="grid gap-2">
      <h2 className="text-base font-semibold text-fg">{t("assistant.workflow_builder.changes_title")}</h2>
      <ul className="grid gap-2" aria-label={t("assistant.workflow_builder.changes_title")}>
        {groupChanges(changes).map((group) => {
          if (group.length === 1) {
            const change = group[0];
            const what = whatOf(change);
            return (
              <li key={change.id} data-testid="builder-change" data-change={change.id} className="flex flex-wrap items-start gap-2 text-sm">
                <span className="mr-auto min-w-0 wrap-break-word text-fg">{what}</span>
                <UndoButton change={change} what={what} onUndone={onUndone} onAsk={onAsk} />
              </li>
            );
          }
          const what = [...new Set(group.map(whatOf))].join(", ");
          return (
            <li key={group[0].id} data-testid="builder-change-group" data-count={group.length} className="flex flex-wrap items-start gap-2 text-sm">
              <span className="mr-auto text-fg">{t("builder_words.earlier_changes", { count: group.length })}</span>
              <span className="grid max-w-full min-w-0 justify-items-end gap-1 text-right">
                <span role="status" data-testid="changed-since" className="text-xs text-fg-muted">
                  {t(group.every(changedSince) ? "assistant.workflow_builder.changed_since" : "assistant.workflow_builder.not_undoable")}
                </span>
                {onAsk && (
                  <Button size="sm" variant="ghost" className="h-auto min-h-8 py-1 text-right whitespace-normal" onClick={() => onAsk(t("builder_words.ask_them_message", { what }))}>
                    <MessageSquarePlus aria-hidden />
                    {t("builder_words.ask_them")}
                  </Button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
