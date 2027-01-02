// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Secrets and connections it may use** (OpenAgenticFramework#671 slice 1c, M05 *Screens*): on an
 * agent's and a workflow's page, the connections assigned to it or named by its draft or live version
 * (`listTargetConnections`), each with whether it may use it:
 *
 * - a restricted secret it is assigned: **Allowed**;
 * - a restricted secret it names and is not assigned: **Not allowed**, which is what a run, a test or a
 *   publish of it will be refused with until someone who may assign it does so on the secret's page;
 * - an unrestricted connection: usable by any agent or workflow, as before.
 *
 * Each name links to the secret's page, where who may use it is changed. Connections the viewer may not
 * read are not listed (the service leaves them out). `named` is what the draft names now, so the list is
 * read again when a step or the agent's connections change.
 */
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, Users } from "lucide-react";
import { useApi } from "../../api/react";
import { Badge } from "../../ds/patterns/Badge";
import { Loading } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/connectionUsers.json";
import connectionsScreenWords from "../../i18n/lazy/connectionsScreen.json";
import { Link } from "../../shell/router";
import { ReadFailed } from "./parts";
import { connectionPage, PAGE, readAll, TARGET_CONNECTIONS_KEY, type TargetKind } from "./data";

addCatalogue(words);
addCatalogue(connectionsScreenWords);

export function TargetConnections({ kind, id, named = [] }: { kind: TargetKind; id: string; named?: readonly string[] }) {
  const t = useT();
  const client = useApi();
  const word = t(`target_connections.kind_${kind}`);
  const list = useQuery({
    queryKey: [...TARGET_CONNECTIONS_KEY, kind, id, [...named].sort().join(",")],
    queryFn: () => readAll((cursor) => client.GET("/v1/connection-assignments", { params: { query: { target_kind: kind, target_id: id, limit: PAGE, cursor } } })),
  });
  const titleId = `target-connections-${kind}-${id}`;
  return (
    <section aria-labelledby={titleId} className="grid gap-3 rounded-lg border border-border bg-surface p-4">
      <h3 id={titleId} className="text-base font-semibold text-fg">
        {t("target_connections.title")}
      </h3>
      <p className="text-sm text-fg-muted">{t("target_connections.body", { kind: word })}</p>
      {list.isPending && <Loading />}
      {list.isError && <ReadFailed text={t("target_connections.loading_failed", { kind: word })} onRetry={() => void list.refetch()} />}
      {list.data && list.data.length === 0 && <p className="text-sm text-fg-muted">{t("target_connections.empty", { kind: word })}</p>}
      {list.data && list.data.length > 0 && (
        <ul className="grid gap-1">
          {list.data.map((row) => (
            <li key={row.connection.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-2 py-1 text-sm">
              <span className="min-w-0 wrap-anywhere">
                <Link href={connectionPage(row.connection.id)} className="text-accent underline-offset-4 hover:underline" aria-label={t("target_connections.open", { name: row.connection.name })}>
                  {row.connection.name}
                </Link>
                <span className="text-fg-muted"> · {t(`connections.kind.${row.connection.kind}`, { defaultValue: row.connection.kind })}</span>
              </span>
              {!row.restricted ? (
                <Badge tone="neutral" icon={Users}>
                  {t("target_connections.unrestricted")}
                </Badge>
              ) : row.assigned ? (
                <Badge tone="ok" icon={CircleCheck}>
                  {t("target_connections.restricted_assigned")}
                </Badge>
              ) : (
                <Badge tone="danger" icon={CircleAlert}>
                  {t("target_connections.restricted_not_assigned")}
                </Badge>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
