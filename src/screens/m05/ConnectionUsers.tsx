// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Who may use this** (OpenAgenticFramework#671 slice 1c, M05 *Screens*): on a secret's page, the agents
 * and workflows it is assigned to, with Add and Remove for the people who may assign it.
 *
 * - A **restricted** connection (`assignment_required`: an API key or bearer token added from release 2)
 *   is usable only by what is listed here (`listConnectionAssignments`). Add is `assignConnection`, Remove
 *   `unassignConnection`; both are offered when the service says this viewer may assign (`may_assign`:
 *   its creator or a workspace admin, signed in). A refusal is said beside the block, in the service's
 *   own words.
 * - Anyone else who may see the secret sees the list and who may change it. A secret added with an API
 *   key has the key for creator, so only an admin may (owner decision, 2 Dec 2026), and the line says so.
 * - An **unrestricted** connection (every other kind, and every connection from before) needs no
 *   assignment, and the block says that instead of offering one.
 *
 * Names come from the agents and workflows lists. An agent the viewer cannot list keeps its robot and
 * "An agent you can't see", never its id (TOKENS.md "Agent avatars"); a workflow the viewer cannot list is
 * shown by its id. While the lists are read, such a name is left empty.
 * No secret value is read or shown here.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { AgentRobotAvatar } from "../../ds/avatar";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { LOADING_DELAY_MS, Loading } from "../../ds/patterns/Loading";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/connectionUsers.json";
import { ConnectionError } from "./ConnectionError";
import { BlockedNote, ReadFailed, ResultLine, When } from "./parts";
import { CONNECTIONS_KEY, PAGE, readAll, TARGET_CONNECTIONS_KEY, type Connection, type TargetKind } from "./data";

addCatalogue(words);

export interface TargetRef {
  target_kind: TargetKind;
  target_id: string;
}

export const ASSIGNMENTS_KEY = (connectionId: string) => [...CONNECTIONS_KEY, connectionId, "assignments"] as const;
const TARGET_NAMES_KEY = ["m05", "assignment-target-names"] as const;

/** A connection made with an API key: its creator is the key (`key_…`), never a person. */
export function madeWithKey(connection: Pick<Connection, "created_by">): boolean {
  return connection.created_by.startsWith("key_");
}

/** Every agent and workflow the viewer can list, by `kind:id`, for names, agents' robots and pictures and the Add choice. */
function useTargetNames() {
  const client = useApi();
  return useQuery({
    queryKey: TARGET_NAMES_KEY,
    queryFn: async () => {
      const [agents, workflows] = await Promise.all([
        readAll((cursor) => client.GET("/v1/agents", { params: { query: { limit: PAGE, cursor } } })),
        readAll((cursor) => client.GET("/v1/workflows", { params: { query: { limit: PAGE, cursor } } })),
      ]);
      const names = new Map<string, { kind: TargetKind; id: string; name: string; robotSeed?: string | null; pictureFileId?: string | null }>();
      for (const a of agents) names.set(`agent:${a.id}`, { kind: "agent", id: a.id, name: a.name, robotSeed: a.avatar_seed ?? null, pictureFileId: a.avatar_file_id ?? null });
      for (const w of workflows) names.set(`workflow:${w.id}`, { kind: "workflow", id: w.id, name: w.name });
      return names;
    },
  });
}

const USERS_FRAME = "grid gap-2 border-t border-border pt-3";

function UsersHeading({ level }: { level: 2 | 3 }) {
  const t = useT();
  const H = level === 2 ? "h2" : "h3";
  return (
    <H id="connection-users-title" className={level === 2 ? "text-base font-semibold text-fg" : "text-sm font-semibold text-fg"}>
      {t("connection_users.title")}
    </H>
  );
}

/**
 * `headingLevel` and `className` fit it to where it sits: a block under a dialog's heading (3, the
 * default) or a card of its own on the connection's page (2).
 */
export function ConnectionUsers({ connection, headingLevel = 3, className = USERS_FRAME }: { connection: Connection; headingLevel?: 2 | 3; className?: string }) {
  const t = useT();
  if (!connection.assignment_required) {
    return (
      <section className={className} aria-labelledby="connection-users-title">
        <UsersHeading level={headingLevel} />
        <p className="text-sm text-fg-muted">{t("connection_users.unrestricted")}</p>
      </section>
    );
  }
  return <Restricted connection={connection} headingLevel={headingLevel} className={className} />;
}

function Restricted({ connection, headingLevel, className }: { connection: Connection; headingLevel: 2 | 3; className: string }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const key = ASSIGNMENTS_KEY(connection.id);
  const assignments = useQuery({
    queryKey: key,
    queryFn: () =>
      readAll((cursor) =>
        client.GET("/v1/connections/{connection_id}/assignments", { params: { path: { connection_id: connection.id }, query: { limit: PAGE, cursor } } }),
      ),
  });
  const names = useTargetNames();
  const [choice, setChoice] = useState("");
  /** The change under way: an assignment added (`PUT`) or taken away (`DELETE`); `false` while idle. */
  const [doing, setBusy] = useState<false | "PUT" | "DELETE">(false);
  const busy = doing !== false;
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const may = connection.may_assign === true;

  const kindWord = (kind: TargetKind) => t(`connection_users.kind_${kind}`);
  const nameOf = (target: TargetRef) => {
    const listed = names.data?.get(`${target.target_kind}:${target.target_id}`)?.name;
    if (listed !== undefined) return listed;
    if (names.isPending) return "";
    if (target.target_kind === "agent") return t("runs.trace.agent_unnamed");
    return t("connection_users.unknown_target", { kind: kindWord(target.target_kind), id: target.target_id });
  };
  const assigned = new Set((assignments.data ?? []).map((a) => `${a.target_kind}:${a.target_id}`));
  const offered = [...(names.data?.values() ?? [])].filter((n) => !assigned.has(`${n.kind}:${n.id}`));

  const change = async (method: "PUT" | "DELETE", target: TargetRef) => {
    setBusy(method);
    setError(null);
    setNotice("");
    const path = { connection_id: connection.id, target_kind: target.target_kind, target_id: target.target_id };
    try {
      if (method === "PUT") {
        const { data, error: refused } = await client.PUT("/v1/connections/{connection_id}/assignments/{target_kind}/{target_id}", { params: { path } });
        if (!data) throw refused;
        setChoice("");
      } else {
        const { response, error: refused } = await client.DELETE("/v1/connections/{connection_id}/assignments/{target_kind}/{target_id}", { params: { path } });
        if (!response.ok) throw refused;
      }
      await queryClient.invalidateQueries({ queryKey: key });
      await queryClient.invalidateQueries({ queryKey: TARGET_CONNECTIONS_KEY });
      setNotice(t(method === "PUT" ? "connection_users.added" : "connection_users.removed", { name: nameOf(target), secret: connection.name }));
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  const add = () => {
    const picked = names.data?.get(choice);
    if (picked) void change("PUT", { target_kind: picked.kind, target_id: picked.id });
  };

  return (
    <section className={className} aria-labelledby="connection-users-title">
      <UsersHeading level={headingLevel} />
      <p className="text-sm text-fg-muted">{t("connection_users.body")}</p>
      {!may && <BlockedNote>{t(madeWithKey(connection) ? "connection_users.only_admin" : "connection_users.only_owner")}</BlockedNote>}
      {assignments.isPending && <Loading delayMs={LOADING_DELAY_MS} />}
      {assignments.isError && <ReadFailed text={t("connection_users.loading_failed")} onRetry={() => void assignments.refetch()} />}
      {/* The service leaves out the agents and workflows this viewer may not read, and says nothing
          of how many: so the screen never claims the secret is used by nothing. */}
      {assignments.data && assignments.data.length === 0 && <p className="text-sm text-fg-muted">{t("connection_users.empty")}</p>}
      {assignments.data && <p className="text-xs text-fg-muted">{t("connection_users.only_visible")}</p>}
      {assignments.data && assignments.data.length > 0 && (
        <ul className="grid gap-1" aria-label={t("connection_users.list")}>
          {assignments.data.map((a) => {
            const name = nameOf(a);
            const agent = a.target_kind === "agent" ? names.data?.get(`agent:${a.target_id}`) : undefined;
            return (
              <li key={`${a.target_kind}:${a.target_id}`} className="flex items-center gap-2 rounded-md border border-border px-2 py-1 text-sm">
                {/* An agent is named after its own avatar (TOKENS.md "Agent avatars"); the empty tile while the list is read, the lookup's robot for one the viewer cannot list. */}
                {a.target_kind === "agent" && <AgentRobotAvatar agentId={a.target_id} robotSeed={agent?.robotSeed} pictureFileId={agent?.pictureFileId} pending={names.isPending} size={20} />}
                <div className="mr-auto grid">
                  <span className="text-fg">
                    <span className="text-fg-muted">{kindWord(a.target_kind)} · </span>
                    {name}
                  </span>
                  <span className="text-xs text-fg-muted">
                    {t("connection_users.assigned")} <When at={a.assigned_at} />
                    {" · "}
                    {a.first_used_at ? (
                      <>
                        {t("connection_users.first_used")} <When at={a.first_used_at} />
                      </>
                    ) : (
                      t("connection_users.not_used")
                    )}
                  </span>
                </div>
                {may && (
                  <Button variant="ghost" size="icon" disabled={busy} aria-label={t("connection_users.remove", { name })} onClick={() => void change("DELETE", a)}>
                    <X aria-hidden />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {may && names.isError && <ReadFailed text={t("connection_users.names_failed")} onRetry={() => void names.refetch()} />}
      {may && names.data && (offered.length === 0 ? (
        <p className="text-sm text-fg-muted">{t("connection_users.none_left")}</p>
      ) : (
        <Form
          className="grid-cols-[1fr_auto] items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && assignments.isSuccess) add();
          }}
        >
          <Field label={t("connection_users.add_label")}>
            {(p) => (
              <Select value={choice} onValueChange={setChoice}>
                <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]}>
                  <SelectValue placeholder={t("connection_users.add_placeholder")} />
                </SelectTrigger>
                <SelectContent>
                  {offered.map((n) => (
                    <SelectItem key={`${n.kind}:${n.id}`} value={`${n.kind}:${n.id}`} textValue={t("connection_users.add_option", { kind: kindWord(n.kind), name: n.name })}>
                      <span className="flex items-center gap-2">
                        {n.kind === "agent" && <AgentRobotAvatar agentId={n.id} robotSeed={n.robotSeed} pictureFileId={n.pictureFileId} size={20} />}
                        {t("connection_users.add_option", { kind: kindWord(n.kind), name: n.name })}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          {/* Not before the list is read: the picker leaves out what is assigned, and cannot know yet. */}
          <Button type="submit" variant="secondary" disabled={doing === "DELETE" || (!busy && (choice === "" || !assignments.isSuccess))} busy={doing === "PUT"} busyLabel={t("ds.busy.saving")}>
            <Plus aria-hidden />
            {t("connection_users.add")}
          </Button>
        </Form>
      ))}
      <ResultLine text={notice} />
      {error && <ConnectionError error={error} />}
    </section>
  );
}
