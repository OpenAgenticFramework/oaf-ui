// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A conversation whose run ended** (oaf-api#599). The service closes an assistant conversation
 * when its run reaches a final state (`run_ended`), a failed run included. A screen that only read
 * the turns would never learn that: no answer comes, and "The assistant is thinking…" stays on
 * screen for good. So while a screen waits on the assistant it also reads the conversation, and once
 * it is closed says the assistant stopped — and why, when its run failed and the person may read it
 * — and offers a new conversation instead of the thinking line.
 *
 * **A failed run can be tried again, and a failed model call says why** (OpenAgenticFramework#704). The service
 * cannot take a message in a closed conversation, so Try again opens a new one about the same thing
 * (`retry.target`, what the build made so far, else the same mode), sends the person's last message in
 * it and goes there. It is the person's click: nothing is sent again on its own.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { asErrorBody, uiError, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { eventCursor } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage, type UnknownErrorNextStep } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/assistantStopped.json";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import { navigate } from "../../shell/router";
import { conversationPath } from "../m09/conversationRun";
import { failureOf } from "../m09/runStatus";
import { rememberUnstored, type Conversation } from "./assistant";
import type { ModelFailure } from "./modelFailure";

addCatalogue(words);
addCatalogue(assistantScreenWords);

/** How often the conversation is read while a screen waits on it. An object so a test can shorten it. */
export const CONVERSATION_WAIT = { pollMs: 2000 };

export const conversationKey = (conversationId: string) => ["assistant", "conversation", conversationId] as const;

export interface ConversationEnd {
  /** The conversation is closed: its run ended, so nothing more will be answered in it. */
  ended: boolean;
  /** Why its run failed, when it did and the run can be read; otherwise `null`. */
  failure: ApiErrorBody | null;
}

/**
 * Whether `conversation` has ended, read again every `CONVERSATION_WAIT.pollMs` while it is open and
 * `keepPolling` says so about when it was last read (the caller's own bound on waiting), or at the
 * interval it answers with.
 */
export function useConversationEnd(conversation: Conversation, keepPolling: (readAt: number) => boolean | number): ConversationEnd {
  const client = useApi();
  const read = useQuery({
    queryKey: conversationKey(conversation.id),
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/assistant/conversations/{conversation_id}", {
        params: { path: { conversation_id: conversation.id } },
      });
      if (!data) throw error;
      return data;
    },
    enabled: conversation.state === "open",
    refetchInterval: (query) => {
      if (query.state.data?.state === "closed") return false;
      // `true` reads again every `CONVERSATION_WAIT.pollMs`; a number is the interval to read again at.
      const next = keepPolling(query.state.dataUpdatedAt);
      return next === true ? CONVERSATION_WAIT.pollMs : next;
    },
  });
  const ended = conversation.state === "closed" || read.data?.state === "closed";
  const runId = read.data?.run_id ?? conversation.run_id;
  // The run is read once the conversation has ended, for the reason; a run the person may not read
  // leaves the reason out rather than putting an error in its place.
  const run = useQuery({
    queryKey: ["assistant", "run", runId],
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/runs/{run_id}", { params: { path: { run_id: runId } } });
      if (!data) throw error;
      return data;
    },
    enabled: ended,
    retry: false,
  });
  return { ended, failure: run.data ? failureOf(run.data) : null };
}

/** What Try again sends and where: the person's last message, and what the build is about by now. */
export interface Retry {
  conversation: Conversation;
  text: string;
  /** What the conversation built, when its builder knows of one: the new conversation changes it. */
  target: { kind: "agent" | "workflow"; id: string } | null;
}

/** Try again's check for a message that may have landed: pages read of the turns, and of the events. */
const LANDED_PAGE = 200;
const LANDED_PAGES = 10;

const LLM_ERROR = "engine.llm_error";
/**
 * **A conversation started before an upgrade** (OpenAgenticFramework#607). A conversation keeps the
 * assistant's tool package it started with (M15 section 2), and a box from a later release refuses a
 * package an earlier box built: the engine ends the run with `engine.setting_unsupported`, which had
 * no words here, so the person read "Something went wrong" and a reference. For an assistant run that
 * code only ever means its tools could not be loaded, and after an upgrade that is why. The way on is
 * a new conversation, so Try again (which opens one and sends the last message) is offered as for a
 * failed model call.
 */
const TOOLS_REFUSED = "engine.setting_unsupported";

/**
 * "The assistant stopped", why when known, and the ways to go on. Try again is offered whatever the
 * run failed with, a code this screen has no words for included (OpenAgenticFramework#53): the closed
 * conversation has no message box, so without it the page is a dead end.
 */
export function AssistantStopped({
  end,
  onNew,
  newLabel,
  reason,
  retry,
  retryAny = false,
  nextStep = "try_again",
}: {
  end: ConversationEnd;
  onNew?: () => void;
  newLabel?: string;
  /** Why the model call failed, when the screen reads the run's events. */
  reason?: ModelFailure | null;
  retry?: Retry | null;
  /**
   * Offer Try again whatever ended the run, a code nobody here can name included (OpenAgenticFramework#53):
   * the builders, whose page is otherwise a dead end.
   */
  retryAny?: boolean;
  /** What an unknown failure tells the person to do when Try again is not offered (the wizard: `restart`). */
  nextStep?: UnknownErrorNextStep;
}) {
  const t = useT();
  const modelFailed = end.failure?.error.code === LLM_ERROR;
  const toolsRefused = end.failure?.error.code === TOOLS_REFUSED;
  const key = modelFailed ? "assistant_stopped.model_failed" : toolsRefused ? "assistant_stopped.earlier_version" : null;
  const failure = key && end.failure ? { error: { ...end.failure.error, message_key: key } } : end.failure;
  // Try again is only said where it is offered; otherwise the caller says what the way on is.
  const offersRetry = Boolean((end.failure || retryAny) && retry);
  return (
    <div data-testid="assistant-stopped" className="grid gap-2">
      <p role="status" className="text-sm text-fg-muted">
        {end.failure ? t("assistant.stopped.failed") : t("assistant.chat.closed")}
      </p>
      {failure && <ApiErrorMessage error={failure} nextStep={offersRetry ? "try_again" : nextStep}>{modelFailed && reason && reason.kind !== "unknown" && <p>{reasonText(t, reason)}</p>}</ApiErrorMessage>}
      {offersRetry && retry && <TryAgain retry={retry} />}
      {onNew && (
        <Button className="w-fit" variant="secondary" onClick={onNew}>
          {newLabel ?? t("assistant.chat.new")}
        </Button>
      )}
    </div>
  );
}

function reasonText(t: ReturnType<typeof useT>, reason: Exclude<ModelFailure, { kind: "unknown" }>): string {
  return reason.kind === "unreachable" ? t("assistant_stopped.unreachable", { code: reason.code }) : t(`assistant_stopped.${reason.kind}`, { status: reason.status });
}

/**
 * Sends a message in a **new conversation about the same thing** (`target`, what the build made so far,
 * else the same mode) and goes there: a closed conversation takes no message. Try again sends the last
 * message with it; a builder's box, after its run ended, sends what the person writes (#53).
 */
export function useSendInNew(conversation: Conversation, target: Retry["target"]) {
  const client = useApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  // The conversation this opened, when the send in it did not answer: the next click goes on in it.
  const [opened, setOpened] = useState<Conversation | null>(null);
  // Whether an earlier send may have landed though its answer was lost.
  const [unsure, setUnsure] = useState(false);

  /**
   * Whether the new conversation already has the message. Its run says so at once: every message is an
   * input, and `run.input.received` is written with it (M09 rule 1), while a turn is stored only when
   * the run has answered. Both are read to their end. A read that fails is thrown, as not knowing is
   * not "it is not there"; one longer than the bound has long taken its first message.
   */
  const landed = async (next: Conversation): Promise<boolean> => {
    let cursor: string | undefined;
    for (let page = 0; ; page++) {
      if (page === LANDED_PAGES) return true;
      const { data, error: refused } = await client.GET("/v1/assistant/conversations/{conversation_id}/turns", {
        params: { path: { conversation_id: next.id }, query: { limit: LANDED_PAGE, cursor } },
      });
      if (!data) throw refused;
      if (data.items.some((turn) => turn.message.role === "user")) return true;
      cursor = data.next_cursor ?? undefined;
      if (!cursor) break;
    }
    let after: string | undefined;
    for (let page = 0; page < LANDED_PAGES; page++) {
      const { data, error: refused } = await client.GET("/v1/runs/{run_id}/events", {
        params: { path: { run_id: next.run_id }, query: { limit: LANDED_PAGE, after } },
      });
      if (!data) throw refused;
      if (data.items.some((event) => event.type === "run.input.received")) return true;
      // A position the service no longer knows: the rest was not read, so nothing is known.
      if (after !== undefined && data.reset) throw uiError("ui.stream_interrupted");
      const last = data.items.at(-1);
      // Only an empty page is the end: a page may be cut short of its limit by size.
      if (last === undefined) return false;
      after = eventCursor(last);
    }
    return true;
  };

  const send = async (text: string): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setError(null);
    const at = Date.now();
    try {
      let next = opened;
      if (next === null) {
        const made = await client.POST("/v1/assistant/conversations", {
          body: target
            ? { mode: target.kind === "agent" ? "change_agent" : "change_workflow", target_id: target.id }
            : { mode: conversation.mode, ...(conversation.target_id ? { target_id: conversation.target_id } : {}) },
        });
        if (!made.data) throw made.error;
        next = made.data;
        setOpened(next);
      }
      if (!unsure || !(await landed(next))) {
        // The endpoint takes no idempotency key, so only a 4xx says for sure that nothing was queued.
        setUnsure(true);
        const sent = await client.POST("/v1/assistant/conversations/{conversation_id}/messages", {
          params: { path: { conversation_id: next.id } },
          body: { text },
        });
        if (!sent.data) {
          if (sent.response.status >= 400 && sent.response.status < 500) setUnsure(false);
          throw sent.error;
        }
      }
      rememberUnstored(next.id, text, 0, at);
      const path = conversationPath(next);
      if (path) navigate(path);
      return true;
    } catch (thrown) {
      setError(asErrorBody(thrown));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { send, busy, error };
}

function TryAgain({ retry: { conversation, text, target } }: { retry: Retry }) {
  const t = useT();
  const { send, busy, error } = useSendInNew(conversation, target);
  return (
    <>
      {error && <ApiErrorMessage error={error} />}
      <p className="text-sm text-fg-muted">{t("assistant_stopped.try_again_about")}</p>
      <Button className="w-fit" onClick={() => void send(text)} busy={busy} busyLabel={t("ds.busy.sending")}>
        {t(busy ? "assistant_stopped.trying" : "assistant_stopped.try_again")}
      </Button>
    </>
  );
}
