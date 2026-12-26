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
 * - **From a template**: the workflow templates, inline, and no name here. The chosen one opens its own
 *   form at `/templates/<slug>` (oaf-ui#136, the user's decision), the same page as Templates' "Use",
 *   which asks the name once, with its other fields: a workflow is made from a template in one place.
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
import { ChoiceCard } from "../../ds/components/choiceCard";
import { CreateDialog } from "../../ds/components/dialog";
import { Field, FieldError } from "../../ds/components/form";
import { Input, Textarea } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Loading, Skeleton } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/newWorkflow.json";
import { navigate } from "../../shell/router";
import { MODEL_DEFAULTS_KEY } from "../m04/modelOptions";
import { ASSISTANT_CONVERSE, BUILD_WORKFLOW_PATH, rememberUnstored } from "../m15/assistant";
import { BuildWithoutAskingStart, switchOnBeforeFirstMessage } from "../m15/buildWithoutAsking";
import { local, startersQuery, TEMPLATES_PATH, useMayUse, type Starter } from "../starters/starters";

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
  /** The name filled in at first (Home's examples). */
  initialName?: string;
  /** The sentence filled in at first, for the assistant (Home's examples). */
  initialSentence?: string;
}

/** Where a new draft opens: its page, on Edit. */
const workflowPage = (id: string) => `/workflows/${encodeURIComponent(id)}?tab=edit`;

export default function NewWorkflowDialog({ onClose, initialWay, initialName = "", initialSentence = "" }: NewWorkflowDialogProps) {
  const t = useT();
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

  const [name, setName] = useState(initialName.slice(0, NAME_MAX));
  const [sentence, setSentence] = useState(initialSentence);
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

  /** Nothing is made here: the template's own form makes it. */
  const templateForm = (chosen: Starter) => `${TEMPLATES_PATH}/${encodeURIComponent(chosen.slug)}`;

  const submit = async () => {
    if (busy) return;
    if (assistant && sentence.trim() === "") {
      setMissing("sentence");
      sentenceRef.current?.focus();
      return;
    }
    if (way === "blank" && trimmed === "") {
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
      const next = assistant ? await startAssistant() : way === "blank" ? await createBlank() : templateForm(starter!);
      if (way !== "template") void queryClient.invalidateQueries({ queryKey: ["workflows"] });
      done.current = true;
      onClose();
      navigate(next);
    } catch (thrown) {
      // What was typed stays: a refusal costs a correction, not a retype.
      setError(asErrorBody(thrown));
      setBusy(false);
    }
  };

  const busyLabel = t(assistant ? "workflows.new_workflow.starting" : "workflows.new_workflow.creating");
  const idleLabel = t(assistant ? "workflows.new_workflow.submit_assistant" : way === "blank" ? "workflows.new_workflow.submit_blank" : "workflows.new_workflow.submit_template_form");
  // Said by the dialog's status line while the call is out; the button keeps its idle words under its busy face.
  const submitLabel = busy ? busyLabel : idleLabel;
  const SubmitIcon = assistant ? Bot : way === "blank" ? FilePlus2 : LayoutTemplate;
  const nearLimit = name.length >= COUNT_FROM;
  const nameHint = nearLimit ? t("workflows.new_workflow.name_count", { used: name.length, max: NAME_MAX }) : assistant ? t("workflows.new_workflow.name_hint_assistant") : undefined;

  return (
    <CreateDialog
      title={t("workflows.new_workflow.title")}
      description={t("workflows.new_workflow.body")}
      bodyLabel={t("workflows.new_workflow.title")}
      bodyRef={bodyRef}
      bodyTestId="new-workflow-body"
      busy={busy}
      status={busy ? submitLabel : ""}
      onClose={close}
      onSubmit={() => void submit()}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabledReason={busy ? t("ds.disabled.busy") : undefined}>
            {t("ds.cancel")}
          </Button>
          <Button type="submit" busy={busy} busyLabel={busyLabel}>
            <SubmitIcon aria-hidden />
            {idleLabel}
          </Button>
        </>
      }
    >
      <fieldset className="grid gap-2">
        <legend className="mb-stack-sm text-sm font-medium text-fg">{t("workflows.new_workflow.how")}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {WAYS.map((option) => (
            <ChoiceCard
              key={option}
              name={`${ids}-way`}
              checked={way === option}
              disabled={busy || why[option] !== null}
              title={t(`workflows.new_workflow.${option}`)}
              description={why[option] ?? t(`workflows.new_workflow.${option}_body`)}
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
          label={t("workflows.new_workflow.describe")}
          mark={t("workflows.new_workflow.required")}
          error={missing === "sentence" ? t("workflows.new_workflow.describe_missing") : undefined}
          announceError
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
      {way !== "template" && (
        <Field
          label={t("workflows.new_workflow.name")}
          mark={t(assistant ? "workflows.new_workflow.optional" : "workflows.new_workflow.required")}
          error={missing === "name" ? t("workflows.new_workflow.name_missing") : undefined}
          announceError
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
      )}
      {way === "blank" && (
        <Field
          label={t("workflows.new_workflow.description")}
          mark={t("workflows.new_workflow.optional")}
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
    </CreateDialog>
  );
}

function TemplateChoice({
  fieldsetRef,
  chosen,
  disabled,
  missing,
  onChoose,
}: {
  fieldsetRef: Ref<HTMLFieldSetElement>;
  chosen: Starter | null;
  disabled: boolean;
  missing: boolean;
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
      <legend className="mb-stack-sm text-sm font-medium text-fg">{t("workflows.new_workflow.templates")}</legend>
      {starters.isError && <ApiErrorMessage error={asErrorBody(starters.error)} />}
      {starters.isPending && (
        <Loading
          data-testid="templates-loading"
          thing={t("workflows.new_workflow.templates_loading")}
          onRetry={() => void starters.refetch()}
          skeleton={
            <div className="grid gap-2 sm:grid-cols-2">
              {[0, 1, 2, 3].map((n) => (
                <Skeleton key={n} className="h-16 w-full" />
              ))}
            </div>
          }
        />
      )}
      {workflows?.length === 0 && <p className="text-sm text-fg-muted">{t("workflows.new_workflow.no_templates")}</p>}
      {workflows && workflows.length > 0 && (
        <div className="grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2">
          {workflows.map((s) => (
            <ChoiceCard
              key={s.slug}
              name={`${ids}-template`}
              checked={chosen?.slug === s.slug}
              disabled={disabled}
              title={local(s.title, i18n.language)}
              description={local(s.summary, i18n.language)}
              onChange={() => onChoose(s)}
            />
          ))}
        </div>
      )}
      {missing && (
        <div data-inline-error="" className="scroll-my-4">
          <FieldError id={`${ids}-err`} announce>
            {t("workflows.new_workflow.template_missing")}
          </FieldError>
        </div>
      )}
      {chosen && <p className="text-sm text-fg-muted">{t("workflows.new_workflow.template_form")}</p>}
    </fieldset>
  );
}
