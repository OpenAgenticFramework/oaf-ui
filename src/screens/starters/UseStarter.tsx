// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **One template's form** (`/templates/:slug`, oaf-ui#68; mockup `templates.html?state=use`, oaf-ui#136),
 * drawn from the fields the API describes: a way back to Templates, the template's name, kind and one
 * sentence, then "Make it yours" with its fields and one primary. The service checks every value; a
 * refusal is shown under the field it names.
 *
 * An agent template shows its own robot (`templateRobotId`) before its name, and the form shows the robot the agent
 * will have, a free one of the workspace, with Another robot and Back to the previous one (`RobotRow`); the chosen
 * seed goes with `useStarter` (`avatar_seed`, a template that makes one agent).
 *
 * The page ends on what was made and the step that is left (`MadeStarter`). `?name=` fills the name
 * in: New agent and New workflow send a template here with the name they were given.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CircleAlert, LayoutTemplate, Lock, MapPinOff } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Field, FieldError, Form, type FieldControlProps } from "../../ds/components/form";
import { Input, Textarea } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ActionLink } from "../../ds/patterns/ActionLink";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { AgentRobotAvatar } from "../../ds/avatar";
import { Badge } from "../../ds/patterns/Badge";
import { LoadingLabel } from "../../ds/patterns/Loading";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { connectionsQuery } from "../m05/data";
import { KeyEntry } from "./KeyEntry";
import { MadeStarter } from "./MadeStarter";
import { RobotRow } from "../m06/RobotChoice";
import { clearHandedRobot, handedRobot, useNewRobot } from "../m06/robotSeeds";
import { firstDraft, isComplete, isList, KIND_ICON, local, makesAgents, refusalOf, startersQuery, TEMPLATES_PATH, templateRobotId, valuesOf, type Draft, type Starter, type StarterField, type UsedStarter, useMayUse } from "./starters";

const LINK = "text-accent underline underline-offset-4";

export function UseStarter({ slug }: { slug: string }) {
  const t = useT();
  const { i18n } = useTranslation();
  const starters = useQuery(startersQuery(useApi()));
  const starter = starters.data?.find((s) => s.slug === slug);
  const mayUse = useMayUse();
  return (
    <Page width="form">
      <div className="grid gap-1">
        <ActionLink href={TEMPLATES_PATH} className="w-fit text-sm text-fg-muted hover:text-fg">
          <ArrowLeft aria-hidden />
          {t("nav.templates")}
        </ActionLink>
        <PageHeader
          title={starter ? local(starter.title, i18n.language) : t("nav.templates")}
          // An agent template's own robot, the one its card shows; it stays after the agent is made, beside the agent's own.
          leading={starter?.kind === "agent" ? <AgentRobotAvatar agentId={templateRobotId(starter)} robotSeed={templateRobotId(starter)} size={32} /> : undefined}
        >
          {starter && (
            // The robot says "agent" already: the agent template's badge carries the template icon, not a generic bot.
            <Badge icon={starter.kind === "agent" ? LayoutTemplate : KIND_ICON.workflow}>
              {t(starter.kind === "agent" ? "starters.agent_template" : "starters.workflow_template")}
            </Badge>
          )}
        </PageHeader>
        {starter && <p className="text-sm text-fg-muted">{local(starter.summary, i18n.language)}</p>}
      </div>
      {starters.isError && <ApiErrorBanner error={asErrorBody(starters.error)} onRetry={() => void starters.refetch()} />}
      {starters.isPending && <LoadingLabel />}
      {starters.data && !starter && (
        // Blocked, not found (F-089): the tone's icon beside the words, not grey prose alone.
        <p className="flex items-start gap-inline-xs text-sm text-fg">
          <MapPinOff aria-hidden className="mt-0.5 size-icon-sm shrink-0 text-blocked" />
          {t("starters.not_found")}
        </p>
      )}
      {starter && (mayUse ? <StarterForm key={starter.slug} starter={starter} /> : <ReadOnly />)}
    </Page>
  );
}

function StarterForm({ starter }: { starter: Starter }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const queryClient = useQueryClient();
  // The New agent modal opens a template's form with the name it was given (`?name=`).
  const [draft, setDraft] = useState<Draft>(() => withName(firstDraft(starter, i18n.language), starter, new URLSearchParams(window.location.search).get("name")));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  // What was made, and the robot sent with it (the made screen compares the stored one against that one only).
  const [made, setMade] = useState<{ used: UsedStarter; sent: string | undefined } | null>(null);
  const oneAgent = starter.kind === "agent";
  // New agent handed over the robot the person chose there, with its history: the form goes on from it.
  const [handed] = useState(() => (oneAgent ? handedRobot(starter.slug) : null));
  const robot = useNewRobot(oneAgent, handed);
  // Taken once: the form opened again later (from the gallery, say) starts from a free robot of its own.
  useEffect(() => {
    clearHandedRobot(starter.slug);
  }, [starter.slug]);
  const robotLabel = useId();
  if (made)
    return (
      <MadeStarter
        made={made.used}
        starter={starter}
        sentSeed={made.sent}
        name={typeof draft.name === "string" && draft.name.trim() !== "" ? draft.name.trim() : local(starter.title, i18n.language)}
      />
    );

  const refusal = error && refusalOf(error);
  const onField = refusal && starter.fields.some((f) => f.name === refusal.field);
  const create = async () => {
    setBusy(true);
    setError(null);
    const sentSeed = oneAgent ? (robot.seed ?? undefined) : undefined;
    try {
      const { data, error: refused } = await client.POST("/v1/starters/{slug}/use", {
        params: { path: { slug: starter.slug } },
        body: { values: valuesOf(starter, draft), avatar_seed: sentSeed },
        // The agents are written in the language of the page, which may not be the browser's.
        headers: { "Accept-Language": i18n.language },
      });
      if (!data) throw refused;
      void queryClient.invalidateQueries({ queryKey: ["workflows"] });
      void queryClient.invalidateQueries({ queryKey: ["agents"] });
      setMade({ used: data, sent: sentSeed });
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  const title = t("starters.form_title");
  return (
    <Form
      aria-label={title}
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && isComplete(starter, draft)) void create();
      }}
    >
      <div className="grid gap-1">
        <h2 className="text-lg font-semibold text-fg">{title}</h2>
        <p className="text-sm text-fg-muted">{t("starters.form_body")}</p>
      </div>
      {starter.fields.map((field) => (
        <StarterControl
          key={field.name}
          field={field}
          value={draft[field.name]}
          error={refusal?.field === field.name ? t(`starters.refused.${refusal.reason}`, { count: field.max_items ?? 0 }) : undefined}
          onChange={(value) => {
            setDraft((held) => ({ ...held, [field.name]: value }));
            if (refusal?.field === field.name) setError(null);
          }}
        />
      ))}
      {error && !onField && (refusal?.field === "model" ? <NoModel /> : <ApiErrorMessage error={error} />)}
      {/* What creating adds that the fields do not show: the agent's own robot, changeable here; a workflow's agents get
          theirs when they are made (MadeStarter). */}
      {oneAgent ? (
        <div className="grid gap-stack-sm">
          <span id={robotLabel} className="text-sm font-medium text-fg">
            {t("agents.new_agent.robot")}
          </span>
          <RobotRow agentId="" labelledBy={robotLabel} disabled={busy} idle={t("agents.new_agent.robot_hint")} {...robot} />
        </div>
      ) : (
        makesAgents(starter) && <p className="text-sm text-fg">{t("starters.own_robots")}</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          busy={busy}
          busyLabel={t("ds.busy.creating")}
          disabledReason={isComplete(starter, draft) ? undefined : t("starters.fill_required")}
        >
          <LayoutTemplate aria-hidden />
          {t(starter.kind === "agent" ? "starters.create_agent" : "starters.create_workflow")}
        </Button>
        <Button variant="ghost" asChild>
          <Link href={TEMPLATES_PATH}>{t("ds.cancel")}</Link>
        </Button>
      </div>
    </Form>
  );
}

/** The draft with the name the address carries, for a template that has a name field. */
function withName(draft: Draft, starter: Starter, name: string | null): Draft {
  const given = name?.trim().slice(0, 120);
  return given && starter.fields.some((f) => f.name === "name" && f.kind === "text") ? { ...draft, name: given } : draft;
}

/** Somebody without the right to use templates (F-089): the blocked tone's lock beside the reason. */
function ReadOnly() {
  const t = useT();
  return (
    <p className="flex items-start gap-inline-xs text-sm text-fg">
      <Lock aria-hidden className="fb-settle mt-0.5 size-icon-sm shrink-0 text-blocked" />
      {t("starters.read_only")}.
    </p>
  );
}

/** The refusal for a workspace with no default model (F-058): the error's look, its icon and the way out. */
function NoModel() {
  const t = useT();
  return (
    <div role="alert" data-tone="danger" className="fb-enter flex items-start gap-2 rounded-md border border-border bg-surface px-3 py-2 text-sm text-danger">
      <CircleAlert aria-hidden className="fb-pop mt-0.5 size-4 shrink-0" />
      <p>
        {t("starters.no_model")}{" "}
        {/* eslint-disable-next-line oaf/control-target -- a link inside a sentence: inline text, the size of its words */}
        <Link href="/settings" className={LINK}>
          {t("starters.open_settings")}
        </Link>
      </p>
    </div>
  );
}

interface ControlProps {
  field: StarterField;
  value: string | boolean;
  error?: string;
  onChange(value: string | boolean): void;
}

function StarterControl({ field, value, error, onChange }: ControlProps) {
  const t = useT();
  const { i18n } = useTranslation();
  const id = useId();
  const label = local(field.label, i18n.language);
  const help = field.help ? local(field.help, i18n.language) : undefined;
  if (field.kind === "switch")
    return (
      <div className="grid gap-1">
        <label className="flex items-center gap-2 text-sm font-medium text-fg">
          <input type="checkbox" role="switch" className="size-4 accent-accent" aria-describedby={[help && `${id}-help`, error && `${id}-err`].filter(Boolean).join(" ") || undefined} aria-invalid={error ? true : undefined} checked={value === true} onChange={(e) => onChange(e.target.checked)} />
          {label}
          {field.required && <span className="font-normal text-fg-muted">{t("starters.required")}</span>}
        </label>
        {help && (
          <p id={`${id}-help`} className="text-sm text-fg-muted">
            {help}
          </p>
        )}
        {error && <FieldError id={`${id}-err`}>{error}</FieldError>}
      </div>
    );
  const text = String(value);
  return (
    <Field label={label} mark={field.required ? t("starters.required") : undefined} description={help} error={error}>
      {(p) => {
        if (field.kind === "connection") return <ConnectionPicker control={p} field={field} value={text} onChange={onChange} />;
        if (isList(field)) return <Textarea {...p} rows={4} spellCheck={field.kind === "text_list"} value={text} onChange={(e) => onChange(e.target.value)} />;
        if (field.kind === "time_zone") return <ZoneInput control={p} value={text} onChange={onChange} />;
        return <Input {...p} type={field.kind === "time" ? "time" : "text"} maxLength={120} value={text} onChange={(e) => onChange(e.target.value)} />;
      }}
    </Field>
  );
}

function ZoneInput({ control, value, onChange }: { control: FieldControlProps; value: string; onChange(value: string): void }) {
  const [zones] = useState(() => (typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : []));
  return (
    <>
      <Input {...control} list={`${control.id}-zones`} autoComplete="off" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} />
      <datalist id={`${control.id}-zones`}>
        {zones.map((zone) => (
          <option key={zone} value={zone} />
        ))}
      </datalist>
    </>
  );
}

/**
 * The workspace's connections the template can use, or the way to add one. A field for one outside
 * service takes only that service's connections, and a new one is made here from the key alone.
 */
function ConnectionPicker({ control, field, value, onChange }: { control: FieldControlProps; field: StarterField; value: string; onChange(value: string): void }) {
  const t = useT();
  const connections = useQuery(connectionsQuery(useApi()));
  const [adding, setAdding] = useState(false);
  const service = field.key_connection;
  if (connections.isError) return <ApiErrorMessage error={asErrorBody(connections.error)} />;
  if (!connections.data)
    return (
      <div id={control.id} aria-busy="true">
        <LoadingLabel />
      </div>
    );
  const fitting = connections.data.filter((c) => field.connection_kinds.includes(c.kind) && (!service?.base_url || c.settings.base_url === service.base_url));
  if (service && (adding || fitting.length === 0))
    return (
      <KeyEntry
        control={control}
        service={service}
        onSaving={() => setAdding(true)}
        onCancel={fitting.length > 0 ? () => setAdding(false) : undefined}
        onSaved={(id) => {
          setAdding(false);
          onChange(id);
        }}
      />
    );
  if (fitting.length === 0)
    return (
      <p className="text-sm text-fg">
        {t("starters.no_connection")}{" "}
        {/* eslint-disable-next-line oaf/control-target -- a link inside a sentence: inline text, the size of its words */}
        <Link id={control.id} href="/connections/services" className={LINK} aria-describedby={control["aria-describedby"]}>
          {t("starters.add_connection")}
        </Link>
      </p>
    );
  return (
    <>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger {...control}>
          <SelectValue placeholder={t("starters.choose")} />
        </SelectTrigger>
        <SelectContent>
          {fitting.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              {c.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {service && (
        <Button variant="secondary" size="sm" className="w-fit" onClick={() => setAdding(true)}>
          {t("starters.another_key")}
        </Button>
      )}
    </>
  );
}
