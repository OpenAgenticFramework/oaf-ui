// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agent builder** (Phase 3 Task 8c; design 7.3): the assistant builds an agent from a
 * description while the person watches, in the three panes the workflow builder shares (oaf-ui#101).
 *
 * - `/agents/build` (7.3 steps 1–2): pick a specialisation or none, and say what the agent should do.
 *   That opens a `build_agent` conversation and sends the description as its first message; a
 *   picked specialisation is named on the message's first line (oaf-ui#20 ruling 2), which is how
 *   the assistant learns it: `createAssistantConversation` takes only a mode and a target.
 * - `/agents/build/<conversation>` is the split view: `AssistantChat` on the left (still usable
 *   after the build: "make it more formal"), the live log next to it (`BuilderLog`: one line per
 *   `run.tool_call.completed` of the assistant's run), and the agent's own profile on the right half,
 *   filling in live (`AgentProfile` with `liveFill`), every field still editable by hand.
 * - **Which agent.** The conversation's `target_id` for `change_agent`; for a build, the agent the
 *   assistant's oldest `createAgent` change names in the undo log.
 * - **Test, run and publish wait for a person.** Requests appear as `ApprovalCard`s with the
 *   platform-rendered diff; the assistant never answers one. **A connection request pauses the
 *   build**: the right pane shows `ConnectionSetup` inline instead of the profile, then the request.
 * - **A hand edit is visible to the assistant on its next turn**: it is saved to the draft, and each
 *   assistant turn re-reads the agent first (M15 rule 4).
 */
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, Bot, Play, Rocket, TestTube } from "lucide-react";
import { Suspense, useEffect, useMemo, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { usePolledRun } from "../../api/poll";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { ReadErrorBoundary } from "../../ds/patterns/ErrorBoundary";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { BuilderModelLine } from "./BuilderModelLine";
import { SplitPanes } from "../../ds/patterns/SplitPanes";
import { useT } from "../../i18n";
import { useTranslation } from "react-i18next";
import { Link, navigate } from "../../shell/router";
import AgentProfile from "../m06/AgentProfile";
import { profileKey } from "../m06/profile";
import { connectionKindOf } from "../m09/connectionForm";
import { PENDING_KEY, type PendingAction } from "../m09/PendingActions";
import { AssistantChat } from "./AssistantChat";
import { ApprovalCard } from "./ApprovalCard";
import { BuilderLog, logLinesOf, showBuilderLog, type Change } from "./BuilderLog";
import InlineConnectionSetup from "./InlineConnectionSetup";
import { listAllChanges } from "./WorkflowBuilder";
import { modelFailureOf } from "./modelFailure";
import { useRunPendingActions } from "./runPendingActions";
import { AGENT_EDIT, ASSISTANT_CONVERSE, approvalRulesOf, rememberUnstored, turnsKey, type Conversation } from "./assistant";
import { ActWithoutAskingBanner } from "./actWithoutAsking";
import { BuildWithoutAskingStart, BuildWithoutAskingSwitch, switchOnBeforeFirstMessage } from "./buildWithoutAsking";
import { BusyPanel, useBusyState } from "./BusyPanel";
import { WaitingForYou } from "./WaitingForYou";
import { addCatalogue } from "../../i18n/lazy";
import builderWords from "../../i18n/lazy/builderWords.json";

// The builders' own words (OpenAgenticFramework#643): the log, the card and a change conversation.
addCatalogue(builderWords);

export const BUILD_AGENT_PATH = "/agents/build";
const NO_SPECIALISATION = "none";
const conversationKey = (id: string) => ["assistant", "conversation", id] as const;
const changesKey = (id: string) => ["assistant", "changes", id] as const;

/** `/agents/build`: a specialisation and a description, then the split view. */
export function AgentBuildStart() {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const actions = useMyActions();
  const mayBuild = actions.has(AGENT_EDIT) && actions.has(ASSISTANT_CONVERSE);
  const specialisations = useSuspenseQuery({
    queryKey: ["agents", "specialisations"],
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/agent-specialisations");
      if (!data) throw error;
      return data.items;
    },
  }).data;
  const lang = i18n.language === "es" ? "es" : "en";
  const [picked, setPicked] = useState(NO_SPECIALISATION);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [withoutAsking, setWithoutAsking] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const chosen = specialisations.find((s) => s.id === picked);

  const start = async () => {
    const sentence = text.trim();
    if (sentence === "" || busy) return;
    setBusy(true);
    setError(null);
    try {
      const opened = await client.POST("/v1/assistant/conversations", { body: { mode: "build_agent" } });
      if (!opened.data) throw opened.error;
      // The build's switch goes on before its first message, so that request already runs under it.
      if (withoutAsking) await switchOnBeforeFirstMessage(client, opened.data.id);
      const message = chosen ? `${t("assistant.agent_builder.specialisation_line", { name: chosen[lang].name })}\n${sentence}` : sentence;
      const sent = await client.POST("/v1/assistant/conversations/{conversation_id}/messages", {
        params: { path: { conversation_id: opened.data.id } },
        body: { text: message },
      });
      if (!sent.data) throw sent.error;
      // The chat shows it at once, though the engine stores it only when the turn ends (oaf-ui#123).
      rememberUnstored(opened.data.id, message, 0);
      navigate(`${BUILD_AGENT_PATH}/${encodeURIComponent(opened.data.id)}`);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page>
      <PageHeader title={t("assistant.agent_builder.start_title")} />
      <BuilderModelLine />
      <p className="text-sm text-fg-muted">{t("assistant.agent_builder.start_body")}</p>
      {error && <ApiErrorMessage error={error} />}
      {mayBuild ? (
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            void start();
          }}
        >
          <Field label={t("assistant.agent_builder.specialisation")} description={chosen ? chosen[lang].prompt : t("assistant.agent_builder.specialisation_hint")}>
            {(p) => (
              <Select value={picked} onValueChange={setPicked}>
                <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_SPECIALISATION}>{t("assistant.agent_builder.no_specialisation")}</SelectItem>
                  {specialisations.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s[lang].name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          <Field label={t("assistant.agent_builder.describe")}>{(p) => <Textarea {...p} value={text} onChange={(e) => setText(e.target.value)} maxLength={20_000} />}</Field>
          <div className="flex flex-wrap items-center gap-4">
            <Button type="submit" className="w-fit" disabled={busy || text.trim() === ""}>
              <Bot aria-hidden />
              {busy ? t("assistant.agent_builder.starting") : t("assistant.agent_builder.start")}
            </Button>
            <BuildWithoutAskingStart on={withoutAsking} onChange={setWithoutAsking} disabled={busy} />
          </div>
        </Form>
      ) : (
        <p className="text-sm text-fg-muted">{t("assistant.agent_builder.not_allowed")}</p>
      )}
    </Page>
  );
}

/** `/agents/build/<conversation>`: the split view. */
export default function AgentBuilder({ conversationId, pollMs, pendingPollMs }: { conversationId: string; pollMs?: number; pendingPollMs?: number }) {
  const t = useT();
  const client = useApi();
  const conversation = useQuery({
    queryKey: conversationKey(conversationId),
    retry: false,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/assistant/conversations/{conversation_id}", { params: { path: { conversation_id: conversationId } } });
      if (!data) throw error;
      return data;
    },
  });
  return (
    <Page>
      <Link href="/agents" className="inline-flex w-fit items-center gap-1.5 text-sm text-accent underline-offset-4 hover:underline">
        <ArrowLeft aria-hidden className="size-4" />
        {t("agents.page.back")}
      </Link>
      <PageHeader title={t("assistant.agent_builder.title")} />
      <BuilderModelLine />
      <ActWithoutAskingBanner />
      {conversation.isError ? (
        <ApiErrorMessage error={asErrorBody(conversation.error)} />
      ) : !conversation.data ? (
        <p className="text-sm text-fg-muted">{t("shell.loading")}</p>
      ) : (
        <Split key={conversation.data.id} conversation={conversation.data} pollMs={pollMs} pendingPollMs={pendingPollMs} />
      )}
    </Page>
  );
}

function Split({ conversation, pollMs, pendingPollMs }: { conversation: Conversation; pollMs?: number; pendingPollMs?: number }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const { events, error: runError, stopped } = usePolledRun(conversation.run_id, { intervalMs: pollMs });
  const lines = useMemo(() => logLinesOf(events), [events]);
  const approvalRules = useMemo(() => approvalRulesOf(events), [events]);
  const modelFailure = useMemo(() => modelFailureOf(events), [events]);
  const [undone, setUndone] = useState(0);
  // Undo's "Ask the assistant to change it": a message put in the chat's box, never sent for them.
  const [draft, setDraft] = useState<{ text: string; key: number } | undefined>(undefined);
  const ask = (text: string) => setDraft((d) => ({ text, key: (d?.key ?? 0) + 1 }));
  const moved = lines.length + undone;

  const changes = useQuery({
    queryKey: [...changesKey(conversation.id), moved],
    placeholderData: (previous) => previous,
    queryFn: () => listAllChanges(client, conversation.id),
  });
  // A request shows without a reload, though no tool call completed beside it (oaf-ui#112).
  const pending = useRunPendingActions(conversation.run_id, { events, moved, stopped, pollMs: pendingPollMs });
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: turnsKey(conversation.id) });
  }, [moved, queryClient, conversation.id]);

  const agentId = agentOf(conversation, changes.data ?? []);
  const agent = useQuery({
    queryKey: [...profileKey(agentId ?? ""), "builder", moved],
    enabled: agentId !== null,
    placeholderData: (previous) => previous,
    queryFn: async () => {
      const { data } = await client.GET("/v1/agents/{agent_id}", { params: { path: { agent_id: agentId! } } });
      return data ?? null;
    },
  }).data;
  const isStale = (action: PendingAction) =>
    agent != null && action.confirms?.target_kind === "agent" && action.confirms.target_id === agent.id && action.confirms.revision !== agent.revision;
  const askAgain = async () => {
    const { error } = await client.POST("/v1/assistant/conversations/{conversation_id}/messages", {
      params: { path: { conversation_id: conversation.id } },
      body: { text: t("assistant.agent_builder.ask_again_message") },
    });
    if (error) throw error;
    await queryClient.invalidateQueries({ queryKey: turnsKey(conversation.id) });
  };
  const answered = () => void queryClient.invalidateQueries({ queryKey: PENDING_KEY });
  const noModelWarning = (action: PendingAction) => (cardLacksModel(agent, action) ? t("agents.profile.no_model_warning") : undefined);

  const open = pending.data ?? [];
  const connection = open.find((a) => connectionKindOf(a) !== null);
  const requests = open.filter((a) => connectionKindOf(a) === null);
  const liveFill = useMemo(() => ({ reloadKey: moved }), [moved]);
  const done = agent != null && requests.length === 0 && !connection && lines.length > 0;
  // The agent's panel is held while the assistant works on it or a request waits for the person (#624).
  // Any open request, a connection's included (its setup replaces the panel, but the rule is one rule).
  const busy = useBusyState(conversation, open.length > 0);

  return (
    <SplitPanes
      labels={{ chat: t("assistant.agent_builder.pane_chat"), log: t("assistant.agent_builder.pane_log"), main: t("assistant.agent_builder.pane_main") }}
      waiting={{ count: open.length, label: t("builder_words.cards_waiting", { count: open.length }) }}
      chat={<AssistantChat conversation={conversation} draft={draft} onShowSteps={showBuilderLog} approvalRules={approvalRules} besideSend={<BuildWithoutAskingSwitch conversation={conversation} />} modelFailure={modelFailure} onNew={() => navigate(conversation.target_id ? `/agents/${encodeURIComponent(conversation.target_id)}` : BUILD_AGENT_PATH)} built={changes.data === undefined ? undefined : agentId === null ? null : { kind: "agent", id: agentId }} waitingForYou={open.length > 0 ? <WaitingForYou actions={connection ? [connection] : requests} /> : undefined} />}
      log={
        <>
          {runError && <ApiErrorMessage error={runError} />}
          {changes.isError && <ApiErrorMessage error={asErrorBody(changes.error)} />}
          <BuilderLog lines={lines} changes={changes.data ?? []} onUndone={() => setUndone((n) => n + 1)} onAsk={ask} approvalRules={approvalRules} />
        </>
      }
      main={
        <>
          {pending.isError && <ApiErrorMessage error={asErrorBody(pending.error)} />}
          {connection ? (
            <InlineConnectionSetup key={connection.id} action={connection} onAnswered={answered} />
          ) : (
            <>
              {requests.map((action) => (
                <ApprovalCard key={action.id} action={action} stale={isStale(action)} warning={noModelWarning(action)} onAskAgain={askAgain} onAnswered={answered} />
              ))}
              {done && <NextSteps agentId={agent.id} published={agent.state === "published"} />}
              {agentId ? (
                <BusyPanel state={busy}>
                  <ReadErrorBoundary>
                    <Suspense fallback={<p className="text-sm text-fg-muted">{t("shell.loading")}</p>}>
                      <AgentProfile key={agentId} agentId={agentId} liveFill={liveFill} />
                    </Suspense>
                  </ReadErrorBoundary>
                </BusyPanel>
              ) : (
                <p className="text-sm text-fg-muted">{t("assistant.agent_builder.no_agent_yet")}</p>
              )}
            </>
          )}
        </>
      }
    />
  );
}

/**
 * OpenAgenticFramework#573: a publish or test-run request for an agent with no model would be
 * refused, so its card says so before the person approves it.
 */
export function cardLacksModel(agent: { id: string; model?: unknown } | null | undefined, action: PendingAction): boolean {
  const confirms = action.confirms;
  return (
    agent != null &&
    !agent.model &&
    confirms?.target_kind === "agent" &&
    confirms.target_id === agent.id &&
    (confirms.operation_id === "publishAgent" || confirms.operation_id === "startAgentTestRun")
  );
}

/** When the build is done: **Test**, **Run** and **Publish**, each on the agent's own page. */
function NextSteps({ agentId, published }: { agentId: string; published: boolean }) {
  const t = useT();
  const base = `/agents/${encodeURIComponent(agentId)}`;
  return (
    <nav aria-label={t("assistant.agent_builder.next_steps")} className="flex flex-wrap gap-2">
      <Button asChild size="sm" variant="secondary">
        <Link href={base}>
          <TestTube aria-hidden />
          {t("assistant.agent_builder.test")}
        </Link>
      </Button>
      <Button asChild size="sm" variant="secondary">
        <Link href={base}>
          <Play aria-hidden />
          {t("assistant.agent_builder.run")}
        </Link>
      </Button>
      {!published && (
        <Button asChild size="sm">
          <Link href={base}>
            <Rocket aria-hidden />
            {t("assistant.agent_builder.publish")}
          </Link>
        </Button>
      )}
    </nav>
  );
}

/** The agent a conversation is about: its target, or the one its assistant created. */
export function agentOf(conversation: Pick<Conversation, "target_id" | "mode">, changes: readonly Change[]): string | null {
  if (conversation.mode === "change_agent" && conversation.target_id) return conversation.target_id;
  const created = [...changes].reverse().find((c) => c.operation_id === "createAgent" && c.target_kind === "agent" && c.state !== "undone");
  return created?.target_id ?? conversation.target_id ?? null;
}
