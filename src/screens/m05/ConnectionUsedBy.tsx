// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What uses a connection** (oaf-ui#138, mockup V4): the agents and workflows whose draft or live
 * version names it, as `getConnection`'s `used_by` answers them, oldest first.
 *
 * - Only the ones the person may read are named, each a link to its page. The others in the workspace
 *   are a count ("+2 you cannot see"), with no name, as the service gives them.
 * - `used_by` is `null` when the service could not read them: that is said as such, never as "nothing
 *   uses it", so a removal is not taken lightly on a read that failed.
 *
 * Each agent is named after its own avatar (TOKENS.md "Agent avatars"). `used_by` carries only the id
 * and the name, so the uploaded picture comes from the agent directory (`AgentAvatarById`); the robot
 * from the id is already the agent's face while that list is read or when it has no picture.
 *
 * The page shows it as its own block; the removal's confirm says the same in one short list
 * (`UsedByImpact`), with names and no links (a confirm leads nowhere else, decision 20).
 */
import { LoaderCircle, TriangleAlert, Workflow } from "lucide-react";
import type { ReactNode } from "react";
import { AgentAvatarById } from "../../ds/avatar";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import type { Connection } from "./data";

export type ConnectionUsage = NonNullable<Connection["used_by"]>;

const LINK = "text-accent underline-offset-4 hover:underline wrap-anywhere";

/** How many agents and workflows use it in all, the hidden ones counted. */
export function usageCount(usage: ConnectionUsage): number {
  return usage.agents.length + usage.workflows.length + usage.hidden;
}

/** The page's block body: two short lists with links, the hidden count, or why there is none. */
export function UsedByList({ usage }: { usage: Connection["used_by"] }) {
  const t = useT();
  if (usage == null) return <p className="text-sm text-fg-muted">{t("connection_page.used_by_unknown")}</p>;
  if (usageCount(usage) === 0) return <p className="text-sm text-fg-muted">{t("connection_page.used_by_none")}</p>;
  return (
    <div className="grid gap-3 text-sm" data-testid="connection-used-by">
      {usage.agents.length > 0 && (
        <Group label={t("connection_page.used_by_agents")}>
          {usage.agents.map((agent) => (
            <li key={agent.id} className="flex items-center gap-inline-sm">
              <AgentAvatarById agentId={agent.id} size={20} />
              <Link href={`/agents/${encodeURIComponent(agent.id)}`} className={LINK}>
                {agent.name}
              </Link>
            </li>
          ))}
        </Group>
      )}
      {usage.workflows.length > 0 && (
        <Group label={t("connection_page.used_by_workflows")} icon={<Workflow aria-hidden className="size-4 shrink-0 text-fg-muted" />}>
          {usage.workflows.map((flow) => (
            <li key={flow.id}>
              <Link href={`/workflows/${encodeURIComponent(flow.id)}`} className={LINK}>
                {flow.name}
              </Link>
            </li>
          ))}
        </Group>
      )}
      {usage.hidden > 0 && <p className="text-fg-muted">{t("connection_page.used_by_hidden", { count: usage.hidden })}</p>}
    </div>
  );
}

/**
 * One list under its heading. The workflows' heading has their icon and the names are indented under it;
 * the agents' heading has none, since each agent's own avatar leads its row (never the generic agent glyph).
 */
function Group({ label, icon, children }: { label: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-1">
      <h3 className="flex items-center gap-inline-sm text-xs font-medium text-fg-muted">
        {icon}
        {label}
      </h3>
      <ul aria-label={label} className={icon ? "grid gap-1 pl-6" : "grid gap-1"}>
        {children}
      </ul>
    </div>
  );
}

/**
 * The removal's impact, in the confirm: who stops working, by name, and how many more the person
 * cannot see. While the read is on its way, a short wait; a failed read says it could not tell.
 */
export function UsedByImpact({ usage, loading }: { usage: Connection["used_by"]; loading: boolean }) {
  const t = useT();
  // Still reading who uses it: the activity spinner beside the words (a polite status).
  if (loading)
    return (
      <p role="status" data-checking="" className="inline-flex items-center gap-inline-xs text-sm font-medium text-activity">
        <LoaderCircle aria-hidden className="fb-spin size-icon-sm shrink-0" />
        {t("connection_page.used_by_checking")}
      </p>
    );
  // Could not tell: a warning (the triangle), never read as "unused".
  if (usage == null)
    return (
      <p className="flex items-start gap-inline-xs text-sm text-fg-muted">
        <TriangleAlert aria-hidden className="mt-0.5 size-icon-sm shrink-0 text-warning" />
        {t("connection_page.used_by_unknown")}
      </p>
    );
  if (usageCount(usage) === 0) return <p className="text-sm">{t("connection_page.remove_unused")}</p>;
  const named = [
    ...usage.agents.map((a) => ({ key: `a:${a.id}`, name: a.name, kind: t("connection_page.used_by_agent") })),
    ...usage.workflows.map((w) => ({ key: `w:${w.id}`, name: w.name, kind: t("connection_page.used_by_workflow") })),
  ];
  return (
    <div className="grid gap-2 text-sm" data-testid="connection-remove-impact">
      <p>{t("connection_page.remove_impact", { count: usageCount(usage) })}</p>
      {named.length > 0 && (
        <ul className="grid list-disc gap-1 pl-5" aria-label={t("connection_page.used_by_title")}>
          {named.map((item) => (
            <li key={item.key} className="wrap-anywhere">
              <span className="font-medium">{item.name}</span> <span className="text-fg-muted">· {item.kind}</span>
            </li>
          ))}
        </ul>
      )}
      {usage.hidden > 0 && <p className="text-fg-muted">{t("connection_page.used_by_hidden", { count: usage.hidden })}</p>}
    </div>
  );
}
