// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A step's connection, by name** (OpenAgenticFramework#671): the connections the person can see that
 * fit the step's tool, and None.
 *
 * **A saved id is never dropped by looking at it.** One the list does not hold (shared for use only,
 * which `listConnections` never answers, or deleted) is kept and said; so is one that does not fit.
 * Only a choice changes the draft. While the tool is not known nothing is filtered: publish decides.
 */
import { useQuery } from "@tanstack/react-query";
import { useApi } from "../../api/react";
import { Field } from "../../ds/components/form";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/stepConnection.json";
import connectionsScreenWords from "../../i18n/lazy/connectionsScreen.json";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";
import { Link } from "../../shell/router";
import { connectionsQuery } from "../m05/data";
import { useTools } from "../m06/catalogue";
import { admitsNothing, fits, stepTool, takesOf, type Takes } from "./connectionFit";
import { SELECT_CLASS } from "./selectClass";

addCatalogue(words);
addCatalogue(connectionsScreenWords);
addCatalogue(workflowsScreenWords);

/** What a kind takes when its tool is the platform's, not a setting: `output.webhook` sends with `http.request` (oaf-api#17). */
const FIXED_TAKES: Readonly<Record<string, Takes>> = { "output.webhook": { kind: "http" } };

/** The kinds whose `connection_id` is the connection of the step's tool. */
export const PICKS_CONNECTION: ReadonlySet<string> = new Set(["tool.call", "output.message", ...Object.keys(FIXED_TAKES)]);

export function StepConnection({ slug, settings, editable, onCommit }: { slug: string; settings: Record<string, unknown>; editable: boolean; onCommit(id: string | undefined): void }) {
  const t = useT();
  const connections = useQuery(connectionsQuery(useApi()));
  const tools = useTools();
  const fixed = FIXED_TAKES[slug];
  const what = fixed ?? takesOf(stepTool(settings.tool), tools.data);
  const saved = typeof settings.connection_id === "string" ? settings.connection_id : "";
  const all = connections.data;
  const chosen = all?.find((c) => c.id === saved);
  const offered = (all ?? []).filter((c) => c.id === saved || fits(what, c.kind));
  const misfit = saved !== "" && (chosen ? !fits(what, chosen.kind) : what?.kind === "none");
  const named = (c: { name: string; kind: string }) => t("step_connection.option", { name: c.name, kind: t(`connections.kind.${c.kind}`, { defaultValue: c.kind }) });

  const hints: string[] = [];
  if (connections.isError) hints.push(t("step_connection.unavailable"));
  if (what?.kind === "none") hints.push(t("step_connection.takes_none"));
  if (what?.kind === "http" && saved === "") hints.push(t("step_connection.http_none"));
  // A step with a path setting of its own needs no word on where a tool's arguments hold it.
  if (what?.kind === "http" && saved !== "" && !fixed) hints.push(t("step_connection.http_path"));
  if (what?.kind === "one" && all && saved === "") hints.push(t(offered.length === 0 ? "step_connection.none_fit" : "step_connection.needs_one", { kind: t(`connections.kind.${what.connection_kind}`, { defaultValue: what.connection_kind }) }));
  const noRequests = !misfit && chosen !== undefined && admitsNothing(chosen);
  const toConnections = noRequests || (all !== undefined && what !== null && what.kind !== "none" && offered.length === 0);

  return (
    <Field
      label={t("workflows.setting.connection_id")}
      description={
        hints.length > 0 || noRequests || toConnections ? (
          <span className="grid gap-1">
            {hints.map((h) => (
              <span key={h}>{h}</span>
            ))}
            {noRequests && <span>{t("step_connection.no_requests")}</span>}
            {toConnections && (
              <Link href="/connections/services" className="w-fit text-accent underline underline-offset-4">
                {t("step_connection.open_connections")}
              </Link>
            )}
          </span>
        ) : undefined
      }
      error={misfit ? t("errors.graph.connection_does_not_fit") : undefined}
    >
      {(p) => (
        <select {...p} className={SELECT_CLASS} value={saved} disabled={!editable} onChange={(e) => onCommit(e.target.value === "" ? undefined : e.target.value)}>
          <option value="">{t("step_connection.none")}</option>
          {saved !== "" && !chosen && <option value={saved}>{t(all ? "step_connection.unseen" : "step_connection.chosen")}</option>}
          {offered.map((c) => (
            <option key={c.id} value={c.id}>
              {named(c)}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
