// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Discard, from inside a builder: the draft the assistant (or the person) is building goes, and the
 * conversation that builds it ends, so neither waits on Home any more.
 *
 * Two calls, because the service has no single one: `DELETE` the draft first (the call that can be refused,
 * for example by a role without delete, or because something uses it), then close the conversation
 * (`discardAssistantConversation`, which never touches the draft and may be asked again). A draft already gone
 * (404) counts as done, so trying again after a refused close does not stop at the delete. The confirmation
 * names what is lost, as HIG asks of an uncommon action that cannot be undone (`alerts.md`).
 *
 * What is offered (`discardOffer`) is decided only once the builder knows what it builds:
 * - only a true draft (never published, `isNeverPublished`) is discarded; a stopped agent or workflow was
 *   published, keeps its versions and is not offered here;
 * - nothing while the draft is still being read; when it cannot be read, the dialog says so and discards
 *   nothing, since what would be lost is not known;
 * - the draft only to someone who can also end its conversation (or once it has ended), so a draft never goes
 *   while its owner's conversation stays open pointing at nothing.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useState, type RefObject } from "react";
import { isNeverPublished, type LiveVersionFields } from "../../api/liveVersion";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { navigate } from "../../shell/router";
import { profileKey } from "../m06/profile";
import { workflowKey } from "../m08/workflows";
import { PENDING_KEY } from "../m09/PendingActionShared";

export type DiscardDraft = { kind: "agent" | "workflow"; id: string; name: string };

/** What Discard would remove, once the builder knows. */
export type DiscardTarget =
  /** A true draft: it goes, and the conversation ends. */
  | { kind: "draft"; draft: DiscardDraft }
  /** The assistant has made nothing yet: only the conversation ends. */
  | { kind: "nothing" }
  /** The draft is gone already (deleted elsewhere, or by an earlier Discard whose close was refused). */
  | { kind: "gone" }
  /** The draft could not be read: nothing is discarded, the dialog says why. */
  | { kind: "unavailable" };

export interface DiscardOfferInput {
  kind: DiscardDraft["kind"];
  /** Whether the conversation's own changes have been read (so whether it made a draft is known). */
  changesKnown: boolean;
  changesFailed: boolean;
  /** The draft's id: the conversation's target, else the one it created; null when it made none. */
  id: string | null;
  /** The draft as read: undefined while reading or when the read failed, null when it is gone (404). */
  item: ({ name: string; state: string } & Partial<LiveVersionFields>) | null | undefined;
  readFailed: boolean;
  mayDelete: boolean;
  /** This person may end the conversation: it is theirs, it is open, and they may converse. */
  mayClose: boolean;
  /** The conversation has ended already. */
  ended: boolean;
}

/** Discard's target, or null when Discard is not offered. */
export function discardOffer(i: DiscardOfferInput): DiscardTarget | null {
  if (i.changesFailed && !i.changesKnown) return i.mayClose ? { kind: "unavailable" } : null;
  if (!i.changesKnown) return null;
  if (i.id === null) return i.mayClose ? { kind: "nothing" } : null;
  if (i.item === undefined) return i.readFailed && i.mayClose ? { kind: "unavailable" } : null;
  if (i.item === null) return i.mayClose ? { kind: "gone" } : null;
  if (!isNeverPublished(i.item) || !i.mayDelete || !(i.mayClose || i.ended)) return null;
  return { kind: "draft", draft: { kind: i.kind, id: i.id, name: i.item.name } };
}

/** The ⋯ item that opens Discard. */
export function discardMenuKey(target: DiscardTarget): string {
  return target.kind === "draft" ? "discard_build.menu" : "discard_build.menu_waiting";
}

type Referrer = { kind: string; id: string; version: number };

/** What uses the draft, from a refusal to delete it (`agent.referenced`, `workflow.referenced`). */
function referrersOf(error: ApiErrorBody | null): Referrer[] {
  const code = error?.error.code;
  const list = code === "agent.referenced" || code === "workflow.referenced" ? error?.error.details?.referrers : undefined;
  return Array.isArray(list) ? (list as Referrer[]) : [];
}

export interface DiscardBuildProps {
  target: DiscardTarget;
  /** The conversation to close; null when it is closed already. */
  conversationId: string | null;
  onClose(): void;
  /** For `unavailable`: read the draft again. */
  onRetry?(): void;
  /** Where focus goes back when the dialog closes: the ⋯ that opened it, whose menu item is gone by then. */
  returnFocus?: RefObject<HTMLElement | null>;
}

/** Where the person goes once it is gone: Home, where the draft was listed. */
export const AFTER_DISCARD = "/";

export function DiscardBuild({ target, conversationId, onClose, onRetry, returnFocus }: DiscardBuildProps) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const draft = target.kind === "draft" ? target.draft : null;

  const refreshLists = () => {
    void queryClient.invalidateQueries({ queryKey: ["assistant"] });
    void queryClient.invalidateQueries({ queryKey: [draft?.kind === "workflow" ? "workflows" : "agents"] });
    void queryClient.invalidateQueries({ queryKey: ["home"] });
    // The conversation's requests: its run is cancelled with it, so they leave "Needs you" too.
    void queryClient.invalidateQueries({ queryKey: PENDING_KEY });
    void queryClient.invalidateQueries({ queryKey: ["pending-action-run"] });
  };

  const discard = async (): Promise<ApiErrorBody | null> => {
    if (draft) {
      const { response, error: refused } =
        draft.kind === "agent"
          ? await client.DELETE("/v1/agents/{agent_id}", { params: { path: { agent_id: draft.id } } })
          : await client.DELETE("/v1/workflows/{workflow_id}", { params: { path: { workflow_id: draft.id } } });
      if (response.status !== 204 && response.status !== 404) return asErrorBody(refused);
      // The draft is gone whatever the close says next: what shows it is read again now, so a refused close
      // never leaves a draft on screen that no longer exists.
      refreshLists();
      void queryClient.invalidateQueries({ queryKey: draft.kind === "agent" ? profileKey(draft.id) : workflowKey(draft.id) });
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
    refreshLists();
    onClose();
    navigate(AFTER_DISCARD);
  };

  const unavailable = target.kind === "unavailable";
  const title = draft ? t("discard_build.title", { name: draft.name }) : unavailable ? t("discard_build.title_unavailable") : t("discard_build.title_waiting");
  const body = draft
    ? t(conversationId ? `discard_build.body_${draft.kind}` : `discard_build.body_${draft.kind}_alone`, { name: draft.name })
    : t(`discard_build.body_${target.kind === "gone" ? "gone" : unavailable ? "unavailable" : "waiting"}`);
  const referrers = referrersOf(error);
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        onCloseAutoFocus={(e) => {
          const opener = returnFocus?.current;
          if (opener?.isConnected) {
            e.preventDefault();
            opener.focus();
          }
        }}
      >
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{body}</DialogDescription>
        {/* What uses the draft is part of the refusal: listed inside its notice. */}
        {error && (
          <ApiErrorMessage error={error}>
            {referrers.length > 0 && (
              <ul aria-label={t("discard_build.referrers")} className="grid gap-1 text-sm">
                {referrers.map((r) => (
                  <li key={`${r.kind}:${r.id}:${r.version}`}>{t("discard_build.referrer", { kind: r.kind, id: r.id, version: r.version })}</li>
                ))}
              </ul>
            )}
          </ApiErrorMessage>
        )}
        <DialogFooter>
          {unavailable ? (
            <>
              <Button variant="secondary" onClick={onClose}>
                {t("ds.cancel")}
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  onRetry?.();
                  onClose();
                }}
              >
                {t("ds.retry")}
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={onClose} disabled={busy}>
                {t("ds.cancel")}
              </Button>
              <Button variant="danger" busy={busy} busyLabel={t("ds.busy.discarding")} onClick={() => void confirm()}>
                {t("discard_build.confirm")}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
