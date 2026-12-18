// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What each role can do** (OpenAgenticFramework#153), at the foot of Settings → People.
 *
 * Every tick is read from `listRoles`, the same list the server checks a call against, so the table
 * cannot drift from what is enforced. What is written here is only the plain words: one row for the
 * actions a person would think of as one thing, and a row is ticked when the role holds all of them.
 */
import { useQuery } from "@tanstack/react-query";
import { Check, Minus } from "lucide-react";
import { ROLES_KEY, useApi } from "../../api/react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/roles.json";
import { mayInvite } from "./mayInvite";

addCatalogue(words);

const ORDER = ["viewer", "operator", "builder", "admin", "owner"] as const;

/** A row's actions as the server names them, or the rule itself where no action carries it. */
export const ROLE_ROWS: readonly [row: string, needs: readonly string[] | ((role: string) => boolean)][] = [
  ["see", ["agent.read", "workflow.read"]],
  ["assistant", ["assistant.converse"]],
  ["run", ["agent.run", "thread.append"]],
  // M09: answering a waiting action in the app is admitted by the permission that starts a run.
  ["approve", ["agent.run"]],
  ["test_trigger", ["trigger.test"]],
  ["edit", ["agent.edit", "workflow.edit"]],
  ["publish", ["agent.publish", "agent.stop", "workflow.publish"]],
  ["trigger", ["trigger.edit"]],
  ["connections", ["connection.read", "connection.manage", "connection.use"]],
  // The one-time link of a chat or email approval asks more than the app does.
  ["approve_link", ["pending_action.answer"]],
  ["providers", ["provider.manage"]],
  ["secrets", ["secret.read", "secret.create", "secret.delete"]],
  ["usage", ["usage.read", "alert.read", "audit.read"]],
  // Members are M01's own rule, admin and up, and not an action in the list.
  ["people", mayInvite],
  ["delete", ["tenancy.export", "tenancy.delete"]],
];

/** The server's list, and whether a role may do a row of it. */
function useRoles() {
  const client = useApi();
  const roles = useQuery({
    queryKey: ROLES_KEY,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/roles");
      if (!data) throw error;
      return data;
    },
  });
  const held = new Map(roles.data?.map((r) => [r.role as string, new Set(r.actions)]));
  const can = (role: string, needs: (typeof ROLE_ROWS)[number][1]) =>
    typeof needs === "function" ? needs(role) : needs.every((action) => held.get(role)?.has(action));
  return { roles, can };
}

/** One role in two lists: what it can do, and what it cannot. */
export function RoleAbilities({ role }: { role: string }) {
  const t = useT();
  const { roles, can } = useRoles();
  if (roles.isPending) return <p className="text-sm text-fg-muted">{t("shell.loading")}</p>;
  if (!roles.data) return <p className="text-sm text-danger">{t("roles.failed")}</p>;
  const list = (yes: boolean) => {
    const rows = ROLE_ROWS.filter(([, needs]) => can(role, needs) === yes);
    const Mark = yes ? Check : Minus;
    const title = t(yes ? "roles.can_list" : "roles.cannot_list");
    return (
      <section aria-label={title} className="grid content-start gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {!yes && rows.length === 0 && <p className="text-sm text-fg-muted">{t("roles.nothing")}</p>}
        <ul className="grid gap-stack-sm text-sm">
          {rows.map(([row]) => (
            <li key={row} className={yes ? "flex gap-2 text-fg" : "flex gap-2 text-fg-muted"}>
              <Mark aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
              {t(`roles.row.${row}`)}
            </li>
          ))}
        </ul>
      </section>
    );
  };
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {list(true)}
      {list(false)}
    </div>
  );
}

export default function RolesTable() {
  const t = useT();
  const { roles, can } = useRoles();

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-surface p-4" aria-labelledby="people-roles">
      <h2 id="people-roles" className="text-base font-semibold">
        {t("roles.title")}
      </h2>
      <p className="text-sm text-fg-muted">{t("roles.intro")}</p>
      {roles.isPending && <p className="text-sm text-fg-muted">{t("shell.loading")}</p>}
      {roles.isError && <p className="text-sm text-danger">{t("roles.failed")}</p>}
      {roles.data && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t("roles.can")}</TableHead>
              {ORDER.map((role) => (
                <TableHead key={role} scope="col" className="text-center">
                  {t(`settings.people.role_${role}`)}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {ROLE_ROWS.map(([row, needs]) => (
              <TableRow key={row}>
                <TableHead scope="row" className="font-normal text-fg">
                  {t(`roles.row.${row}`)}
                </TableHead>
                {ORDER.map((role) => {
                  const yes = can(role, needs);
                  const Mark = yes ? Check : Minus;
                  return (
                    <TableCell key={role} className="text-center">
                      <Mark aria-hidden className={yes ? "mx-auto h-4 w-4 text-fg" : "mx-auto h-4 w-4 text-fg-muted"} />
                      <span className="sr-only">{t(yes ? "roles.yes" : "roles.no")}</span>
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <p className="text-sm text-fg-muted">{t("roles.server")}</p>
    </section>
  );
}
