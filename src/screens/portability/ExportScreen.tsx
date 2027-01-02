// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Export agents and workflows to a file** (`/agents/export`, `/workflows/export`, oaf-ui#73).
 *
 * Two steps, because the issue's requirement is a thing to read before the download and not after
 * it: **pick**, then **what goes in the file**, then the download. The second step is the answer
 * `exportDefinitions` gave — not a prediction — so it shows what the service decided to take:
 *
 * - **what else goes in because it is used**: a workflow's agents, a child agent, a sub-workflow, an
 *   error workflow. Read from the file by name against what was ticked (`addedBecauseUsed`).
 * - **what is left out**: each item's own `left_out`. Knowledge files, notes, memory, run history,
 *   tests, pinned samples and published versions do not travel; an export is the draft and its
 *   settings.
 * - **the service's warning about passwords**: each item's `may_hold_secrets`, which names where a
 *   person typed free text. Those values are copied exactly as they are, and the file is about to be
 *   shared, so this is above the download button rather than below it.
 *
 * The file is only written to disk when the person asks for it. Nothing here is a mutation, so
 * leaving the screen at any point costs nothing.
 *
 * **Opened on one item** from an agent's page or a workflow's editor (`/agents/export/<id>`): that
 * one arrives ticked, and the rest of the lists are still there to add to it.
 */
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CircleCheck, Download, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Input } from "../../ds/components/input";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { Loading } from "../../ds/patterns/Loading";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";
import { Link } from "../../shell/router";
import { Refusal } from "./Refusal";
import {
  addedBecauseUsed,
  bundleFileName,
  leftOutOf,
  leftOutText,
  listPath,
  mayHoldSecretsOf,
  pickableAgentsQuery,
  pickableWorkflowsQuery,
  PICK_CAP,
  saveBundle,
  type Area,
  type DefinitionBundle,
  type Pickable,
} from "./portability";

addCatalogue(agentsScreenWords);
addCatalogue(workflowsScreenWords);

const CARD = "grid gap-2 rounded-lg border border-border bg-surface p-4";
/** What one read of each list reaches (`portability.ts`: ten pages of a hundred). */
const LISTED_CAP = 1_000;

export default function ExportScreen({ area, preselect }: { area: Area; preselect?: string }) {
  const t = useT();
  const client = useApi();
  const agents = useQuery(pickableAgentsQuery(client));
  const workflows = useQuery(pickableWorkflowsQuery(client));
  const [pickedAgents, setPickedAgents] = useState<readonly string[]>(() => (area === "agents" && preselect ? [preselect] : []));
  const [pickedWorkflows, setPickedWorkflows] = useState<readonly string[]>(() => (area === "workflows" && preselect ? [preselect] : []));
  const [bundle, setBundle] = useState<DefinitionBundle | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [filter, setFilter] = useState("");

  const asked = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/definitions/export", {
        body: { agent_ids: [...pickedAgents], workflow_ids: [...pickedWorkflows] },
      });
      if (!data) throw refused;
      setBundle(data);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  if (bundle)
    return (
      <Page width="form">
        <PageHeader title={t("portability.export_title")} />
        <WhatGoesIn
          bundle={bundle}
          picked={{
            agents: namesOf(agents.data, pickedAgents),
            workflows: namesOf(workflows.data, pickedWorkflows),
          }}
          onChange={() => {
            setBundle(null);
            setError(null);
          }}
        />
      </Page>
    );

  const total = pickedAgents.length + pickedWorkflows.length;
  const reading = !agents.data || !workflows.data;
  const agentSection = (
    <PickSection
      key="agents"
      title={t("portability.agents")}
      items={agents.data ?? []}
      picked={pickedAgents}
      onPicked={setPickedAgents}
      room={PICK_CAP - total}
      filter={filter}
      stateKey="agents.list"
    />
  );
  const workflowSection = (
    <PickSection
      key="workflows"
      title={t("portability.workflows")}
      items={workflows.data ?? []}
      picked={pickedWorkflows}
      onPicked={setPickedWorkflows}
      room={PICK_CAP - total}
      filter={filter}
      stateKey="workflows.list"
    />
  );
  const empty = (agents.data?.length ?? 0) === 0 && (workflows.data?.length ?? 0) === 0;
  return (
    <Page width="form">
      {/* The page's head is one group, as on the run page: the way back above the title, then what the
          page does, so the shell keeps it beside its menu button on a phone. */}
      <div className="grid gap-stack-xs">
        <Link href={listPath(area)} className="inline-flex w-fit items-center gap-inline-xs text-sm text-fg-muted underline-offset-4 hover:text-fg hover:underline">
          <ArrowLeft aria-hidden className="size-icon-sm" />
          {t(area === "agents" ? "portability.agents" : "portability.workflows")}
        </Link>
        <PageHeader title={t("portability.export_title")} />
        <p className="text-sm text-fg-muted">{t("portability.export_intro")}</p>
      </div>
      {agents.isError && <Refusal error={asErrorBody(agents.error)} />}
      {workflows.isError && <Refusal error={asErrorBody(workflows.error)} />}
      {reading && !agents.isError && !workflows.isError && <Loading />}
      {!reading && empty && <EmptyState titleKey="portability.nothing_to_export" bodyKey="portability.nothing_to_export_body" />}
      {!reading && !empty && (
        // The filter, the lists, the count and the button are one form: stack-md apart, the page gap above.
        <div className="grid gap-stack-md">
          <Input
            type="search"
            aria-label={t("portability.filter")}
            placeholder={t("portability.filter")}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="max-w-sm"
          />
          {/* The section the screen was opened from comes first; both are always pickable, so a
              workflow's agent can be taken on its own and an agent can be added to a workflow. */}
          {(area === "agents" ? [agentSection, workflowSection] : [workflowSection, agentSection]).map((section) => section)}
          <p className="text-sm text-fg-muted">{t("portability.picked", { agents: pickedAgents.length, workflows: pickedWorkflows.length })}</p>
          {error && <Refusal error={error} />}
          <Button
            className="w-fit"
            busy={busy}
            busyLabel={t("ds.busy.exporting")}
            disabledReason={total === 0 ? t("portability.pick_first") : undefined}
            onClick={() => void asked()}
          >
            {t("portability.review")}
          </Button>
        </div>
      )}
    </Page>
  );
}

/** The names of the picked ids, for the "added because it is used" split, which goes by name. */
function namesOf(items: Pickable[] | undefined, picked: readonly string[]): string[] {
  const byId = new Map((items ?? []).map((item) => [item.id, item.name]));
  return picked.map((id) => byId.get(id)).filter((name): name is string => name !== undefined);
}

function PickSection({
  title,
  items,
  picked,
  onPicked,
  room,
  filter,
  stateKey,
}: {
  title: string;
  items: Pickable[];
  picked: readonly string[];
  onPicked(next: readonly string[]): void;
  /** How many more the file takes: the two sections share one limit. */
  room: number;
  filter: string;
  /** Where the draft and published words live: both lists already have them.  */
  stateKey: "agents.list" | "workflows.list";
}) {
  const t = useT();
  const needle = filter.trim().toLowerCase();
  const shown = useMemo(() => (needle === "" ? items : items.filter((item) => item.name.toLowerCase().includes(needle))), [items, needle]);
  const chosen = new Set(picked);
  const full = room <= 0;
  const toggle = (id: string, on: boolean) => onPicked(on ? [...picked, id] : picked.filter((held) => held !== id));
  return (
    <section className={CARD} aria-labelledby={`pick-${stateKey}`}>
      <h2 id={`pick-${stateKey}`} className="text-base font-semibold text-fg">
        {title}
      </h2>
      <p className="text-sm text-fg-muted">{full ? t("portability.cap_reached", { count: PICK_CAP }) : t("portability.cap", { count: PICK_CAP })}</p>
      {items.length >= LISTED_CAP && <p className="text-sm text-fg-muted">{t("portability.more_than_read", { count: LISTED_CAP })}</p>}
      {shown.length === 0 ? (
        <p className="text-sm text-fg-muted">{t(needle === "" ? "portability.nothing_to_export" : "portability.no_match")}</p>
      ) : (
        <>
          <Button
            variant="secondary"
            size="sm"
            className="w-fit"
            disabled={full || shown.every((item) => chosen.has(item.id))}
            onClick={() => onPicked([...new Set([...picked, ...shown.map((item) => item.id)])].slice(0, picked.length + room))}
          >
            {t("portability.select_all")}
          </Button>
          <ul className="grid gap-1">
            {shown.map((item) => (
              <li key={item.id}>
                <label className="flex items-center gap-2 text-sm text-fg">
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-accent"
                    checked={chosen.has(item.id)}
                    // A tick nobody can add is disabled rather than refused after the fact; one
                    // already on stays changeable, so a full list can be undone.
                    disabled={full && !chosen.has(item.id)}
                    onChange={(e) => toggle(item.id, e.target.checked)}
                  />
                  <span className="min-w-0 wrap-anywhere">{item.name}</span>
                  <span className="text-fg-muted">{t(`${stateKey}.${item.state}`)}</span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** The step between the pick and the download: what the service said the file holds. */
function WhatGoesIn({ bundle, picked, onChange }: { bundle: DefinitionBundle; picked: { agents: string[]; workflows: string[] }; onChange(): void }) {
  const t = useT();
  const { i18n } = useTranslation();
  const [saved, setSaved] = useState(false);
  const added = addedBecauseUsed(bundle, picked);
  const leftOut = leftOutOf(bundle);
  const secrets = mayHoldSecretsOf(bundle);
  const blanks = { connections: (bundle.connections ?? []).length, models: (bundle.models ?? []).length };
  const cameAlong = new Set([...added.agents, ...added.workflows]);
  const row = (name: string) => (
    <li key={name} className="wrap-anywhere">
      {name}
      {cameAlong.has(name) && <span className="text-fg-muted"> — {t("portability.also_in")}</span>}
    </li>
  );
  return (
    <div className="grid gap-4">
      <section className={CARD}>
        <h2 className="text-base font-semibold text-fg">{t("portability.in_file")}</h2>
        {(bundle.agents ?? []).length > 0 && (
          <>
            <h3 className="text-sm font-medium text-fg">{t("portability.agents")}</h3>
            <ul className="grid list-disc gap-1 pl-5 text-sm text-fg">{(bundle.agents ?? []).map((a) => row(a.name))}</ul>
          </>
        )}
        {(bundle.workflows ?? []).length > 0 && (
          <>
            <h3 className="text-sm font-medium text-fg">{t("portability.workflows")}</h3>
            <ul className="grid list-disc gap-1 pl-5 text-sm text-fg">{(bundle.workflows ?? []).map((w) => row(w.name))}</ul>
          </>
        )}
      </section>

      <section className={CARD}>
        <h2 className="text-base font-semibold text-fg">{t("portability.left_out_title")}</h2>
        <p className="text-sm text-fg-muted">{t("portability.left_out_body")}</p>
        {leftOut.length === 0 ? (
          <p className="text-sm text-fg-muted">{t("portability.left_out_none")}</p>
        ) : (
          <ul className="grid list-disc gap-1 pl-5 text-sm text-fg">
            {leftOut.map((item) => (
              <li key={item.name} className="wrap-anywhere">
                {t("portability.left_out_of", { name: item.name, things: item.things.map((thing) => leftOutText(t, (key) => i18n.exists(key), thing)).join(", ") })}
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm text-fg-muted">{t("portability.blanks_title")}</p>
        <p className="text-sm text-fg-muted">{t("portability.blanks_body", blanks)}</p>
      </section>

      {secrets.length > 0 && (
        // A warning (F-048): the warning tone with its stripe, its triangle tilting once; not the Needs you teal.
        <section role="alert" data-tone="warning" className="oaf-notice grid gap-2 rounded-lg border border-transparent bg-warning-bg p-4 text-fg">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <TriangleAlert aria-hidden className="fb-tilt-once size-4 shrink-0 text-warning" />
            {t("portability.secrets_title")}
          </h2>
          <p className="text-sm">{t("portability.secrets_body")}</p>
          <ul className="grid list-disc gap-1 pl-5 text-sm">
            {secrets.map((item) => (
              <li key={item.name} className="wrap-anywhere">
                {t("portability.secrets_of", { name: item.name, places: item.where.join(", ") })}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={onChange}>
          <ArrowLeft aria-hidden />
          {t("portability.change")}
        </Button>
        <Button
          onClick={() => {
            saveBundle(bundle, bundleFileName(new Date()));
            setSaved(true);
          }}
        >
          <Download aria-hidden />
          {t("portability.download")}
        </Button>
      </div>
      {saved && (
        // Done, in the success look (F-040): the check draws once beside the words.
        <p role="status" className="flex items-start gap-inline-xs text-sm text-fg">
          <DrawIcon icon={CircleCheck} className="mt-0.5 size-4 shrink-0 text-success" />
          {t("portability.downloaded")}
        </p>
      )}
    </div>
  );
}
