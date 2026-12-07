// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Explain** (Phase 3 Task 9a, M15 `explain` conversations): on an agent's profile and on a failed
 * run, a button that opens a conversation with the assistant about that agent or run.
 *
 * Opening it starts an `explain` conversation about the target and sends one plain first question
 * ("Explain this agent", "Why did this run fail?"), so the answer starts arriving without the person
 * having to know what to ask; after that it is an ordinary conversation (`AssistantChat`). An
 * explain conversation only reads: the assistant changes nothing from here.
 *
 * The start runs once per opening, guarded against StrictMode's second effect run, which would
 * otherwise open two conversations.
 */
import { MessageCircleQuestion } from "lucide-react";
import { Suspense, useEffect, useRef, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../../ds/components/dialog";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { ASSISTANT_CONVERSE, rememberUnstored, type Conversation } from "./assistant";
import { lazyRoute } from "../../lazyRoute";

/** Loaded with the panel, not with the page: Explain is opened from pages in the first bundle. */
const AssistantChat = lazyRoute(() => import("./AssistantChat").then((m) => ({ default: m.AssistantChat })));

export type ExplainTarget = { kind: "agent" | "run"; id: string };

export function ExplainButton({ target }: { target: ExplainTarget }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  if (!useMyActions().has(ASSISTANT_CONVERSE)) return null;
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        <MessageCircleQuestion aria-hidden />
        {t("assistant.explain.button")}
      </Button>
      {open && (
        <Dialog open onOpenChange={(o) => !o && setOpen(false)}>
          <DialogContent className="max-w-2xl">
            <DialogTitle>{t(`assistant.explain.title_${target.kind}`)}</DialogTitle>
            <DialogDescription>{t("assistant.explain.body")}</DialogDescription>
            <ExplainPanel target={target} />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

export function ExplainPanel({ target }: { target: ExplainTarget }) {
  const t = useT();
  const client = useApi();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const started = useRef(false);
  const question = t(`assistant.explain.first_${target.kind}`);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      try {
        const opened = await client.POST("/v1/assistant/conversations", { body: { mode: "explain", target_id: target.id } });
        if (!opened.data) throw opened.error;
        const sent = await client.POST("/v1/assistant/conversations/{conversation_id}/messages", {
          params: { path: { conversation_id: opened.data.id } },
          body: { text: question },
        });
        if (!sent.data) throw sent.error;
        // Shown at once, though the engine stores it only when the turn ends (oaf-ui#123).
        rememberUnstored(opened.data.id, question, 0);
        setConversation(opened.data);
      } catch (thrown) {
        setError(asErrorBody(thrown));
      }
    })();
  }, [client, target.id, question]);

  if (error) return <ApiErrorMessage error={error} />;
  if (!conversation) return <p className="text-sm text-fg-muted">{t("shell.loading")}</p>;
  return (
    <div data-testid="explain-panel">
      <Suspense fallback={<p className="text-sm text-fg-muted">{t("shell.loading")}</p>}>
        <AssistantChat conversation={conversation} />
      </Suspense>
    </div>
  );
}
