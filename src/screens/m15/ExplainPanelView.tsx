// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Explain's views** (oaf-ui#102), loaded the first time Explain is opened (`ExplainPanel` holds the
 * button and the session, in the first load). Neither is a modal (proposal v1 decision 20).
 *
 * - `ExplainChatView`: the agent page's Chat tab shows the explanation in Chat's place, its heading
 *   taking focus, with "Back to Chat" first, as a node's read-only details do (a drill-in of Chat).
 * - `ExplainSidePanel`: beside an ordinary page (the run's), the ONE `RightPanel` in a fixed host as
 *   tall as the view, so the page keeps scrolling as it did; below 600 px it is a `BottomSheet`. Its
 *   heading is an h2: the page has its own h1. While it is open from 960 px, the page ends at its edge
 *   (`ExplainPanel.css`), as the agent page's diagram does. Opening it (again) moves focus into it;
 *   × and Esc (or folding the sheet) close it, and the page puts focus back on Explain.
 */
import { ArrowLeft, MessageCircleQuestion } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { focusInto } from "../../ds/components/layoutShared";
import { PanelHeader, RightPanel } from "../../ds/components/rightPanel";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Loading } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/explain.json";
import { AssistantChat } from "./AssistantChat";
import { rememberUnstored, type Conversation } from "./assistant";
import type { ExplainSession } from "./ExplainPanel";
import "./ExplainPanel.css";

addCatalogue(words);

const focusOnMount = (el: HTMLElement | null) => el?.focus();

/** The conversation itself: started once per session (the first question sent), then `AssistantChat`. */
function ExplainConversation({ session }: { session: ExplainSession }) {
  const t = useT();
  const client = useApi();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const { kind, id } = session.target;
  const question = t(`assistant.explain.first_${kind}`);

  useEffect(() => {
    let live = true;
    session
      .conversation(async () => {
        const opened = await client.POST("/v1/assistant/conversations", {
          body: { mode: "explain", target_id: id },
        });
        if (!opened.data) throw opened.error;
        const sent = await client.POST("/v1/assistant/conversations/{conversation_id}/messages", {
          params: { path: { conversation_id: opened.data.id } },
          body: { text: question },
        });
        if (!sent.data) throw sent.error;
        // Shown at once, though the engine stores it only when the turn ends (oaf-ui#123).
        rememberUnstored(opened.data.id, question, 0);
        return opened.data;
      })
      .then(
        (started) => live && setConversation(started),
        (thrown: unknown) => live && setError(asErrorBody(thrown)),
      );
    return () => {
      live = false;
    };
  }, [session, client, id, question]);

  if (error) return <ApiErrorMessage error={error} />;
  if (!conversation) return <Loading />;
  return (
    <div data-testid="explain-conversation">
      <AssistantChat conversation={conversation} />
    </div>
  );
}

/** Explain in the agent page's Chat tab, in Chat's place; `onBack` shows Chat again. */
export function ExplainChatView({ session, onBack }: { session: ExplainSession; onBack(): void }) {
  const t = useT();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="grid gap-3" data-testid="explain-view">
      <Button size="sm" variant="ghost" className="w-fit" onClick={onBack}>
        <ArrowLeft aria-hidden />
        {t("assistant.explain.back")}
      </Button>
      {/* Focus moves here on opening, so the explanation is read next. */}
      <h2 id={headingId} ref={focusOnMount} tabIndex={-1} className="text-base font-semibold text-fg">
        {t(`assistant.explain.title_${session.target.kind}`)}
      </h2>
      <p className="text-sm text-fg-muted">{t("assistant.explain.body")}</p>
      <ExplainConversation session={session} />
    </section>
  );
}

/**
 * Explain beside the page: open while mounted. `openedAt` changes each time Explain is pressed, and each
 * time focus moves into the panel (also when it was open already). `onClose` unmounts it.
 */
export function ExplainSidePanel({ session, id, openedAt, onClose }: { session: ExplainSession; id: string; openedAt: number; onClose(): void }) {
  const t = useT();
  const [wide, setWide] = useState(false);
  useEffect(() => {
    focusInto(document.getElementById(id));
  }, [id, openedAt]);
  const tab = t("assistant.explain.tab");
  return (
    <div className="oaf-explain-host" data-testid="explain-host">
      <RightPanel
        id={id}
        label={t("assistant.explain.panel")}
        open
        onOpenChange={(open) => !open && onClose()}
        wide={wide}
        onWideChange={setWide}
        peekOnEntry={false}
        tabs={[
          {
            value: "assistant",
            label: tab,
            icon: MessageCircleQuestion,
            content: (
              <div className="grid gap-3 p-4" data-testid="explain-panel">
                <p className="text-sm text-fg-muted">{t("assistant.explain.body")}</p>
                <ExplainConversation session={session} />
              </div>
            ),
          },
        ]}
        labels={{
          close: t("assistant.explain.close"),
          wide: t("assistant.explain.wide"),
          tabList: t("assistant.explain.views"),
          expand: t("assistant.explain.open"),
        }}
        header={<PanelHeader level={2} title={t(`assistant.explain.title_${session.target.kind}`)} />}
      />
    </div>
  );
}
