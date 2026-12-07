// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **HTTP connection** (OpenAgenticFramework#754, M05 *Screens*): on an agent's AI & Tools tab, the
 * connection its `http.get` and `http.request` call a path through.
 *
 * Measured on a real install: a restricted secret assigned to an agent was listed as **Allowed**
 * under *Secrets and connections it may use*, and nothing could make it the agent's connection, so
 * the agent's test failed `broker.destination_not_bound`. Assigning says the agent **may** use a
 * secret; this control says which connection its HTTP tools **do** use.
 *
 * Offered (`httpChoices`): every connection of an HTTP kind the person can see that is unrestricted,
 * and a restricted one only once it is assigned to this agent, so the choice is one a test or a
 * publish will not refuse with `connection.not_assigned`. A bound one that is no longer offered (its
 * assignment was removed) stays visible, named as not allowed, so it can be seen and cleared. The
 * choice replaces only the HTTP connection in the draft's `connections` (`withHttpConnection`).
 */
import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Field } from "../../ds/components/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/connectionUsers.json";
import { connectionsQuery, PAGE, readAll, TARGET_CONNECTIONS_KEY } from "../m05/data";
import { boundHttpConnection, hiddenBound, httpChoices, withHttpConnection } from "./httpConnection";

addCatalogue(words);

/** The value the Select carries for "no HTTP connection", since an empty string is not an item. */
const NONE = "__none__";

export function HttpConnectionSetting({
  agentId,
  connections: bound,
  editable,
  onChange,
}: {
  agentId: string;
  /** The draft's `connections` as the form holds them. */
  connections: readonly string[];
  editable: boolean;
  onChange(next: string[]): void;
}) {
  const t = useT();
  const id = useId();
  const client = useApi();
  const all = useQuery(connectionsQuery(client));
  // Under the target-connections key, so an assignment made on a secret's page reaches it too.
  const targets = useQuery({
    queryKey: [...TARGET_CONNECTIONS_KEY, "agent", agentId, "http"],
    queryFn: () => readAll((cursor) => client.GET("/v1/connection-assignments", { params: { query: { target_kind: "agent", target_id: agentId, limit: PAGE, cursor } } })),
  });
  const known = all.data ?? [];
  const offered = httpChoices(known, targets.data);
  const current = boundHttpConnection(bound, known);
  const currentRow = current === null ? undefined : known.find((c) => c.id === current);
  // Named "not allowed" only once the assignments were read: while they load, or when they could
  // not be read, an assigned connection would be called not allowed.
  const stale = targets.isSuccess && currentRow !== undefined && !offered.some((c) => c.id === currentRow.id);
  const hidden = all.isSuccess ? hiddenBound(bound, known) : [];
  const titleId = `${id}-http`;

  // **"No HTTP connection" is said only when it is known.** While a read is in flight, when one
  // failed, or when the draft binds a connection this person cannot read, the state is unknown:
  // the section says which, and offers no choice that could write past it.
  const failed = all.isError || targets.isError;
  const state = failed ? "failed" : !all.isSuccess || !targets.isSuccess ? "loading" : hidden.length > 0 ? "hidden" : "known";
  const retry = () => {
    if (all.isError) void all.refetch();
    if (targets.isError) void targets.refetch();
  };

  return (
    <section aria-labelledby={titleId} className="grid gap-3 rounded-lg border border-border bg-surface p-4">
      <h2 id={titleId} className="text-base font-semibold">
        {t("agent_http_connection.title")}
      </h2>
      <p className="text-sm text-fg-muted">{t("agent_http_connection.body")}</p>
      {state === "loading" && (
        <p role="status" className="text-sm text-fg-muted">
          {t("agent_http_connection.loading")}
        </p>
      )}
      {state === "failed" && (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-danger">{t("agent_http_connection.loading_failed")}</p>
          <Button variant="secondary" size="sm" onClick={retry}>
            {t("agent_http_connection.retry")}
          </Button>
        </div>
      )}
      {state === "hidden" && <p className="text-sm text-fg-muted">{t(editable ? "agent_http_connection.hidden" : "agent_http_connection.hidden_shown")}</p>}
      {state === "known" && !editable && (
        <p className="text-sm">
          {currentRow ? t("agent_http_connection.shown", { name: currentRow.name }) : t("agent_http_connection.shown_none")}
        </p>
      )}
      {state === "known" && editable && (
        <>
          <p className="text-sm text-fg-muted">{t("agent_http_connection.restricted_hint")}</p>
          {offered.length === 0 && !currentRow && <p className="text-sm text-fg-muted">{t("agent_http_connection.empty")}</p>}
          <div className="grid gap-3 sm:max-w-md">
            <Field label={t("agent_http_connection.label")}>
              {(p) => (
                <Select value={current ?? NONE} onValueChange={(next) => onChange(withHttpConnection(bound, next === NONE ? null : next, known))}>
                  <SelectTrigger id={p.id}>
                    <SelectValue placeholder={t("ds.select.placeholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>{t("agent_http_connection.none")}</SelectItem>
                    {offered.map((connection) => (
                      <SelectItem key={connection.id} value={connection.id}>
                        {connection.name}
                      </SelectItem>
                    ))}
                    {stale && currentRow && (
                      <SelectItem value={currentRow.id}>{t("agent_http_connection.not_allowed_option", { name: currentRow.name })}</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              )}
            </Field>
          </div>
        </>
      )}
    </section>
  );
}
