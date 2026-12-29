// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Templates** (`/templates`, oaf-ui#68; drawn in mockup `templates.html`, oaf-ui#136): the ready-made
 * agents and workflows the platform ships, one card each in the shared `CardGrid`, filtered by kind. A card says what the
 * template is, in one sentence, and the whole card uses it (one control per card, no "Use" button):
 *
 * An agent template shows its own robot, drawn from its slug (`templateRobotId`); a workflow template keeps its icon.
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
import { Segmented } from "../../ds/components/segmented";
import { ApiErrorBanner } from "../../ds/patterns/ApiErrorMessage";
import { CardGrid, CardGridEmpty } from "../../ds/patterns/CardGrid";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { FlowSprite, FlowTrio, FlowTrioSpace } from "../../ds/patterns/FlowTrio";
import { FLOW_HOST, type Trio } from "../../ds/patterns/flowTrioSlugs";
import { Loading, RouteFallback } from "../../ds/patterns/Loading";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { lazyRoute } from "../../lazyRoute";
import { helpUrl } from "../../shell/help";
import { Link } from "../../shell/router";
import { cn } from "../../ds/cn";
import { AgentRobotAvatar } from "../../ds/avatar";
import { KIND_ICON, local, startersQuery, TEMPLATES_PATH, templateRobotId, trioOf, useMayUse, type Starter } from "./starters";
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
        <p className="oaf-plate flex w-fit flex-wrap gap-x-2 text-sm text-fg-muted">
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
          <EmptyState illustration="templates" titleKey="pages.templates.title" bodyKey="pages.templates.body" offerAssistant helpHref={helpUrl("templates")} />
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
          {/* The flow trio's symbols, once for every card that draws one (outside the list: a list holds items only). */}
          {shown.some((starter) => trioOf(starter.slug)) && <FlowSprite />}
          {shown.length === 0 ? (
            <p className="oaf-plate w-fit text-sm text-fg-muted">{t(show === "agent" ? "starters.none_agents" : "starters.none_workflows")}</p>
          ) : (
            // The shared grid's columns (auto-fill at the least card width), so a wide screen shows more
            // templates side by side. Not a `LinkCard`: an agent template's card is a button (it opens New agent).
            <CardGrid label={t("nav.templates")}>
              {shown.map((starter) => (
                <li key={starter.slug} className="grid">
                  <TemplateCard
                    starter={starter}
                    mayUse={mayUse}
                    language={i18n.language}
                    keepSpace={shown.some((other) => trioOf(other.slug))}
                    onChoose={() => setChoosing(starter)}
                  />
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

/**
 * A template whose form can turn its approval off (`auto_send`, "Send without asking me") builds no approval step
 * then; its header still shows approval, with the note that it can ask for it (morph plan answer 6).
 */
function mayAskApproval(starter: Starter, trio: Trio): boolean {
  return trio.process === "approval" && starter.fields.some((field) => field.name === "auto_send");
}

/**
 * `keepSpace`: another card shown has a strip, so a card without one keeps its space, empty (titles line up).
 *
 * **One card, one control** (user, 2026-12-29): no "Use" button. For whoever may use templates the title is the card's
 * only control, its box stretched over the card (`after:inset-0`, as `LinkCard`), so a click or tap anywhere on the card
 * uses the template, Tab stops once per card and a screen reader reads the control by the template's name. An agent
 * template's is a button that opens New agent (`aria-haspopup="dialog"`); a workflow template's is a link to its form.
 * The card answers the pointer and the keyboard with its surface (hover, pressed, focus) and shows the control's focus
 * ring around itself: no coloured border (TOKENS.md). The strip adds no stop of its own (`stop={false}`); its note is
 * also said in the card's last line, so a tap, which opens the card, does not hide it. For anybody else the card is
 * text only.
 */
function TemplateCard({
  starter,
  mayUse,
  language,
  keepSpace,
  onChoose,
}: {
  starter: Starter;
  mayUse: boolean;
  language: string;
  keepSpace: boolean;
  onChoose(): void;
}) {
  const t = useT();
  const id = useId();
  const title = local(starter.title, language);
  const WorkflowIcon = KIND_ICON.workflow;
  // What a workflow template takes, does and gives (fixed per slug); none for an agent template or an unknown one.
  const trio = trioOf(starter.slug);
  const note = trio && mayAskApproval(starter, trio) ? t("flowTrio.can_ask_approval") : undefined;
  // The whole card is this control's target (its `after:` covers the card).
  const stretched =
    "cursor-pointer text-left text-accent underline-offset-4 after:absolute after:inset-0 after:rounded-lg hover:underline focus-visible:outline-none";
  return (
    <article
      aria-labelledby={id}
      className={cn(
        "flex h-full flex-col gap-stack-sm rounded-lg border border-border bg-surface p-inset-md",
        mayUse && "relative transition-colors duration-fast hover:bg-surface-hover active:bg-surface-active has-[[data-card-action]:focus-visible]:bg-surface-hover has-[[data-card-action]:focus-visible]:focus-ring",
        trio && FLOW_HOST,
      )}
    >
      {trio ? <FlowTrio trio={trio} note={note} stop={!mayUse} /> : keepSpace && <FlowTrioSpace />}
      <div className="flex items-center gap-inline-sm">
        {/* An agent template shows its own robot (32, the card size); a workflow template is no agent: its icon. */}
        {starter.kind === "agent" ? (
          <AgentRobotAvatar agentId={templateRobotId(starter)} robotSeed={templateRobotId(starter)} size={32} />
        ) : (
          // In a box the robot's size, so every title row is as tall and titles line up across a row.
          <span className="flex size-8 shrink-0 items-center justify-center">
            <WorkflowIcon aria-hidden className="size-icon-md text-fg-muted" />
          </span>
        )}
        <h3 id={id} className="text-base font-semibold text-fg">
          {!mayUse ? (
            title
          ) : starter.kind === "agent" ? (
            <button type="button" data-card-action="" aria-haspopup="dialog" className={stretched} onClick={onChoose}>
              {title}
            </button>
          ) : (
            <Link href={`${TEMPLATES_PATH}/${encodeURIComponent(starter.slug)}`} data-card-action="" className={stretched}>
              {title}
            </Link>
          )}
        </h3>
      </div>
      <p className="text-sm text-fg-muted">{local(starter.summary, language)}</p>
      <p className="text-caption text-fg-muted">
        {metaOf(starter, t).join(" · ")}
        {/* Seen, not read: the strip's name already says it (no second reading in browse mode). */}
        {note && mayUse && <span aria-hidden="true">{` · ${t("starters.can_ask_approval")}`}</span>}
      </p>
    </article>
  );
}
