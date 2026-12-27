// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Discard, from inside a builder: the draft the assistant (or the person) is building goes, and the
 * conversation that builds it ends, so neither waits on Home any more.
 *
 * Two calls, because the service has no single one: `DELETE` the draft first (the call that can be refused,
 * for example by a role without delete), then close the conversation (`discardAssistantConversation`, which
 * never touches the draft and may be asked again). A draft already gone (404) counts as done, so trying again
 * after a refused close does not stop at the delete. The confirmation names what is lost, as HIG asks of an
 * uncommon action that cannot be undone (`alerts.md`).
 */
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { navigate } from "../../shell/router";

export type DiscardDraft = { kind: "agent" | "workflow"; id: string; name: string };

export interface DiscardBuildProps {
  /** The draft to remove; null while the assistant has made nothing yet. */
  draft: DiscardDraft | null;
  /** The conversation to close; null when it is closed already or the person may not close it. */
  conversationId: string | null;
  onClose(): void;
}

/** Where the person goes once it is gone: Home, where the draft was listed. */
export const AFTER_DISCARD = "/";

export function DiscardBuild({ draft, conversationId, onClose }: DiscardBuildProps) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const discard = async (): Promise<ApiErrorBody | null> => {
    if (draft) {
      const { response, error: refused } =
        draft.kind === "agent"
          ? await client.DELETE("/v1/agents/{agent_id}", { params: { path: { agent_id: draft.id } } })
          : await client.DELETE("/v1/workflows/{workflow_id}", { params: { path: { workflow_id: draft.id } } });
      if (response.status !== 204 && response.status !== 404) return asErrorBody(refused);
    }
    if (conversationId) {
      const { data, error: refused } = await client.POST("/v1/assistant/conversations/{conversation_id}/discard", { params: { path: { conversation_id: conversationId } } });
      if (!data) return asErrorBody(refused);
    }
    return null;
  };

  const confirm = async () => {
    setBusy(true);
    setError(null);
    const refused = await discard();
    setBusy(false);
    if (refused) {
      setError(refused);
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ["assistant"] });
    void queryClient.invalidateQueries({ queryKey: [draft?.kind === "workflow" ? "workflows" : "agents"] });
    void queryClient.invalidateQueries({ queryKey: ["home"] });
    onClose();
    navigate(AFTER_DISCARD);
  };

  const title = draft ? t("discard_build.title", { name: draft.name }) : t("discard_build.title_waiting");
  const body = draft
    ? t(conversationId ? `discard_build.body_${draft.kind}` : `discard_build.body_${draft.kind}_alone`, { name: draft.name })
    : t("discard_build.body_waiting");
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{body}</DialogDescription>
        {error && <ApiErrorMessage error={error} />}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t("ds.cancel")}
          </Button>
          <Button variant="danger" busy={busy} busyLabel={t("ds.busy.discarding")} onClick={() => void confirm()}>
            {t("discard_build.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
