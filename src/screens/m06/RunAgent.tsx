// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Run a published agent** (OpenAgenticFramework#593; M09 `startRun`, M06 *Amendments (2026-11-27,
 * OpenAgenticFramework#593)*).
 *
 * - An agent that declares no input (no `input_schema`, or one that asks for no field) opens a dialog
 *   with one free-text **Message**, sent as `input.message` as Test and Try send it. Left empty, the
 *   run starts with no input, and the dialog says so before it starts.
 * - An agent that declares one opens a small form built from it (`SchemaForm`), and the run does not
 *   start until every required field is filled. The service checks the input against the schema again
 *   and its refusal (`request.validation`) is shown as it comes back.
 *
 * The run is of the version the page shows (`version`), never "whatever is live when the request
 * lands", so what the person read is what runs. Each attempt carries one `Idempotency-Key`, kept across
 * a retry of the same input, so a double click starts one run.
 *
 * Shown only to a role with `agent.run` (the profile decides); the service decides every call anyway.
 *
 * **The run is never silent** (proposal v1 sections 4.1–4.3). While `startRun` is out the button says
 * "Starting…" and the dialog shows the starting card (`RunStarting`: a clock, announced, and a "slower
 * than usual" line after 5 s).
 *
 * **The dialog is only the form** (decision 20: a run is never shown in a modal). Once the run has an id
 * the dialog closes. On the agent page the run is handed to the panel's Chat (`onStarted`), where it is a
 * live turn of the published version beside the diagram it moves along. Without a page to take it, the
 * run shows live beside the button (`LiveRunCard`), with the run page one link away.
 *
 * `inputSchema` comes from `declaredInput`: while input schemas are off every agent reads as declaring
 * none, so the Message is the only way to give it something to work on.
 */
import { useQueryClient } from "@tanstack/react-query";
import { Play } from "lucide-react";
import { useId, useRef, useState } from "react";
import { FILES_INPUT_FIELD, admitsFiles, fileNames, withFiles, withoutFiles } from "../../api/attachments";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { newId } from "../../api/ids";
import { useApi } from "../../api/react";
import { topLevelRun } from "../../api/runs";
import { AgentRobotAvatar } from "../../ds/avatar";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { AttachFiles } from "../../ds/patterns/AttachFiles";
import { useAttachments } from "../../ds/patterns/useAttachments";
import { ErrorSummary } from "../../ds/patterns/ErrorSummary";
import { SchemaForm, schemaFieldId } from "../../ds/patterns/SchemaForm";
import { OTHER_INPUT, WHOLE_INPUT, fieldsOf, initialValues, readValues, type FieldProblem, type FieldValues, type JsonSchema, type SchemaField } from "../../ds/patterns/schemaFormModel";
import { useT } from "../../i18n";
import { LiveRunCard, RunStarting } from "../m09/LiveRun";
import { useStartCancel } from "../m09/startCancel";
import type { Agent } from "./agents";
import { RUN_INPUT_FIELD } from "./runInput";
import { addCatalogue } from "../../i18n/lazy";
import liveRunWords from "../../i18n/lazy/liveRun.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";

addCatalogue(liveRunWords);
addCatalogue(agentsScreenWords);

/** A run the dialog started, for the page to show: its id, and what was sent, in words. */
export interface StartedRun {
  runId: string;
  /** One line per field given ("Topic: Licensing"), the message itself, or "" for no input. */
  summary: string;
  /** Cancel run was pressed while it started (oaf-ui#99): its card says it stops as soon as it starts. */
  cancelRequested?: boolean;
  /** Cancel run was pressed and the service did not take the cancel: its card says so. */
  cancelFailed?: boolean;
}

/** The input as the person gave it: each field by its label, or the message itself; attached files by name. */
export function inputSummary(given: Record<string, unknown> | undefined, fields: readonly SchemaField[], filesLabel: string): string {
  if (given === undefined) return "";
  const names = fileNames(given[FILES_INPUT_FIELD]);
  if (names !== null) {
    return [inputSummary(withoutFiles(given), fields, filesLabel), `${filesLabel}: ${names}`].filter((line) => line !== "").join("\n");
  }
  const input = given;
  const entries = Object.entries(input);
  if (fields.length === 0 && entries.length === 1 && entries[0][0] === RUN_INPUT_FIELD && typeof entries[0][1] === "string") return entries[0][1];
  return entries
    .map(([name, value]) => `${fields.find((f) => f.name === name)?.label || name}: ${typeof value === "string" ? value : JSON.stringify(value)}`)
    .join("\n");
}

export function RunAgent({
  agent,
  version,
  inputSchema,
  ready = true,
  label,
  accessibleName,
  openRequest,
  onMessageRun,
  onStarted,
}: {
  agent: Agent;
  version: number;
  inputSchema: JsonSchema | null | undefined;
  /** False until the version's declaration is known, so a quick click cannot run it without one. */
  ready?: boolean;
  /** The button's words when "Run" alone would not say enough (the agent page: "Run…", it opens the form). */
  label?: string;
  /** The button's name for assistive technology when its words do not name the agent ("Run Release notes"). */
  accessibleName?: string;
  /** New by its value: open the form as if the button were pressed (a Run from the agents list or Home). */
  openRequest?: number;
  /**
   * The agent page: with no form declared a message is the run (section 4.1), so Run calls this (Chat, its box
   * focused) instead of opening the free-text dialog. One button either way, so a press while the version is read
   * is never lost to a button swapped under the pointer.
   */
  onMessageRun?: () => void;
  /** The page shows the run (the agent page: in Chat); without it, the run shows beside the button. */
  onStarted?: (run: StartedRun) => void;
}) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const fields = fieldsOf(inputSchema);
  const attachments = useAttachments({ kind: "agent", id: agent.id });
  const takesFiles = admitsFiles(inputSchema);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const [values, setValues] = useState<FieldValues>({});
  const [message, setMessage] = useState("");
  const [problems, setProblems] = useState<Record<string, FieldProblem>>({});
  // Validation B: with 2 or more problems the summary says them and takes focus; with 1, its field does.
  const formId = useId();
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [started, setStarted] = useState<{ runId: string; cancelRequested: boolean; cancelFailed: boolean } | null>(null);
  /** Cancel run while the start is out (oaf-ui#99, option B); the footer's Cancel stays held meanwhile. */
  const starting = useStartCancel();
  // One key per distinct input: a retry of the same request reuses it, a changed input gets a new one.
  const attempt = useRef<{ body: string; key: string } | null>(null);

  const start = async (given: Record<string, unknown> | undefined): Promise<boolean> => {
    // A new start: what the last one left (a press, an unclear card) is put away (oaf-ui#99).
    starting.begin();
    setBusy(true);
    setError(null);
    try {
      const files = takesFiles ? await attachments.upload() : [];
      if (files === null) return false;
      const input = withFiles(given, files);
      const body = JSON.stringify(input ?? null);
      if (attempt.current?.body !== body) attempt.current = { body, key: newId() };
      const key = attempt.current.key;
      const {
        data: run,
        error: refused,
        cancelRequested,
        cancelFailed,
        skipped,
        unclear,
      } = await starting.start(
        () =>
          client.POST("/v1/runs", {
            // Check again (oaf-ui#99) sends this same request with this same key.
            headers: { "Idempotency-Key": key },
            body: topLevelRun({
              definition: { kind: "agent", id: agent.id, version },
              // No input at all when nothing was given (M06 #593 point 2), not an empty message.
              ...(input === undefined ? {} : { input }),
              test: false,
            }),
          }),
        (data) => data.id,
        {
          // A start of this same form still out from before (unclear) is the same run by this key: this one takes it over.
          key,
          // Unclear at first, then found: cancelled already, and shown where a run is read, as any start is.
          onLate: (late) => {
            attempt.current = null;
            setOpen(false);
            handOver(late.data.id, input, late);
          },
          // Unclear at first, then the service said no: nothing started; the card goes and the refusal shows.
          onRefused: (late) => setError(asErrorBody(late)),
        },
      );
      // Cancelled before the request went out: nothing was sent, and the form stays as it was.
      if (skipped) return false;
      // Unclear: the dialog is free again (Cancel closes it); the card stays with Check again and the way to Runs.
      if (unclear) return false;
      if (!run) {
        setError(asErrorBody(refused));
        return false;
      }
      attempt.current = null;
      // The form's work is done: the dialog closes and the run is shown where it is read (decision 20),
      // a cancelled one too, saying it stops as soon as it starts.
      setOpen(false);
      handOver(run.id, input, { cancelRequested, cancelFailed });
      // The runs list and the agent's Runs tab show it from now on.
      void queryClient.invalidateQueries({ queryKey: ["runs"] });
      return true;
    } catch (thrown) {
      setError(asErrorBody(thrown));
      return false;
    } finally {
      // A press that never reached a start goes with this one.
      starting.end();
      setBusy(false);
    }
  };
  // The busy button says what the card says: Cancelling once Cancel run was pressed (oaf-ui#99).
  const startingWord = starting.view.phase === "cancelling" || starting.view.phase === "checking" ? t("ds.busy.cancelling") : t("ds.busy.starting");
  /** The run goes where it is read: the page's Chat, or beside the button. */
  const handOver = (runId: string, input: Record<string, unknown> | undefined, cancel: { cancelRequested: boolean; cancelFailed: boolean }) => {
    if (onStarted) onStarted({ runId, summary: inputSummary(input, fields, t("attach_files.field")), ...cancel });
    else setStarted({ runId, ...cancel });
  };

  const submit = async () => {
    if (fields.length === 0) {
      const given = message.trim() === "" ? undefined : { [RUN_INPUT_FIELD]: message };
      await start(given);
      return;
    }
    const read = readValues(fields, values);
    setProblems(read.problems);
    const marked = Object.keys(read.problems);
    setSummaryOpen(marked.length >= 2);
    if (marked.length > 0) {
      const target = marked.length >= 2 ? `${formId}-summary` : schemaFieldId(formId, marked[0]);
      setTimeout(() => document.getElementById(target)?.focus(), 0);
      return;
    }
    await start(read.value);
  };
  // A field already marked is read again when it loses focus, so a fix clears its message.
  const blurField = (name: string) => {
    if (!(name in problems)) return;
    const now = readValues(fields, values).problems[name];
    setProblems((prev) => {
      const next = { ...prev };
      if (now) next[name] = now;
      else delete next[name];
      return next;
    });
  };
  // A marked field whose value is now fine loses its message as it is typed, not only when it is left:
  // the message going on blur moved what sat under it while the pointer was on its way there, so a click
  // on the next control (a checkbox under a fixed number) landed on nothing. Messages still only appear
  // on submit or blur (validation B).
  const change = (next: FieldValues) => {
    setValues(next);
    const fixed = Object.keys(problems).filter((name) => !readValues(fields, next).problems[name]);
    if (fixed.length === 0) return;
    setProblems((prev) => {
      const kept = { ...prev };
      for (const name of fixed) delete kept[name];
      return kept;
    });
  };
  const marked = Object.entries(problems).filter((entry): entry is [string, FieldProblem] => entry[1] !== undefined);
  const summary = {
    id: `${formId}-summary`,
    open: summaryOpen && marked.length > 0,
    errors: marked.map(([name, problem]) => ({ id: schemaFieldId(formId, name), message: `${fieldLabelOf(fields, name, t)}: ${t(`ds.schema_form.${problem}`)}` })),
  };

  const openForm = () => {
    starting.begin();
    setStarted(null);
    setMessage("");
    setValues(initialValues(fields, inputSchema));
    setProblems({});
    setSummaryOpen(false);
    setError(null);
    attachments.clear();
    setOpen(true);
  };
  // A request from outside opens the form once, when the declaration is known (the person pressed Run elsewhere).
  const [seenOpen, setSeenOpen] = useState<number | undefined>(undefined);
  if (openRequest !== undefined && openRequest !== seenOpen && ready) {
    setSeenOpen(openRequest);
    openForm();
  }
  const close = () => {
    setOpen(false);
    // Cancelled: focus goes back to Run, which opened the form (the dialog has no trigger of its own).
    setTimeout(() => button.current?.focus(), 0);
  };

  return (
    <>
      <Button
        size="sm"
        // Busy while the version's declaration is read (a quick click cannot run it without one), and
        // while the run starts.
        busy={busy || !ready}
        busyLabel={busy ? startingWord : t("ds.busy.loading")}
        ref={button}
        aria-label={accessibleName}
        // A dialog follows unless Run goes to Chat (rev-351 P3-8).
        aria-haspopup={onMessageRun && fields.length === 0 ? undefined : "dialog"}
        onClick={onMessageRun && fields.length === 0 ? onMessageRun : openForm}
      >
        <Play aria-hidden />
        {label ?? t("agents.profile.run")}
      </Button>
      {/* No page to take it: the run shows here, live. */}
      {started && !open && (
        <div data-testid="run-started" className="order-last basis-full">
          <LiveRunCard runId={started.runId} cancelRequested={started.cancelRequested} cancelFailed={started.cancelFailed} answerLeading={<AgentRobotAvatar agentId={agent.id} robotSeed={agent.avatar_seed} pictureFileId={agent.avatar_file_id} size={20} />} />
        </div>
      )}
      {!open && error && (
        <div className="order-last basis-full">
          <ApiErrorMessage error={error} />
        </div>
      )}
      {open && (
        <Dialog open onOpenChange={(isOpen) => !isOpen && !busy && close()}>
          <DialogContent>
            <DialogTitle>{t("agents.profile.run_title", { name: agent.name })}</DialogTitle>
            <DialogDescription>{t(fields.length === 0 ? "agents.profile.run_body_message" : "agents.profile.run_body")}</DialogDescription>
            <Form
              id="run-agent-form"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              {fields.length === 0 ? (
                <Field label={t("agents.profile.run_message")} description={message.trim() === "" && attachments.files.length === 0 ? t("agents.profile.run_no_input") : undefined}>
                  {(p) => <Textarea {...p} rows={3} value={message} disabled={busy} onChange={(e) => setMessage(e.target.value)} />}
                </Field>
              ) : (
                <>
                  <ErrorSummary {...summary} />
                  <SchemaForm
                    fields={fields}
                    values={values}
                    problems={problems}
                    onChange={change}
                    disabled={busy}
                    idPrefix={formId}
                    onFieldBlur={blurField}
                    announceErrors={!summary.open}
                  />
                </>
              )}
              {takesFiles && <AttachFiles attachments={attachments} disabled={busy} />}
            </Form>
            {error && <ApiErrorMessage error={error} />}
            {((busy && !attachments.uploading) || starting.unclear) && <RunStarting cancel={starting.view} />}
            <DialogFooter>
              {/* Held only while the run starts; the busy button beside it says why. */}
              <Button variant="secondary" onClick={close} disabled={busy}>
                {t("ds.cancel")}
              </Button>
              <Button type="submit" form="run-agent-form" busy={busy} busyLabel={startingWord}>
                <Play aria-hidden />
                {t("agents.profile.run_start")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

/** A field's name as its label says it, for the error summary's links. */
function fieldLabelOf(fields: readonly SchemaField[], name: string, t: (key: string) => string): string {
  if (name === WHOLE_INPUT) return t("ds.schema_form.whole_input");
  if (name === OTHER_INPUT) return t("ds.schema_form.other_input");
  return fields.find((field) => field.name === name)?.label || name;
}
