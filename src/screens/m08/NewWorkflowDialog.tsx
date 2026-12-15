// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **New workflow** (oaf-ui#121; decision 27, proposal v1 §3.1 and §4.8): the one way to create a
 * workflow, built like the New agent modal (`m06/NewAgentDialog`, oaf-ui#98). The workflows list's
 * header and empty state, the navigation drawer, `/workflows/new` and `/workflows/build` (the builder's
 * retired start page) all open it, over the page they are on. It loads lazily with its own words.
 *
 * How to start, as three radio cards; the primary button says what happens:
 *
 * - **With the assistant** (the default when this role may use it and there is a model): the workflow
 *   in a sentence (required) and, if wanted, a name. Opens a `build_workflow` conversation, turns its
 *   "build and publish without asking" switch on first when chosen, and sends the sentence as its
 *   first message (with the name, when one was given), then goes to the builder
 *   (`/workflows/build/<id>`), exactly as the start page did. A conversation the message failed to
 *   reach is used again on retry, so a second try leaves no empty one behind.
 * - **Blank**: `createWorkflow` with the name and the short description; the creator holds the new
 *   draft's edit lock. Lands on the workflow page, on Edit.
 * - **From a template**: the workflow templates, inline. One that asks only for its name is made here
 *   (`useStarter`) and lands on that workflow; any other opens its form at `/templates/<slug>` with the
 *   name filled in.
 *
 * An option this role may not use is disabled with its reason; the service decides either way. Errors
 * show inline; a missing name, sentence or template is a field error, and focus goes to it.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, FilePlus2, LayoutTemplate } from "lucide-react";
import { useEffect, useId, useRef, useState, type Ref } from "react";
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
import words from "../../i18n/lazy/newWorkflow.json";
import { navigate } from "../../shell/router";
import { MODEL_DEFAULTS_KEY } from "../m04/modelOptions";
import { ASSISTANT_CONVERSE, BUILD_WORKFLOW_PATH, rememberUnstored } from "../m15/assistant";
import { BuildWithoutAskingStart, switchOnBeforeFirstMessage } from "../m15/buildWithoutAsking";
import { firstDraft, isComplete, local, startersQuery, TEMPLATES_PATH, useMayUse, valuesOf, type Starter } from "../starters/starters";

addCatalogue(words);

export const NAME_MAX = 120;
/** The count appears from here on, so it is there before the limit stops the typing. */
const COUNT_FROM = 100;

export type WorkflowStartWay = "assistant" | "blank" | "template";
const WAYS: readonly WorkflowStartWay[] = ["assistant", "blank", "template"];

export interface NewWorkflowDialogProps {
  onClose(): void;
  /** The option checked at first, when it is available. */
  initialWay?: WorkflowStartWay;
}

/** Where a new draft opens: its page, on Edit. */
const workflowPage = (id: string) => `/workflows/${encodeURIComponent(id)}?tab=edit`;

export default function NewWorkflowDialog({ onClose, initialWay }: NewWorkflowDialogProps) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const queryClient = useQueryClient();
  const actions = useMyActions();
  const mayUseTemplates = useMayUse();
  const ids = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const sentenceRef = useRef<HTMLTextAreaElement>(null);
  const choiceRef = useRef<HTMLFieldSetElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  // A conversation opened whose first message did not go out: used again on the next try.
  const opened = useRef<string | null>(null);
  // Focus goes back to the opener when the modal is dismissed (COMPONENTS.md, Dialog), as New agent does.
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null));
  const done = useRef(false);
  useEffect(
    () => () => {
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

  const why: Record<WorkflowStartWay, string | null> = {
    assistant: !actions.has(ASSISTANT_CONVERSE)
      ? t("workflows.new_workflow.assistant_not_allowed")
      : defaults.data && !defaults.data.assistant_model
        ? t("workflows.new_workflow.needs_model")
        : null,
    blank: null,
    template: mayUseTemplates ? null : t("workflows.new_workflow.template_not_allowed"),
  };
  const firstWay: WorkflowStartWay = initialWay && why[initialWay] === null ? initialWay : why.assistant === null ? "assistant" : "blank";

  const [name, setName] = useState("");
  const [sentence, setSentence] = useState("");
  const [description, setDescription] = useState("");
  const [picked, setPicked] = useState<WorkflowStartWay>(firstWay);
  // The model defaults arrive after the first render: a choice the person did not make follows them.
  const [touched, setTouched] = useState(false);
  const way: WorkflowStartWay = !touched && why[picked] !== null ? firstWay : picked;
  const [withoutAsking, setWithoutAsking] = useState(false);
  const [starter, setStarter] = useState<Starter | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [missing, setMissing] = useState<"name" | "sentence" | "template" | null>(null);
  useEffect(() => {
    if (!missing && !error) return;
    const body = bodyRef.current;
    const target = body?.querySelector('[aria-invalid="true"]')?.parentElement ?? body?.querySelector("[data-inline-error]");
    target?.scrollIntoView?.({ block: "nearest" });
  }, [missing, error]);

  const trimmed = name.trim();
  const assistant = way === "assistant";
  const formFirst = way === "template" && starter !== null && !makesHere(starter, trimmed, i18n.language);

  const close = () => {
    if (!busy) onClose();
  };

  const startAssistant = async () => {
    let conversationId = opened.current;
    if (!conversationId) {
      const created = await client.POST("/v1/assistant/conversations", { body: { mode: "build_workflow" } });
      if (!created.data) throw created.error;
      conversationId = created.data.id;
      // The build's switch goes on before its first message, so that request already runs under it.
      if (withoutAsking) await switchOnBeforeFirstMessage(client, conversationId);
      opened.current = conversationId;
    }
    const about = sentence.trim();
    const text = trimmed === "" ? about : t("workflows.new_workflow.assistant_message", { name: trimmed, sentence: about });
    const sent = await client.POST("/v1/assistant/conversations/{conversation_id}/messages", { params: { path: { conversation_id: conversationId } }, body: { text } });
    if (!sent.data) throw sent.error;
    // The builder's chat shows it at once, though the engine stores it only when the turn ends (oaf-ui#123).
    rememberUnstored(conversationId, text, 0);
    void queryClient.invalidateQueries({ queryKey: ["assistant"] });
    return `${BUILD_WORKFLOW_PATH}/${encodeURIComponent(conversationId)}`;
  };

  const createBlank = async () => {
    const { data, error: refused } = await client.POST("/v1/workflows", { body: { name: trimmed, description: description.trim() } });
    if (!data) throw refused;
    return workflowPage(data.id);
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
    void queryClient.invalidateQueries({ queryKey: ["agents"] });
    return data.workflow_id ? workflowPage(data.workflow_id) : `/agents/${encodeURIComponent(data.agent_ids[0])}`;
  };

  const submit = async () => {
    if (busy) return;
    if (assistant && sentence.trim() === "") {
      setMissing("sentence");
      sentenceRef.current?.focus();
      return;
    }
    if (!assistant && trimmed === "") {
      setMissing("name");
      nameRef.current?.focus();
      return;
    }
    if (way === "template" && !starter) {
      setMissing("template");
      choiceRef.current?.querySelector<HTMLInputElement>("input")?.focus();
      return;
    }
    setMissing(null);
    setBusy(true);
    setError(null);
    try {
      const next = assistant ? await startAssistant() : way === "blank" ? await createBlank() : await fromTemplate(starter!);
      void queryClient.invalidateQueries({ queryKey: ["workflows"] });
      done.current = true;
      onClose();
      navigate(next);
    } catch (thrown) {
      // What was typed stays: a refusal costs a correction, not a retype.
      setError(asErrorBody(thrown));
      setBusy(false);
    }
  };

  const submitLabel = busy
    ? t(assistant ? "workflows.new_workflow.starting" : "workflows.new_workflow.creating")
    : t(
        assistant
          ? "workflows.new_workflow.submit_assistant"
          : way === "blank"
            ? "workflows.new_workflow.submit_blank"
            : formFirst
              ? "workflows.new_workflow.submit_template_form"
              : "workflows.new_workflow.submit_template",
      );
  const SubmitIcon = assistant ? Bot : way === "blank" ? FilePlus2 : LayoutTemplate;
  const nearLimit = name.length >= COUNT_FROM;
  const nameHint = nearLimit ? t("workflows.new_workflow.name_count", { used: name.length, max: NAME_MAX }) : assistant ? t("workflows.new_workflow.name_hint_assistant") : undefined;

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && close()}>
      <DialogContent
        // As New agent: header and footer stay put and only the body scrolls inside the 90vh cap; below
        // 640 px a bottom sheet, its footer above the safe-area inset.
        className="flex max-w-2xl flex-col gap-0 overflow-hidden p-0 max-sm:top-auto max-sm:bottom-0 max-sm:max-h-[90dvh] max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none"
        onInteractOutside={(e) => busy && e.preventDefault()}
        onEscapeKeyDown={(e) => busy && e.preventDefault()}
      >
        <div className="grid shrink-0 gap-1 border-b border-border px-6 pt-6 pr-12 pb-4 max-sm:px-4 max-sm:pt-4">
          <DialogTitle>{t("workflows.new_workflow.title")}</DialogTitle>
          <DialogDescription>{t("workflows.new_workflow.body")}</DialogDescription>
        </div>
        <Form
          className="flex min-h-0 flex-1 flex-col gap-0"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div
            ref={bodyRef}
            tabIndex={0}
            role="region"
            aria-label={t("workflows.new_workflow.title")}
            data-testid="new-workflow-body"
            className="grid min-h-0 flex-1 gap-4 overflow-y-auto px-6 py-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent max-sm:px-4"
          >
            <fieldset className="grid gap-2">
              <legend className="mb-1.5 text-sm font-medium text-fg">{t("workflows.new_workflow.how")}</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {WAYS.map((option) => (
                  <RadioCard
                    key={option}
                    name={`${ids}-way`}
                    checked={way === option}
                    disabled={busy || why[option] !== null}
                    title={t(`workflows.new_workflow.${option}`)}
                    body={why[option] ?? t(`workflows.new_workflow.${option}_body`)}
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
            {assistant && (
              <Field
                label={<Labelled text={t("workflows.new_workflow.describe")} mark={t("workflows.new_workflow.required")} />}
                error={missing === "sentence" ? t("workflows.new_workflow.describe_missing") : undefined}
                description={t("workflows.new_workflow.describe_hint")}
              >
                {(p) => (
                  <Textarea
                    {...p}
                    ref={sentenceRef}
                    required
                    aria-required
                    autoFocus
                    rows={3}
                    maxLength={20_000}
                    placeholder={t("workflows.new_workflow.describe_placeholder")}
                    value={sentence}
                    onChange={(e) => {
                      setSentence(e.target.value);
                      if (missing === "sentence" && e.target.value.trim() !== "") setMissing(null);
                    }}
                  />
                )}
              </Field>
            )}
            <Field
              label={<Labelled text={t("workflows.new_workflow.name")} mark={t(assistant ? "workflows.new_workflow.optional" : "workflows.new_workflow.required")} />}
              error={missing === "name" ? t("workflows.new_workflow.name_missing") : undefined}
              description={nameHint}
            >
              {(p) => (
                <Input
                  {...p}
                  ref={nameRef}
                  required={!assistant}
                  aria-required={!assistant}
                  autoFocus={!assistant}
                  autoComplete="off"
                  maxLength={NAME_MAX}
                  placeholder={t("workflows.new_workflow.name_placeholder")}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (missing === "name" && e.target.value.trim() !== "") setMissing(null);
                  }}
                />
              )}
            </Field>
            {way === "blank" && (
              <Field
                label={<Labelled text={t("workflows.new_workflow.description")} mark={t("workflows.new_workflow.optional")} />}
                description={t("workflows.new_workflow.description_hint")}
              >
                {(p) => <Textarea {...p} rows={2} maxLength={2_000} placeholder={t("workflows.new_workflow.description_placeholder")} value={description} onChange={(e) => setDescription(e.target.value)} />}
              </Field>
            )}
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
            {assistant && <BuildWithoutAskingStart on={withoutAsking} onChange={setWithoutAsking} disabled={busy} />}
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

/** A workflow template is made here when it needs nothing but the name. */
function makesHere(starter: Starter, name: string, language: string): boolean {
  return isComplete(starter, { ...firstDraft(starter, language), name });
}

function Labelled({ text, mark }: { text: string; mark: string }) {
  return (
    <>
      {text} <span className="font-normal text-fg-muted">{mark}</span>
    </>
  );
}

/** One option as a card, as in New agent: the whole card is the radio's label; the native radio keeps its keyboard. */
function RadioCard({ name, checked, disabled, title, body, onChange }: { name: string; checked: boolean; disabled: boolean; title: string; body: string; onChange(): void }) {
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
    </label>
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
  // Only the templates that make a workflow: an agent template belongs to New agent.
  const workflows = starters.data?.filter((s) => s.kind === "workflow");
  return (
    <fieldset ref={fieldsetRef} className="grid gap-2" aria-describedby={missing ? `${ids}-err` : undefined}>
      <legend className="mb-1.5 text-sm font-medium text-fg">{t("workflows.new_workflow.templates")}</legend>
      {starters.isError && <ApiErrorMessage error={asErrorBody(starters.error)} />}
      {starters.isPending && <p className="text-sm text-fg-muted">{t("shell.loading")}</p>}
      {workflows?.length === 0 && <p className="text-sm text-fg-muted">{t("workflows.new_workflow.no_templates")}</p>}
      {workflows && workflows.length > 0 && (
        <div className="grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2">
          {workflows.map((s) => (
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
      {missing && (
        <p id={`${ids}-err`} data-inline-error="" className="scroll-my-4 text-sm text-danger">
          {t("workflows.new_workflow.template_missing")}
        </p>
      )}
      {formFirst && <p className="text-sm text-fg-muted">{t("workflows.new_workflow.template_form")}</p>}
    </fieldset>
  );
}
