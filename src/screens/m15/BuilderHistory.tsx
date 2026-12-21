// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The builder's History** (redesign slice C4b; oaf-ui#101): the person's earlier conversations with the
 * assistant about the agent on screen, the History tab of the builder's panel. It was a modal from ⋯, which
 * decision 20 rules out: a list of conversations reads best beside the diagram. Read-only: a row only opens
 * its conversation, which is where it can be read and gone on from (a closed one offers its box in a new
 * conversation, #53).
 *
 * **What the API offers.** There is no "conversations of this agent" read, so it is put together from two
 * that exist: the changes the assistant made to the agent (`listAssistantChanges` with `target_id`, whose
 * rows name their conversation) and the person's own `build_agent` and `change_agent` conversations
 * (`listAssistantConversations`, newest first): a conversation is the agent's when it changed it or is a
 * change conversation about it. Before the build has made an agent, the list is the person's
 * `build_agent` conversations. Both reads are bounded: the newest pages are enough to find the way back.
 */
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Loading } from "../../ds/patterns/Loading";
import { Badge } from "../../ds/patterns/Badge";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { agentBuilderPath, BUILD_WORKFLOW_PATH, type Conversation } from "./assistant";

const PAGE = 100;
const HISTORY_TITLE_ID = "builder-history-title";
const MAX_PAGES = 3;
type Kind = "agent" | "workflow";
type Mode = "build_agent" | "change_agent" | "build_workflow" | "change_workflow";

type Client = ReturnType<typeof useApi>;

async function conversationsOf(client: Client, mode: Mode): Promise<Conversation[]> {
  const out: Conversation[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await client.GET("/v1/assistant/conversations", { params: { query: { mode, limit: PAGE, cursor } } });
    if (!data) throw error;
    out.push(...data.items);
    cursor = data.next_cursor ?? undefined;
    if (!cursor) break;
  }
  return out;
}

async function conversationsThatChanged(client: Client, targetId: string): Promise<Set<string>> {
  const ids = new Set<string>();
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await client.GET("/v1/assistant/changes", { params: { query: { target_id: targetId, limit: 200, cursor } } });
    if (!data) throw error;
    for (const change of data.items) ids.add(change.conversation_id);
    cursor = data.next_cursor ?? undefined;
    if (!cursor) break;
  }
  return ids;
}

/**
 * The conversations about `targetId` (any build conversation of that kind without it), newest first. The
 * workflow builder's History (#120) reads the same way, with `build_workflow` and `change_workflow`.
 */
export async function builderHistory(client: Client, targetId: string | null, kind: Kind = "agent"): Promise<Conversation[]> {
  const build: Mode = kind === "agent" ? "build_agent" : "build_workflow";
  const change: Mode = kind === "agent" ? "change_agent" : "change_workflow";
  if (targetId === null) return conversationsOf(client, build);
  const [changed, builds, changes] = await Promise.all([conversationsThatChanged(client, targetId), conversationsOf(client, build), conversationsOf(client, change)]);
  return [...builds, ...changes]
    .filter((c) => changed.has(c.id) || (c.mode === change && c.target_id === targetId))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** `agentId`: the agent's, or with `kind="workflow"`, the workflow's id (null before the build made one). */
export function BuilderHistory({ agentId, current, kind = "agent" }: { agentId: string | null; current: string; kind?: Kind }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const history = useQuery({ queryKey: ["assistant", "builder-history", kind, agentId], queryFn: () => builderHistory(client, agentId, kind), retry: false });
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  const items = history.data ?? [];
  return (
    <section aria-labelledby={HISTORY_TITLE_ID} data-testid="builder-history" className="grid content-start gap-3">
      <h2 id={HISTORY_TITLE_ID} className="text-base font-semibold text-fg">
        {t("builder_canvas.history_title")}
      </h2>
      <p className="text-sm text-fg-muted">
        {kind === "workflow"
          ? t(agentId ? "workflow_builder_canvas.history_body_workflow" : "workflow_builder_canvas.history_body_any")
          : t(agentId ? "builder_canvas.history_body_agent" : "builder_canvas.history_body_any")}
      </p>
      {history.isError && <ApiErrorMessage error={asErrorBody(history.error)} />}
      {history.isPending && (
        <Loading onRetry={() => void history.refetch()} />
      )}
      {items.length > 0 && (
        <ol aria-label={t("builder_canvas.history_list")} className="grid gap-1">
          {items.map((c) => {
            const when = date.format(new Date(c.created_at));
            const here = c.id === current;
            return (
              <li
                key={c.id}
                data-testid="builder-history-row"
                data-conversation={c.id}
                aria-current={here ? "true" : undefined}
                className="flex flex-wrap items-center gap-2 rounded-md border border-border px-3 py-2 text-sm"
              >
                <span className="min-w-0 flex-1">
                  <time dateTime={c.created_at} className="text-fg">
                    {when}
                  </time>
                  <span className="block text-xs text-fg-muted">
                    {t(`builder_canvas.history_mode_${c.mode.startsWith("change_") ? "change_agent" : "build_agent"}`)} · {t(c.state === "open" ? "builder_canvas.history_open_state" : "builder_canvas.history_closed_state")}
                  </span>
                </span>
                {here ? (
                  <Badge>{t("builder_canvas.history_current")}</Badge>
                ) : (
                  <Button asChild size="sm" variant="secondary">
                    <Link href={kind === "workflow" ? `${BUILD_WORKFLOW_PATH}/${encodeURIComponent(c.id)}` : agentBuilderPath(c.id)} aria-label={t("builder_canvas.history_open_label", { date: when })}>
                      {t("builder_canvas.history_open")}
                    </Link>
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {/* Said under the list, which may hold only this conversation. */}
      {history.isSuccess && (items.length === 0 || (items.length === 1 && items[0].id === current)) && <p className="text-sm text-fg-muted">{t("builder_canvas.history_empty")}</p>}
    </section>
  );
}
