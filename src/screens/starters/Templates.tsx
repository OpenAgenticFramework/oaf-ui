// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Templates** (`/templates`, oaf-ui#68; drawn in mockup `templates.html`, oaf-ui#136): the ready-made
 * agents and workflows the platform ships, one card each in the shared `CardGrid`, filtered by kind. A card says what the
 * template is, in one sentence, and has one secondary "Use" (no primary on the list):
 *
 * - an **agent** template opens New agent (`m06/NewAgentDialog`) over this page, with it chosen and its
 *   name filled in, so it is made the same way as from that modal;
 * - a **workflow** template opens its own form (`/templates/<slug>`, `UseStarter`).
 *
 * Making one creates an agent and often a workflow, so it is offered to whoever holds `workflow.edit`
 * and `agent.edit`; the service decides either way.
 */
import { useQuery } from "@tanstack/react-query";
import { Bot, Lock, Workflow } from "lucide-react";
import { Suspense, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Segmented } from "../../ds/components/segmented";
import { ApiErrorBanner } from "../../ds/patterns/ApiErrorMessage";
import { CardGrid, CardGridEmpty } from "../../ds/patterns/CardGrid";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { Loading, RouteFallback } from "../../ds/patterns/Loading";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { lazyRoute } from "../../lazyRoute";
import { helpUrl } from "../../shell/help";
import { Link } from "../../shell/router";
import { KIND_ICON, local, startersQuery, TEMPLATES_PATH, useMayUse, type Starter } from "./starters";
import { UseStarter } from "./UseStarter";

const NewAgentDialog = lazyRoute(() => import("../m06/NewAgentDialog"));

type Show = "all" | Starter["kind"];

/** The page at `path`: the list, or the form of the template it names. */
export default function Templates({ path }: { path: string }) {
  const slug = path.slice(TEMPLATES_PATH.length + 1);
  return slug === "" ? <TemplateList /> : <UseStarter key={slug} slug={slug} />;
}

function TemplateList() {
  const t = useT();
  const { i18n } = useTranslation();
  const starters = useQuery(startersQuery(useApi()));
  const mayUse = useMayUse();
  const heading = useId();
  const [show, setShow] = useState<Show>("all");
  // The agent template New agent is open on, or null while it is closed.
  const [choosing, setChoosing] = useState<Starter | null>(null);
  const shown = starters.data?.filter((s) => show === "all" || s.kind === show);
  return (
    <Page width="grid">
      <div className="grid gap-1">
        <PageHeader title={t("nav.templates")} />
        <p className="flex flex-wrap gap-x-2 text-sm text-fg-muted">
          <span>{t("starters.meta_what")}</span>
          <span aria-hidden>·</span>
          {mayUse ? (
            <span>{t("starters.meta_draft")}</span>
          ) : (
            // Read only (F-089): the blocked tone's lock beside the reason, not grey prose alone.
            <span className="inline-flex items-center gap-inline-xs text-fg">
              <Lock aria-hidden className="size-icon-sm shrink-0 text-blocked" />
              {t("starters.read_only")}
            </span>
          )}
        </p>
      </div>
      {starters.isPending && <Loading />}
      {starters.isError && <ApiErrorBanner error={asErrorBody(starters.error)} onRetry={() => void starters.refetch()} />}
      {starters.data?.length === 0 && (
        <CardGridEmpty>
          <EmptyState titleKey="pages.templates.title" bodyKey="pages.templates.body" offerAssistant helpHref={helpUrl("templates")} />
        </CardGridEmpty>
      )}
      {shown && starters.data!.length > 0 && (
        <section className="grid gap-4" aria-labelledby={heading}>
          <h2 id={heading} className="sr-only">
            {t("nav.templates")}
          </h2>
          <Segmented
            label={t("starters.show")}
            className="w-fit"
            value={show}
            onValueChange={setShow}
            options={[
              { value: "all", label: t("starters.show_all") },
              { value: "agent", label: t("starters.show_agents"), icon: Bot },
              { value: "workflow", label: t("starters.show_workflows"), icon: Workflow },
            ]}
          />
          {shown.length === 0 ? (
            <p className="text-sm text-fg-muted">{t(show === "agent" ? "starters.none_agents" : "starters.none_workflows")}</p>
          ) : (
            // The shared grid's columns (auto-fill at the least card width), so a wide screen shows more
            // templates side by side. Each card keeps its own "Use" button, so it is not a `LinkCard`.
            <CardGrid label={t("nav.templates")}>
              {shown.map((starter) => (
                <li key={starter.slug} className="grid">
                  <TemplateCard starter={starter} mayUse={mayUse} language={i18n.language} onChoose={() => setChoosing(starter)} />
                </li>
              ))}
            </CardGrid>
          )}
        </section>
      )}
      {choosing && (
        <Suspense fallback={<RouteFallback />}>
          <NewAgentDialog initialWay="template" initialTemplate={choosing.slug} initialName={local(choosing.title, i18n.language)} onClose={() => setChoosing(null)} />
        </Suspense>
      )}
    </Page>
  );
}

/** What the card can say from what the API sends: the kind, and an outside service's own key. */
function metaOf(starter: Starter, t: ReturnType<typeof useT>): string[] {
  const kind = t(starter.kind === "agent" ? "starters.kind_agent" : "starters.kind_workflow");
  const keys = starter.fields.flatMap((f) => (f.key_connection ? [t("starters.needs_key", { service: f.key_connection.service })] : []));
  return [kind, ...keys];
}

function TemplateCard({ starter, mayUse, language, onChoose }: { starter: Starter; mayUse: boolean; language: string; onChoose(): void }) {
  const t = useT();
  const id = useId();
  const title = local(starter.title, language);
  const Icon = KIND_ICON[starter.kind];
  // "Use" on every card: the name says which, and starts with the word that is seen.
  const named = t("starters.use_named", { name: title });
  return (
    <article aria-labelledby={id} className="flex h-full flex-col gap-stack-sm rounded-lg border border-border bg-surface p-inset-md">
      <div className="flex items-center gap-inline-sm">
        <Icon aria-hidden className="size-icon-md shrink-0 text-fg-muted" />
        <h3 id={id} className="text-base font-semibold text-fg">
          {title}
        </h3>
      </div>
      <p className="text-sm text-fg-muted">{local(starter.summary, language)}</p>
      <p className="text-caption text-fg-muted">{metaOf(starter, t).join(" · ")}</p>
      {mayUse && (
        <div className="mt-auto pt-stack-xs">
          {starter.kind === "agent" ? (
            <Button variant="secondary" size="sm" aria-label={named} onClick={onChoose}>
              {t("starters.use")}
            </Button>
          ) : (
            <Button variant="secondary" size="sm" asChild>
              <Link href={`${TEMPLATES_PATH}/${encodeURIComponent(starter.slug)}`} aria-label={named}>
                {t("starters.use")}
              </Link>
            </Button>
          )}
        </div>
      )}
    </article>
  );
}
