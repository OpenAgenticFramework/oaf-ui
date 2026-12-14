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
import { Badge } from "../../ds/patterns/Badge";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { agentBuilderPath, type Conversation } from "./assistant";

const PAGE = 100;
const HISTORY_TITLE_ID = "builder-history-title";
const MAX_PAGES = 3;
type AgentMode = "build_agent" | "change_agent";

type Client = ReturnType<typeof useApi>;

async function conversationsOf(client: Client, mode: AgentMode): Promise<Conversation[]> {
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

async function conversationsThatChanged(client: Client, agentId: string): Promise<Set<string>> {
  const ids = new Set<string>();
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await client.GET("/v1/assistant/changes", { params: { query: { target_id: agentId, limit: 200, cursor } } });
    if (!data) throw error;
    for (const change of data.items) ids.add(change.conversation_id);
    cursor = data.next_cursor ?? undefined;
    if (!cursor) break;
  }
  return ids;
}

/** The conversations about `agentId` (any `build_agent` one without it), newest first. */
export async function builderHistory(client: Client, agentId: string | null): Promise<Conversation[]> {
  if (agentId === null) return conversationsOf(client, "build_agent");
  const [changed, builds, changes] = await Promise.all([conversationsThatChanged(client, agentId), conversationsOf(client, "build_agent"), conversationsOf(client, "change_agent")]);
  return [...builds, ...changes]
    .filter((c) => changed.has(c.id) || (c.mode === "change_agent" && c.target_id === agentId))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function BuilderHistory({ agentId, current }: { agentId: string | null; current: string }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const history = useQuery({ queryKey: ["assistant", "builder-history", agentId], queryFn: () => builderHistory(client, agentId), retry: false });
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  const items = history.data ?? [];
  return (
    <section aria-labelledby={HISTORY_TITLE_ID} data-testid="builder-history" className="grid content-start gap-3">
      <h2 id={HISTORY_TITLE_ID} className="text-base font-semibold text-fg">
        {t("builder_canvas.history_title")}
      </h2>
      <p className="text-sm text-fg-muted">{t(agentId ? "builder_canvas.history_body_agent" : "builder_canvas.history_body_any")}</p>
      {history.isError && <ApiErrorMessage error={asErrorBody(history.error)} />}
      {history.isPending && (
        <p role="status" className="text-sm text-fg-muted">
          {t("shell.loading")}
        </p>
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
                    {t(`builder_canvas.history_mode_${c.mode === "change_agent" ? "change_agent" : "build_agent"}`)} · {t(c.state === "open" ? "builder_canvas.history_open_state" : "builder_canvas.history_closed_state")}
                  </span>
                </span>
                {here ? (
                  <Badge>{t("builder_canvas.history_current")}</Badge>
                ) : (
                  <Button asChild size="sm" variant="secondary">
                    <Link href={agentBuilderPath(c.id)} aria-label={t("builder_canvas.history_open_label", { date: when })}>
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
