// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **New agent** (redesign slice C4a; proposal v1 §3.1, mockup `new-agent.html`): the one way to create
 * an agent. The navigation drawer, the agents list (header and empty state), `/agents?new=1` (where the
 * retired `/agents/new` goes) and Home's "Build an agent" and "Build this" all open this modal, over the
 * page they are on. It loads lazily with its own words: the first load is at its budget.
 *
 * A name (required, 120 at most, the count shown only near the limit), a short description, and how to
 * start, as four radio cards. The primary button says what happens:
 *
 * - **With the assistant** (the default): opens a `build_agent` conversation and sends the name and the
 *   description as its first message, then goes to the builder (`/agents/build/<id>`). The builder's
 *   own start form (`/agents/build`) is not on this way any more, and the builder no longer opens empty
 *   (OpenAgenticFramework#52). A conversation the message failed to reach is used again on retry,
 *   so a second try does not leave an empty one behind. Opened from Home's suggestion, sending the
 *   message clears it, as the builder's chat does for a first message (OpenAgenticFramework#569).
 * - **Blank**: `createAgent` with the name; the service gives a new draft the workspace's default model
 *   (`new_agent_model`, else the assistant's). A description is written as its purpose, with the ETag
 *   the create answered (the creator holds the draft's edit lock). Lands on the agent page, on Edit.
 * - **From a template**: the agent templates, inline (a workflow template belongs to New workflow, as
 *   in mockup `new-agent.html`). One that asks only for its name is
 *   made here (`useStarter`) and lands on that agent; any other opens its form at `/templates/<slug>`
 *   with the name filled in.
 * - **Copy an agent**: any agent this person can read, drafts included (`copyAgent` copies the draft's
 *   content and needs only `agent.read` on the original), found with the list's search. The copy is a
 *   new draft of theirs; a description is written as its purpose, as for Blank.
 *
 * The model is one line (the workspace default) for the assistant and Blank (a template sets its own,
 * a copy keeps its original's), or a banner when there is none: the assistant needs a
 * model, so it is then disabled with its reason, and the rest still creates a draft. An option this
 * role may not use is disabled with its reason too; the service decides either way. Errors show inline
 * (`ApiErrorMessage`); a missing name or choice is a field error, and focus goes to it.
 *
 * **The robot** (mockup `robot-reroll-1229` section 1): under the name, Blank, a template and a copy show the robot the
 * agent will have, a free one of the workspace (`suggestAgentRobots`), with Another robot and Back to the previous
 * one; the chosen seed goes with the create (`avatar_seed`). The assistant makes the agent itself, so it shows a line
 * instead. If another agent took the robot just before, the API stores a free one and the agent's page says so.
 *
 * Publishing never requires a run first: every way lands on a draft the person can publish when ready.
 */
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Copy, FilePlus2, LayoutTemplate, Search } from "lucide-react";
import { useEffect, useId, useRef, useState, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { readPage } from "../../api/paging";
import { useApi, useMyActions } from "../../api/react";
import { AgentRobotAvatar } from "../../ds/avatar";
import { Button } from "../../ds/components/button";
import { ChoiceCard } from "../../ds/components/choiceCard";
import { CreateDialog } from "../../ds/components/dialog";
import { Field, FieldError } from "../../ds/components/form";
import { Input, Textarea } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Banner } from "../../ds/patterns/Banner";
import { ErrorSummary } from "../../ds/patterns/ErrorSummary";
import { Loading, Skeleton } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { NothingHereYet } from "../shared/Pager";
import { useSettled } from "../shared/useSettled";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/newAgent.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import { Link, navigate } from "../../shell/router";
import { MODEL_DEFAULTS_KEY } from "../m04/modelOptions";
import { ASSISTANT_CONVERSE, PROFILE_KEY, agentBuilderPath, rememberUnstored } from "../m15/assistant";
import { firstDraft, isComplete, local, startersQuery, TEMPLATES_PATH, templateRobotId, useMayUse, valuesOf, type Starter } from "../starters/starters";
import { AGENT_COPY } from "./profile";
import { RobotRow } from "./RobotChoice";
import { handOverRobot, noteRobotTaken, robotWasTaken, useNewRobot } from "./robotSeeds";

addCatalogue(words);
addCatalogue(agentsScreenWords);

export const NAME_MAX = 120;
/** The count appears from here on, so it is there before the limit stops the typing. */
const COUNT_FROM = 100;
const COPY_CHOICES = 8;

export type StartWay = "assistant" | "blank" | "template" | "copy";

export interface NewAgentDialogProps {
  onClose(): void;
  /** Prefilled name, such as the title of Home's suggestion. */
  initialName?: string;
  /** Prefilled description, such as the text Home's "Build this" carries. */
  initialDescription?: string;
  /** The option checked at first, when it is available. */
  initialWay?: StartWay;
  /** Opened from Home's suggestion: starting the assistant clears it, as the builder's chat does. */
  fromSuggestion?: boolean;
  /** The template checked at first (its slug), with `initialWay="template"`: Templates' "Use" on an agent template. */
  initialTemplate?: string;
}

/** Where the new draft opens: its page, on Edit. */
const agentPage = (id: string) => `/agents/${encodeURIComponent(id)}?tab=edit`;

export default function NewAgentDialog({ onClose, initialName = "", initialDescription = "", initialWay, fromSuggestion = false, initialTemplate }: NewAgentDialogProps) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const queryClient = useQueryClient();
  const actions = useMyActions();
  const mayUseTemplates = useMayUse();
  const ids = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const choiceRef = useRef<HTMLFieldSetElement>(null);
  // A conversation opened whose first message did not go out: used again on the next try.
  const opened = useRef<string | null>(null);
  // Focus goes back to the opener when the modal is dismissed (COMPONENTS.md, Dialog). The opener
  // mounts this rather than a Radix trigger, so it is held here: what had focus when it opened.
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null));
  const done = useRef(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(
    () => () => {
      // After Radix's own restore, and only when nothing else took focus (not after a navigation).
      setTimeout(() => {
        if (!done.current && opener?.isConnected && (document.activeElement === document.body || document.activeElement === null)) opener.focus();
      }, 0);
    },
    [opener],
  );

  const defaults = useQuery({
    queryKey: MODEL_DEFAULTS_KEY,
    retry: false,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/model-defaults");
      if (!data) throw error;
      return data;
    },
  });
  const agentModel = defaults.data ? (defaults.data.new_agent_model ?? defaults.data.assistant_model) : undefined;
  const noModel = defaults.data !== undefined && !defaults.data.new_agent_model && !defaults.data.assistant_model;

  const why: Record<StartWay, string | null> = {
    assistant: !actions.has(ASSISTANT_CONVERSE) ? t("agents.new_agent.assistant_not_allowed") : defaults.data && !defaults.data.assistant_model ? t("agents.new_agent.needs_model") : null,
    blank: null,
    template: mayUseTemplates ? null : t("agents.new_agent.template_not_allowed"),
    copy: actions.has(AGENT_COPY) ? null : t("agents.new_agent.copy_not_allowed"),
  };
  const firstWay: StartWay = initialWay && why[initialWay] === null ? initialWay : why.assistant === null ? "assistant" : "blank";

  const [name, setName] = useState(initialName.slice(0, NAME_MAX));
  const [description, setDescription] = useState(initialDescription);
  const [picked, setPicked] = useState<StartWay>(firstWay);
  // The model defaults arrive after the first render: a choice the person did not make follows them.
  const [touched, setTouched] = useState(false);
  const way: StartWay = !touched && why[picked] !== null ? firstWay : picked;
  // Opened on one template: it is checked once the list is read, until the person chooses another.
  const offered = useQuery({ ...startersQuery(client), enabled: initialTemplate !== undefined });
  const preset = initialTemplate === undefined ? undefined : offered.data?.find((s) => s.slug === initialTemplate);
  const [chosenStarter, setStarter] = useState<Starter | null>(null);
  const starter = chosenStarter ?? preset ?? null;
  const [source, setSource] = useState<CopySource | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const robot = useNewRobot();
  // Sent with the create; left out while none is in (the API then picks a free one).
  const robotSeed = robot.seed ?? undefined;
  /** The made agent's robot is not the one sent: its page says another agent took it just before. */
  const tookAnother = (agentId: string, stored: string | undefined) => {
    if (stored !== undefined && robotSeed !== undefined && robotWasTaken(robotSeed, stored)) noteRobotTaken(agentId, robotSeed);
  };
  // What the last Create found missing (validation B: all of it at once, on submit): the name, and the
  // template or agent to copy. With both, the error summary says them and takes focus.
  const [nameMissing, setNameMissing] = useState(false);
  const [choiceMissing, setChoiceMissing] = useState<"template" | "copy" | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const missing = nameMissing || choiceMissing !== null;
  const clearMissing = () => {
    setNameMissing(false);
    setChoiceMissing(null);
    setSummaryOpen(false);
  };
  const nameId = `${ids}-name`;
  const choiceId = `${ids}-choice`;
  const summaryId = `${ids}-summary`;
  // An inline error that appears in the body is scrolled into view with its field (a missing name:
  // the whole field, so the message under the box shows too).
  useEffect(() => {
    if (!missing && !error) return;
    const body = bodyRef.current;
    const target = body?.querySelector('[aria-invalid="true"]')?.parentElement ?? body?.querySelector("[data-inline-error]");
    target?.scrollIntoView?.({ block: "nearest" });
  }, [missing, error]);
  const summary = {
    id: summaryId,
    open: summaryOpen && nameMissing && choiceMissing !== null,
    errors: [
      ...(nameMissing ? [{ id: nameId, message: t("agents.new_agent.name_missing") }] : []),
      ...(choiceMissing ? [{ id: choiceId, message: t(`agents.new_agent.${choiceMissing}_missing`) }] : []),
    ],
  };

  const trimmed = name.trim();
  const formFirst = way === "template" && starter !== null && !makesHere(starter, trimmed, i18n.language);

  const close = () => {
    if (!busy) onClose();
  };

  /** Writes the description as the new draft's purpose; the draft exists either way. */
  const keepPurpose = async (agentId: string, etag: string | null) => {
    const purpose = description.trim();
    if (purpose === "") return;
    await client
      .PATCH("/v1/agents/{agent_id}", { params: { path: { agent_id: agentId }, header: { "if-match": etag ?? "" } }, body: { purpose } })
      .catch(() => undefined);
  };

  const startAssistant = async () => {
    let conversationId = opened.current;
    if (!conversationId) {
      const created = await client.POST("/v1/assistant/conversations", { body: { mode: "build_agent" } });
      if (!created.data) throw created.error;
      conversationId = created.data.id;
      opened.current = conversationId;
    }
    const about = description.trim();
    const text = about === "" ? t("agents.new_agent.assistant_message", { name: trimmed }) : t("agents.new_agent.assistant_message_described", { name: trimmed, description: about });
    const sent = await client.POST("/v1/assistant/conversations/{conversation_id}/messages", { params: { path: { conversation_id: conversationId } }, body: { text } });
    if (!sent.data) throw sent.error;
    // The builder's chat shows it at once, though the engine stores it only when the turn ends (oaf-ui#123).
    rememberUnstored(conversationId, text, 0);
    if (fromSuggestion) {
      // Built: Home stops offering it. A failed clear leaves it offered.
      void client
        .PUT("/v1/assistant/profile", { body: { question_asked: false, suggestion: null } })
        .then(() => queryClient.invalidateQueries({ queryKey: PROFILE_KEY }))
        .catch(() => undefined);
    }
    void queryClient.invalidateQueries({ queryKey: ["assistant"] });
    return agentBuilderPath(conversationId);
  };

  const createBlank = async () => {
    const { data, error: refused, response } = await client.POST("/v1/agents", { body: { name: trimmed, avatar_seed: robotSeed }, headers: { "Accept-Language": i18n.language } });
    if (!data) throw refused;
    tookAnother(data.id, data.avatar_seed);
    await keepPurpose(data.id, response.headers.get("etag"));
    return agentPage(data.id);
  };

  const fromTemplate = async (chosen: Starter) => {
    if (!makesHere(chosen, trimmed, i18n.language)) {
      // The form shows the robot chosen here, and Back still walks this person's robots.
      if (robot.seed !== null) handOverRobot(chosen.slug, { seed: robot.seed, history: robot.history });
      return `${TEMPLATES_PATH}/${encodeURIComponent(chosen.slug)}?name=${encodeURIComponent(trimmed)}`;
    }
    const draft = { ...firstDraft(chosen, i18n.language), name: trimmed };
    const { data, error: refused } = await client.POST("/v1/starters/{slug}/use", {
      params: { path: { slug: chosen.slug } },
      body: { values: valuesOf(chosen, draft), avatar_seed: robotSeed },
      headers: { "Accept-Language": i18n.language },
    });
    if (!data) throw refused;
    if (data.agents.length === 1) tookAnother(data.agents[0].id, data.agents[0].avatar_seed);
    void queryClient.invalidateQueries({ queryKey: ["workflows"] });
    return data.workflow_id ? `/workflows/${encodeURIComponent(data.workflow_id)}` : agentPage(data.agent_ids[0]);
  };

  const copy = async (from: { id: string }) => {
    // The copy gets a robot of its own (user decision 2026-12-29), the one shown here.
    const { data, error: refused, response } = await client.POST("/v1/agents/{agent_id}/copy", { params: { path: { agent_id: from.id } }, body: { name: trimmed, avatar_seed: robotSeed } });
    if (!data) throw refused;
    tookAnother(data.id, data.avatar_seed);
    await keepPurpose(data.id, response.headers.get("etag"));
    return agentPage(data.id);
  };

  const submit = async () => {
    if (busy) return;
    const noName = trimmed === "";
    const noChoice = way === "template" && !starter ? "template" : way === "copy" && !source ? "copy" : null;
    if (noName || noChoice) {
      setNameMissing(noName);
      setChoiceMissing(noChoice);
      setSummaryOpen(noName && noChoice !== null);
      // Two problems: the summary takes focus (after it is drawn); one: its field does.
      if (noName && noChoice) setTimeout(() => document.getElementById(summaryId)?.focus(), 0);
      else if (noName) nameRef.current?.focus();
      else choiceRef.current?.querySelector<HTMLInputElement>("input")?.focus();
      return;
    }
    clearMissing();
    setBusy(true);
    setError(null);
    try {
      const next = way === "assistant" ? await startAssistant() : way === "blank" ? await createBlank() : way === "template" ? await fromTemplate(starter!) : await copy(source!);
      void queryClient.invalidateQueries({ queryKey: ["agents"] });
      done.current = true;
      onClose();
      navigate(next);
    } catch (thrown) {
      setError(asErrorBody(thrown));
      setBusy(false);
    }
  };

  const submitLabel = busy
    ? t(way === "assistant" ? "agents.new_agent.starting" : way === "copy" ? "agents.new_agent.copying" : "agents.new_agent.creating")
    : t(
        way === "assistant"
          ? "agents.new_agent.submit_assistant"
          : way === "blank"
            ? "agents.new_agent.submit_blank"
            : way === "copy"
              ? "agents.new_agent.submit_copy"
              : formFirst
                ? "agents.new_agent.submit_template_form"
                : "agents.new_agent.submit_template",
      );
  const SubmitIcon = way === "assistant" ? Bot : way === "blank" ? FilePlus2 : way === "copy" ? Copy : LayoutTemplate;
  const nearLimit = name.length >= COUNT_FROM;

  return (
    <CreateDialog
      title={t("agents.new_agent.title")}
      description={t("agents.new_agent.body")}
      bodyLabel={t("agents.new_agent.title")}
      bodyRef={bodyRef}
      bodyTestId="new-agent-body"
      busy={busy}
      status={busy ? submitLabel : ""}
      onClose={close}
      onSubmit={() => void submit()}
      footer={
        <>
          {/* Held only while the agent is made; the busy button beside it says why. */}
          <Button variant="secondary" onClick={close} disabled={busy}>
            {t("ds.cancel")}
          </Button>
          <Button type="submit" busy={busy} busyLabel={t(way === "assistant" ? "ds.busy.starting" : "ds.busy.creating")}>
            <SubmitIcon aria-hidden />
            {submitLabel}
          </Button>
        </>
      }
    >
      {/* No model to build with: a warning notice (the assistant and a blank agent cannot answer yet). */}
      {noModel && (
        <Banner tone="warning" title={t("agents.new_agent.no_model_title")}>
          <p>
            {t("agents.new_agent.no_model_body")}{" "}
            <Link href="/connections" onClick={close} className="text-accent underline underline-offset-4">
              {t("agents.new_agent.connect_provider")}
            </Link>
          </p>
        </Banner>
      )}
      <ErrorSummary {...summary} />
      <Field
        id={nameId}
        label={t("agents.new_agent.name")}
        mark={t("agents.new_agent.required")}
        error={nameMissing ? t("agents.new_agent.name_missing") : undefined}
        announceError={!summary.open}
        description={nearLimit ? t("agents.new_agent.name_count", { used: name.length, max: NAME_MAX }) : undefined}
      >
        {(p) => (
          <Input
            {...p}
            ref={nameRef}
            required
            aria-required
            autoFocus
            autoComplete="off"
            maxLength={NAME_MAX}
            placeholder={t("agents.new_agent.name_placeholder")}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (nameMissing && e.target.value.trim() !== "") {
                setNameMissing(false);
                setSummaryOpen(false);
              }
            }}
          />
        )}
      </Field>
      {way === "assistant" ? (
        <p className="text-sm text-fg-muted">{t("agents.new_agent.assistant_robot")}</p>
      ) : (
        <div className="grid gap-stack-sm">
          <span id={`${ids}-robot`} className="text-sm font-medium text-fg">
            {t("agents.new_agent.robot")}
          </span>
          <RobotRow
            agentId=""
            labelledBy={`${ids}-robot`}
            disabled={busy}
            // A copy keeps the original's picture: its robot shows only where there is none.
            idle={t(way === "copy" && source?.pictured ? "agents.new_agent.robot_hint_picture" : "agents.new_agent.robot_hint")}
            {...robot}
          />
        </div>
      )}
      <Field
        label={t("agents.new_agent.description")}
        mark={t("agents.new_agent.optional")}
        description={t(way === "assistant" ? "agents.new_agent.description_hint_assistant" : "agents.new_agent.description_hint_other")}
      >
        {(p) => <Textarea {...p} rows={2} maxLength={20_000} placeholder={t("agents.new_agent.description_placeholder")} value={description} onChange={(e) => setDescription(e.target.value)} />}
      </Field>
      <fieldset className="grid gap-2">
        <legend className="mb-stack-sm text-sm font-medium text-fg">{t("agents.new_agent.how")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(["assistant", "blank", "template", "copy"] as const).map((option) => (
            <ChoiceCard
              key={option}
              name={`${ids}-way`}
              checked={way === option}
              disabled={busy || why[option] !== null}
              title={t(`agents.new_agent.${option}`)}
              description={why[option] ?? t(`agents.new_agent.${option}_body`)}
              onChange={() => {
                setTouched(true);
                setPicked(option);
                clearMissing();
                setError(null);
              }}
            />
          ))}
        </div>
      </fieldset>
      {way === "template" && (
        <TemplateChoice
          fieldsetRef={choiceRef}
          id={choiceId}
          chosen={starter}
          disabled={busy}
          missing={choiceMissing === "template"}
          announce={!summary.open}
          formFirst={formFirst}
          onChoose={(s) => {
            setStarter(s);
            clearMissing();
          }}
        />
      )}
      {way === "copy" && (
        <CopyChoice
          fieldsetRef={choiceRef}
          id={choiceId}
          chosen={source}
          disabled={busy}
          missing={choiceMissing === "copy"}
          announce={!summary.open}
          onChoose={(a) => {
            setSource(a);
            clearMissing();
            if (trimmed === "") setName(t("agents.profile.copy_default_name", { name: a.name }).slice(0, NAME_MAX));
          }}
        />
      )}
      {/* A template sets its own model and a copy keeps its original's: the line is for the other two. */}
      {agentModel && (way === "assistant" || way === "blank") && <p className="text-sm text-fg-muted">{t("agents.new_agent.model_line", { model: agentModel.model_name })}</p>}
      {error && (
        <div data-inline-error="" className="scroll-my-4">
          <ApiErrorMessage error={error} />
        </div>
      )}
    </CreateDialog>
  );
}

/** A starter is made here when it makes an agent and needs nothing but the name. */
function makesHere(starter: Starter, name: string, language: string): boolean {
  return starter.kind === "agent" && isComplete(starter, { ...firstDraft(starter, language), name });
}

/** The agent to copy: its name, and whether it has a picture (the copy keeps it). */
interface CopySource {
  id: string;
  name: string;
  pictured: boolean;
}

/** A missing choice, as a field's error (icon, field-error colour, said when it appears after Create). */
function ChoiceError({ id, text, announce }: { id: string; text: string; announce: boolean }) {
  return (
    <div data-inline-error="" className="scroll-my-4">
      <FieldError id={id} announce={announce}>
        {text}
      </FieldError>
    </div>
  );
}

function TemplateChoice({
  fieldsetRef,
  id,
  chosen,
  disabled,
  missing,
  announce,
  formFirst,
  onChoose,
}: {
  fieldsetRef: Ref<HTMLFieldSetElement>;
  /** The group's id, so the error summary's link can take focus to it. */
  id: string;
  announce: boolean;
  chosen: Starter | null;
  disabled: boolean;
  missing: boolean;
  formFirst: boolean;
  onChoose(starter: Starter): void;
}) {
  const t = useT();
  const { i18n } = useTranslation();
  const starters = useQuery(startersQuery(useApi()));
  // Only the templates that make an agent: a workflow template belongs to New workflow.
  const agents = starters.data?.filter((s) => s.kind === "agent");
  const ids = useId();
  // A template checked when the modal opened (Templates' "Use") is scrolled into the list's view.
  const list = useRef<HTMLDivElement>(null);
  const shown = starters.data !== undefined;
  useEffect(() => {
    if (shown) list.current?.querySelector("input:checked")?.closest("label")?.scrollIntoView?.({ block: "nearest" });
  }, [shown, chosen?.slug]);
  return (
    <fieldset ref={fieldsetRef} id={id} tabIndex={-1} className="grid gap-2" aria-describedby={missing ? `${ids}-err` : undefined}>
      <legend className="mb-stack-sm text-sm font-medium text-fg">{t("agents.new_agent.templates")}</legend>
      {starters.isError && <ApiErrorMessage error={asErrorBody(starters.error)} />}
      {starters.isPending && <Loading skeleton={<ChoiceSkeleton />} />}
      {agents?.length === 0 && <p className="text-sm text-fg-muted">{t("agents.new_agent.no_templates")}</p>}
      {agents && agents.length > 0 && (
        <div ref={list} className="grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2">
          {agents.map((s) => (
            <ChoiceCard
              key={s.slug}
              name={`${ids}-template`}
              checked={chosen?.slug === s.slug}
              disabled={disabled}
              title={local(s.title, i18n.language)}
              description={local(s.summary, i18n.language)}
              lead={<AgentRobotAvatar agentId={templateRobotId(s)} robotSeed={templateRobotId(s)} size={24} />}
              onChange={() => onChoose(s)}
            />
          ))}
        </div>
      )}
      {missing && <ChoiceError id={`${ids}-err`} announce={announce} text={t("agents.new_agent.template_missing")} />}
      {formFirst && <p className="text-sm text-fg-muted">{t("agents.new_agent.template_form")}</p>}
    </fieldset>
  );
}

function CopyChoice({
  fieldsetRef,
  id,
  chosen,
  disabled,
  missing,
  announce,
  onChoose,
}: {
  fieldsetRef: Ref<HTMLFieldSetElement>;
  /** The group's id, so the error summary's link can take focus to it. */
  id: string;
  announce: boolean;
  chosen: { id: string; name: string } | null;
  disabled: boolean;
  missing: boolean;
  onChoose(agent: CopySource): void;
}) {
  const t = useT();
  const client = useApi();
  const ids = useId();
  const [search, setSearch] = useState("");
  // Read once typing stops, not on each key (`useSettled`).
  const q = useSettled(search);
  // Drafts and published agents alike: `listAgents` with no `state` lists both. `listAgents` may answer
  // a short or empty page with more after it (it filters what this person may see after reading), so
  // an empty page is read on from (`readPage`) and "Show more" offers the rest: "No agent matches" is
  // said only when nothing follows.
  const pages = useInfiniteQuery({
    queryKey: ["agents", { q, limit: COPY_CHOICES, copy: true }],
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: { next_cursor?: string | null }) => last.next_cursor ?? undefined,
    queryFn: (query) =>
      readPage(
        async (cursor, signal) => {
          const { data, error } = await client.GET("/v1/agents", { params: { query: { limit: COPY_CHOICES, cursor, q: q === "" ? undefined : q } }, signal });
          if (!data) throw error;
          return data;
        },
        query.pageParam,
        { query },
      ),
  });
  const choices = pages.data?.pages.flatMap((page) => page.items);
  return (
    <fieldset ref={fieldsetRef} id={id} tabIndex={-1} className="grid gap-2" aria-describedby={missing ? `${ids}-err` : `${ids}-note`}>
      <legend className="mb-stack-sm text-sm font-medium text-fg">{t("agents.new_agent.copy_from")}</legend>
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-muted" />
        <Input type="search" aria-label={t("agents.new_agent.copy_search")} placeholder={t("agents.new_agent.copy_search")} className="pl-9" value={search} disabled={disabled} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {pages.isError && <ApiErrorMessage error={asErrorBody(pages.error)} />}
      {pages.isPending && <Loading skeleton={<ChoiceSkeleton />} />}
      {choices?.length === 0 && (pages.hasNextPage ? <NothingHereYet /> : <p className="text-sm text-fg-muted">{t("agents.new_agent.copy_none")}</p>)}
      {choices && choices.length > 0 && (
        <div className="grid max-h-44 gap-2 overflow-y-auto">
          {choices.map((a) => (
            <ChoiceCard
              key={a.id}
              name={`${ids}-source`}
              checked={chosen?.id === a.id}
              disabled={disabled}
              title={a.name}
              description={a.state === "published" ? (a.current_version ? t("agents.list.published_version", { version: a.current_version }) : t("agents.list.published")) : t("agents.list.draft")}
              onChange={() => onChoose({ id: a.id, name: a.name, pictured: (a.avatar_file_id ?? null) !== null })}
            />
          ))}
        </div>
      )}
      {pages.hasNextPage && (
        <Button variant="secondary" className="justify-self-start" disabled={disabled} busy={pages.isFetchingNextPage} busyLabel={t("ds.busy.loading")} onClick={() => void pages.fetchNextPage()}>
          {t("agents.new_agent.copy_more")}
        </Button>
      )}
      {missing ? <ChoiceError id={`${ids}-err`} announce={announce} text={t("agents.new_agent.copy_missing")} /> : <p id={`${ids}-note`} className="text-sm text-fg-muted">{t("agents.new_agent.copy_note")}</p>}
    </fieldset>
  );
}

/** The shape of the choice cards while their list is read: two neutral blocks (decoration). */
function ChoiceSkeleton() {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <Skeleton className="h-16 rounded-lg" />
      <Skeleton className="h-16 rounded-lg" />
    </div>
  );
}
