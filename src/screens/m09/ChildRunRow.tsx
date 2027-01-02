// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A child run inside its parent's trace (design 6.6, agents used as tools): which agent it ran, its
 * status as `getRun` answers it now, whether the parent waited for it, and a link that opens it.
 *
 * A child this person may not read (`run.not_found`, `auth.forbidden`) is a neutral row, "a step you
 * can't open", with **no id and no link**: the parent's trace says a step ran, and nothing about a run
 * that is not theirs to see, not even its address. Any other failure to read it (a network blip)
 * keeps the link, since the child may well open.
 */
import { useQuery } from "@tanstack/react-query";
import { GitBranch, Lock } from "lucide-react";
import { asErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import type { Run } from "../../api/runs";
import { AgentStepAvatar } from "../../ds/avatar/AgentStep";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { Link } from "../../shell/router";
import { AgentName } from "./RunsList";
import { RunStatusBadge } from "./runStatus";
import type { ChildCall } from "./trace";

addCatalogue(runsScreenWords);

/** The refusals that mean "not yours to see": nothing about the child is shown. */
const HIDDEN = new Set(["run.not_found", "auth.forbidden"]);

export const childRunKey = (runId: string) => ["child-run", runId] as const;

export function ChildRunRow({ child, pollMs }: { child: ChildCall; pollMs: number }) {
  const t = useT();
  const client = useApi();
  const run = useQuery({
    queryKey: childRunKey(child.childRunId),
    retry: false,
    // While the child has not been resolved, follow its status at the page's own pace.
    // A refusal is final: it is not asked again.
    refetchInterval: (query) => (child.outcome === null && query.state.status !== "error" ? pollMs : false),
    queryFn: async (): Promise<Run> => {
      const { data, error } = await client.GET("/v1/runs/{run_id}", { params: { path: { run_id: child.childRunId } } });
      if (!data) throw error;
      return data;
    },
  });
  const refused = run.isError && HIDDEN.has(asErrorBody(run.error).error.code);
  if (refused)
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm text-fg-muted" data-testid="trace-child">
        <Lock aria-hidden className="size-4 shrink-0 text-blocked" />
        {t("runs.trace.child_hidden")}
      </div>
    );
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm wrap-anywhere" data-testid="trace-child">
      <GitBranch aria-hidden className="size-4 text-fg-muted" />
      <span className="font-medium">{t(child.awaited ? "runs.trace.child_awaited" : "runs.trace.child_detached")}</span>
      {run.data?.definition.kind === "agent" && (
        <span className="inline-flex items-center gap-1">
          {/* The child agent's own avatar, as on its card: never a generic glyph in its place. */}
          <AgentStepAvatar agentId={run.data.definition.id} size={20} />
          <AgentName agentId={run.data.definition.id} />
        </span>
      )}
      {run.data && <RunStatusBadge status={run.data.status} />}
      <Link href={`/runs/${encodeURIComponent(child.childRunId)}`} className="font-mono text-xs text-accent underline-offset-4 hover:underline">
        {t("runs.trace.open_child", { id: child.childRunId })}
      </Link>
    </div>
  );
}
