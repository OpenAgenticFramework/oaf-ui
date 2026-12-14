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
 * - **From a template**: the templates, inline. One that makes an agent and asks only for its name is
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
 * Publishing never requires a run first: every way lands on a draft the person can publish when ready.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Copy, FilePlus2, LayoutTemplate, Search } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Input, Textarea } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { cn } from "../../ds/cn";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/newAgent.json";
import { Link, navigate } from "../../shell/router";
import { MODEL_DEFAULTS_KEY } from "../m04/modelOptions";
import { ASSISTANT_CONVERSE, PROFILE_KEY, agentBuilderPath, rememberUnstored } from "../m15/assistant";
import { firstDraft, isComplete, local, startersQuery, TEMPLATES_PATH, useMayUse, valuesOf, type Starter } from "../starters/starters";
import { AGENT_COPY } from "./profile";

addCatalogue(words);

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
}

/** Where the new draft opens: its page, on Edit. */
const agentPage = (id: string) => `/agents/${encodeURIComponent(id)}?tab=edit`;

export default function NewAgentDialog({ onClose, initialName = "", initialDescription = "", initialWay, fromSuggestion = false }: NewAgentDialogProps) {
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
  const [starter, setStarter] = useState<Starter | null>(null);
  const [source, setSource] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [missing, setMissing] = useState<"name" | "template" | "copy" | null>(null);
  // An inline error that appears in the body is scrolled into view with its field (a missing name:
  // the whole field, so the message under the box shows too).
  useEffect(() => {
    if (!missing && !error) return;
    const body = bodyRef.current;
    const target = body?.querySelector('[aria-invalid="true"]')?.parentElement ?? body?.querySelector("[data-inline-error]");
    target?.scrollIntoView?.({ block: "nearest" });
  }, [missing, error]);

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
    const { data, error: refused, response } = await client.POST("/v1/agents", { body: { name: trimmed }, headers: { "Accept-Language": i18n.language } });
    if (!data) throw refused;
    await keepPurpose(data.id, response.headers.get("etag"));
    return agentPage(data.id);
  };

  const fromTemplate = async (chosen: Starter) => {
    if (!makesHere(chosen, trimmed, i18n.language)) return `${TEMPLATES_PATH}/${encodeURIComponent(chosen.slug)}?name=${encodeURIComponent(trimmed)}`;
    const draft = { ...firstDraft(chosen, i18n.language), name: trimmed };
    const { data, error: refused } = await client.POST("/v1/starters/{slug}/use", {
      params: { path: { slug: chosen.slug } },
      body: { values: valuesOf(chosen, draft) },
      headers: { "Accept-Language": i18n.language },
    });
    if (!data) throw refused;
    void queryClient.invalidateQueries({ queryKey: ["workflows"] });
    return data.workflow_id ? `/workflows/${encodeURIComponent(data.workflow_id)}` : agentPage(data.agent_ids[0]);
  };

  const copy = async (from: { id: string }) => {
    const { data, error: refused, response } = await client.POST("/v1/agents/{agent_id}/copy", { params: { path: { agent_id: from.id } }, body: { name: trimmed } });
    if (!data) throw refused;
    await keepPurpose(data.id, response.headers.get("etag"));
    return agentPage(data.id);
  };

  const submit = async () => {
    if (busy) return;
    if (trimmed === "") {
      setMissing("name");
      nameRef.current?.focus();
      return;
    }
    if ((way === "template" && !starter) || (way === "copy" && !source)) {
      setMissing(way);
      choiceRef.current?.querySelector<HTMLInputElement>("input")?.focus();
      return;
    }
    setMissing(null);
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
    <Dialog open onOpenChange={(isOpen) => !isOpen && close()}>
      <DialogContent
        // Header and footer stay put and only the body scrolls inside the 90vh cap, so the primary
        // action is always in view. Below 640 px it is a bottom sheet (COMPONENTS.md, Dialog and Sheet),
        // its footer above the safe-area inset.
        className="flex max-w-2xl flex-col gap-0 overflow-hidden p-0 max-sm:top-auto max-sm:bottom-0 max-sm:max-h-[90dvh] max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none"
        onInteractOutside={(e) => busy && e.preventDefault()}
        onEscapeKeyDown={(e) => busy && e.preventDefault()}
      >
        <div className="grid shrink-0 gap-1 border-b border-border px-6 pt-6 pr-12 pb-4 max-sm:px-4 max-sm:pt-4">
          <DialogTitle>{t("agents.new_agent.title")}</DialogTitle>
          <DialogDescription>{t("agents.new_agent.body")}</DialogDescription>
        </div>
        <Form
          className="flex min-h-0 flex-1 flex-col gap-0"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {/* The one scroll container: reachable from the keyboard, named as the modal is. */}
          <div
            ref={bodyRef}
            tabIndex={0}
            role="region"
            aria-label={t("agents.new_agent.title")}
            data-testid="new-agent-body"
            className="grid min-h-0 flex-1 gap-4 overflow-y-auto px-6 py-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent max-sm:px-4"
          >
            {noModel && (
              <div role="status" className="grid gap-1 rounded-md border border-border bg-surface-muted p-3 text-sm">
                <p className="font-medium text-fg">{t("agents.new_agent.no_model_title")}</p>
                <p className="text-fg-muted">
                  {t("agents.new_agent.no_model_body")}{" "}
                  <Link href="/connections" onClick={close} className="text-accent underline underline-offset-4">
                    {t("agents.new_agent.connect_provider")}
                  </Link>
                </p>
              </div>
            )}
            <Field
              label={<Labelled text={t("agents.new_agent.name")} mark={t("agents.new_agent.required")} />}
              error={missing === "name" ? t("agents.new_agent.name_missing") : undefined}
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
                    if (missing === "name" && e.target.value.trim() !== "") setMissing(null);
                  }}
                />
              )}
            </Field>
            <Field
              label={<Labelled text={t("agents.new_agent.description")} mark={t("agents.new_agent.optional")} />}
              description={t(way === "assistant" ? "agents.new_agent.description_hint_assistant" : "agents.new_agent.description_hint_other")}
            >
              {(p) => <Textarea {...p} rows={2} maxLength={20_000} placeholder={t("agents.new_agent.description_placeholder")} value={description} onChange={(e) => setDescription(e.target.value)} />}
            </Field>
            <fieldset className="grid gap-2">
              <legend className="mb-1.5 text-sm font-medium text-fg">{t("agents.new_agent.how")}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {(["assistant", "blank", "template", "copy"] as const).map((option) => (
                  <RadioCard
                    key={option}
                    name={`${ids}-way`}
                    checked={way === option}
                    disabled={busy || why[option] !== null}
                    title={t(`agents.new_agent.${option}`)}
                    body={why[option] ?? t(`agents.new_agent.${option}_body`)}
                    onChange={() => {
                      setTouched(true);
                      setPicked(option);
                      setMissing(null);
                      setError(null);
                    }}
                  />
                ))}
              </div>
            </fieldset>
            {way === "template" && (
              <TemplateChoice
                fieldsetRef={choiceRef}
                chosen={starter}
                disabled={busy}
                missing={missing === "template"}
                formFirst={formFirst}
                onChoose={(s) => {
                  setStarter(s);
                  setMissing(null);
                }}
              />
            )}
            {way === "copy" && (
              <CopyChoice
                fieldsetRef={choiceRef}
                chosen={source}
                disabled={busy}
                missing={missing === "copy"}
                onChoose={(a) => {
                  setSource(a);
                  setMissing(null);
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
          </div>
          <DialogFooter className="shrink-0 border-t border-border px-6 py-4 max-sm:px-4 max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]">
            <Button variant="secondary" onClick={close} disabled={busy}>
              {t("ds.cancel")}
            </Button>
            <Button type="submit" aria-busy={busy} disabled={busy}>
              <SubmitIcon aria-hidden />
              {submitLabel}
            </Button>
          </DialogFooter>
          <p role="status" className="sr-only">
            {busy ? submitLabel : ""}
          </p>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

/** A starter is made here when it makes an agent and needs nothing but the name. */
function makesHere(starter: Starter, name: string, language: string): boolean {
  return starter.kind === "agent" && isComplete(starter, { ...firstDraft(starter, language), name });
}

function Labelled({ text, mark }: { text: string; mark: string }) {
  return (
    <>
      {text} <span className="font-normal text-fg-muted">{mark}</span>
    </>
  );
}

/**
 * One option as a card: the whole card is the radio's label, and the native radio keeps its keyboard.
 * Its name is the title alone; the line under it is its description (and a disabled one's reason).
 */
function RadioCard({ name, checked, disabled, title, body, onChange, side }: { name: string; checked: boolean; disabled: boolean; title: string; body: string; onChange(): void; side?: ReactNode }) {
  const titleId = useId();
  const bodyId = useId();
  return (
    <label
      className={cn(
        "flex items-start gap-3 rounded-md border border-border bg-surface p-3 text-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent",
        checked && "border-accent bg-accent-subtle",
        disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:border-border-strong",
      )}
    >
      <input type="radio" name={name} className="mt-0.5 size-4 shrink-0 accent-accent" checked={checked} disabled={disabled} aria-labelledby={titleId} aria-describedby={bodyId} onChange={onChange} />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span id={titleId} className="font-medium text-fg">
          {title}
        </span>
        <span id={bodyId} className="text-fg-muted">
          {body}
        </span>
      </span>
      {side}
    </label>
  );
}

function ChoiceError({ id, text }: { id: string; text: string }) {
  return (
    <p id={id} data-inline-error="" className="scroll-my-4 text-sm text-danger">
      {text}
    </p>
  );
}

function TemplateChoice({
  fieldsetRef,
  chosen,
  disabled,
  missing,
  formFirst,
  onChoose,
}: {
  fieldsetRef: Ref<HTMLFieldSetElement>;
  chosen: Starter | null;
  disabled: boolean;
  missing: boolean;
  formFirst: boolean;
  onChoose(starter: Starter): void;
}) {
  const t = useT();
  const { i18n } = useTranslation();
  const starters = useQuery(startersQuery(useApi()));
  const ids = useId();
  return (
    <fieldset ref={fieldsetRef} className="grid gap-2" aria-describedby={missing ? `${ids}-err` : undefined}>
      <legend className="mb-1.5 text-sm font-medium text-fg">{t("agents.new_agent.templates")}</legend>
      {starters.isError && <ApiErrorMessage error={asErrorBody(starters.error)} />}
      {starters.isPending && <p className="text-sm text-fg-muted">{t("shell.loading")}</p>}
      {starters.data?.length === 0 && <p className="text-sm text-fg-muted">{t("agents.new_agent.no_templates")}</p>}
      {starters.data && starters.data.length > 0 && (
        <div className="grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2">
          {starters.data.map((s) => (
            <RadioCard
              key={s.slug}
              name={`${ids}-template`}
              checked={chosen?.slug === s.slug}
              disabled={disabled}
              title={local(s.title, i18n.language)}
              body={local(s.summary, i18n.language)}
              onChange={() => onChoose(s)}
            />
          ))}
        </div>
      )}
      {missing && <ChoiceError id={`${ids}-err`} text={t("agents.new_agent.template_missing")} />}
      {formFirst && <p className="text-sm text-fg-muted">{t("agents.new_agent.template_form")}</p>}
    </fieldset>
  );
}

function CopyChoice({
  fieldsetRef,
  chosen,
  disabled,
  missing,
  onChoose,
}: {
  fieldsetRef: Ref<HTMLFieldSetElement>;
  chosen: { id: string; name: string } | null;
  disabled: boolean;
  missing: boolean;
  onChoose(agent: { id: string; name: string }): void;
}) {
  const t = useT();
  const client = useApi();
  const ids = useId();
  const [search, setSearch] = useState("");
  const q = search.trim();
  // Drafts and published agents alike: `listAgents` with no `state` lists both.
  const agents = useQuery({
    queryKey: ["agents", { q, limit: COPY_CHOICES }],
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/agents", { params: { query: { limit: COPY_CHOICES, q: q === "" ? undefined : q } } });
      if (!data) throw error;
      return data.items;
    },
  });
  return (
    <fieldset ref={fieldsetRef} className="grid gap-2" aria-describedby={missing ? `${ids}-err` : `${ids}-note`}>
      <legend className="mb-1.5 text-sm font-medium text-fg">{t("agents.new_agent.copy_from")}</legend>
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-muted" />
        <Input type="search" aria-label={t("agents.new_agent.copy_search")} placeholder={t("agents.new_agent.copy_search")} className="pl-9" value={search} disabled={disabled} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {agents.isError && <ApiErrorMessage error={asErrorBody(agents.error)} />}
      {agents.isPending && <p className="text-sm text-fg-muted">{t("shell.loading")}</p>}
      {agents.data?.length === 0 && <p className="text-sm text-fg-muted">{t("agents.new_agent.copy_none")}</p>}
      {agents.data && agents.data.length > 0 && (
        <div className="grid max-h-44 gap-2 overflow-y-auto">
          {agents.data.map((a) => (
            <RadioCard
              key={a.id}
              name={`${ids}-source`}
              checked={chosen?.id === a.id}
              disabled={disabled}
              title={a.name}
              body={a.state === "published" ? (a.current_version ? t("agents.list.published_version", { version: a.current_version }) : t("agents.list.published")) : t("agents.list.draft")}
              onChange={() => onChoose({ id: a.id, name: a.name })}
            />
          ))}
        </div>
      )}
      {missing ? <ChoiceError id={`${ids}-err`} text={t("agents.new_agent.copy_missing")} /> : <p id={`${ids}-note`} className="text-sm text-fg-muted">{t("agents.new_agent.copy_note")}</p>}
    </fieldset>
  );
}
