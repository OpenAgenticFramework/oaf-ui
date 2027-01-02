// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Undo one assistant change** (M15 rule 7; Phase 3 Task 9a), through `undoAssistantChange`.
 *
 * Offered while the service says the change can be undone. When the target moved on after it —
 * somebody edited the same field, so putting it back would overwrite their work — the answer is
 * `assistant.change_superseded`, nothing is written, and this says so in the contract's words:
 * "Changed since — can't undo". It then offers **Ask the assistant to change it**, which puts a
 * ready-made message in the conversation's box (`onAsk`); the person reads it and sends it, or not.
 * The same two appear when the undo log already reports the change as superseded.
 */
import { useQueryClient } from "@tanstack/react-query";
import { MessageSquarePlus, Undo2 } from "lucide-react";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import busyWords from "../../i18n/lazy/builderBusy.json";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import type { Change } from "./BuilderLog";

addCatalogue(busyWords);
addCatalogue(assistantScreenWords);

export const SUPERSEDED = "assistant.change_superseded";

export function UndoButton({ change, what, onUndone, onAsk }: { change: Change; what: string; onUndone(): void; onAsk?(message: string): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [superseded, setSuperseded] = useState(false);

  const undo = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/assistant/changes/{change_id}/undo", { params: { path: { change_id: change.id } } });
      if (!data) throw refused;
      onUndone();
    } catch (thrown) {
      const body = asErrorBody(thrown);
      if (body.error.code === SUPERSEDED) setSuperseded(true);
      else setError(body);
    } finally {
      setBusy(false);
      // Whatever happened, the log's `undoable` is out of date.
      void queryClient.invalidateQueries({ queryKey: ["assistant", "changes"] });
    }
  };

  const changedSince = superseded || change.state === "superseded" || (change.state === "applied" && !change.undoable && change.reversing_call !== null);
  if (change.state === "undone") return <span className="text-xs text-fg-muted">{t("assistant.workflow_builder.undone")}</span>;
  if (changedSince) {
    return (
      <span className="grid max-w-full min-w-0 justify-items-end gap-1 text-right">
        <span role="status" data-testid="changed-since" className="text-xs text-fg-muted">
          {t("assistant.workflow_builder.changed_since")}
        </span>
        {/* Its label wraps in a narrow column rather than spilling over the line above (#654). */}
        {onAsk && (
          <Button size="sm" variant="ghost" className="h-auto min-h-8 py-1 text-right whitespace-normal" onClick={() => onAsk(t("assistant.undo.ask_message", { what }))}>
            <MessageSquarePlus aria-hidden />
            {t("assistant.undo.ask")}
          </Button>
        )}
      </span>
    );
  }
  if (!change.undoable) return <span className="text-xs text-fg-muted">{t("assistant.workflow_builder.not_undoable")}</span>;
  return (
    <span className="grid justify-items-end gap-1">
      <Button size="sm" variant="secondary" busy={busy} busyLabel={t("builder_busy.undoing")} onClick={() => void undo()}>
        <Undo2 aria-hidden />
        {t("assistant.workflow_builder.undo")}
      </Button>
      {error && <ApiErrorMessage error={error} />}
    </span>
  );
}
