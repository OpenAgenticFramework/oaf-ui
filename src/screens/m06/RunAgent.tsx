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
 * than usual" line after 5 s). Once the run has an id the dialog **stays open on it**: its live status,
 * what it is doing, and its answer, read from the event stream (`LiveRunCard`). That follows section
 * 4.1 (a run is the first message of a conversation: the answer belongs where the question was asked)
 * rather than sending the person to the run page; the page is one link away. Closed early, the same
 * card stays on the profile, so the run is still in view.
 *
 * `inputSchema` comes from `declaredInput`: while input schemas are off every agent reads as declaring
 * none, so the Message is the only way to give it something to work on.
 */
import { useQueryClient } from "@tanstack/react-query";
import { Play } from "lucide-react";
import { useRef, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { newId } from "../../api/ids";
import { useApi } from "../../api/react";
import { topLevelRun } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { SchemaForm } from "../../ds/patterns/SchemaForm";
import { fieldsOf, initialValues, readValues, type FieldProblem, type FieldValues, type JsonSchema } from "../../ds/patterns/schemaFormModel";
import { useT } from "../../i18n";
import { LiveRunCard, RunStarting } from "../m09/LiveRun";
import type { Agent } from "./agents";
import { RUN_INPUT_FIELD } from "./runInput";
import { addCatalogue } from "../../i18n/lazy";
import liveRunWords from "../../i18n/lazy/liveRun.json";

addCatalogue(liveRunWords);

export function RunAgent({
  agent,
  version,
  inputSchema,
  ready = true,
  label,
}: {
  agent: Agent;
  version: number;
  inputSchema: JsonSchema | null | undefined;
  /** False until the version's declaration is known, so a quick click cannot run it without one. */
  ready?: boolean;
  /** The button's words when "Run" alone would not say enough (the agent page: "Run with the input form"). */
  label?: string;
}) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const fields = fieldsOf(inputSchema);
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<FieldValues>({});
  const [message, setMessage] = useState("");
  const [problems, setProblems] = useState<Record<string, FieldProblem>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [started, setStarted] = useState<string | null>(null);
  // One key per distinct input: a retry of the same request reuses it, a changed input gets a new one.
  const attempt = useRef<{ body: string; key: string } | null>(null);

  const start = async (input: Record<string, unknown> | undefined): Promise<boolean> => {
    const body = JSON.stringify(input ?? null);
    if (attempt.current?.body !== body) attempt.current = { body, key: newId() };
    setBusy(true);
    setError(null);
    try {
      const { data: run, error: refused } = await client.POST("/v1/runs", {
        headers: { "Idempotency-Key": attempt.current.key },
        body: topLevelRun({
          definition: { kind: "agent", id: agent.id, version },
          // No input at all when nothing was given (M06 #593 point 2), not an empty message.
          ...(input === undefined ? {} : { input }),
          test: false,
        }),
      });
      if (!run) {
        setError(asErrorBody(refused));
        return false;
      }
      setStarted(run.id);
      attempt.current = null;
      // The runs list and the agent's Runs tab show it from now on.
      void queryClient.invalidateQueries({ queryKey: ["runs"] });
      return true;
    } catch (thrown) {
      setError(asErrorBody(thrown));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (fields.length === 0) {
      const given = message.trim() === "" ? undefined : { [RUN_INPUT_FIELD]: message };
      await start(given);
      return;
    }
    const read = readValues(fields, values);
    setProblems(read.problems);
    if (Object.keys(read.problems).length > 0) return;
    await start(read.value);
  };

  return (
    <>
      <Button
        size="sm"
        disabled={busy || !ready}
        onClick={() => {
          setStarted(null);
          setMessage("");
          setValues(initialValues(fields, inputSchema));
          setProblems({});
          setError(null);
          setOpen(true);
        }}
      >
        <Play aria-hidden />
        {label ?? t("agents.profile.run")}
      </Button>
      {/* Closed while (or after) it ran: the run stays in view on the profile, live. */}
      {started && !open && (
        <div data-testid="run-started" className="order-last basis-full">
          <LiveRunCard runId={started} />
        </div>
      )}
      {!open && error && (
        <div className="order-last basis-full">
          <ApiErrorMessage error={error} />
        </div>
      )}
      {open && (
        <Dialog open onOpenChange={(isOpen) => !isOpen && !busy && setOpen(false)}>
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
                <Field label={t("agents.profile.run_message")} description={message.trim() === "" ? t("agents.profile.run_no_input") : undefined}>
                  {(p) => <Textarea {...p} rows={3} value={message} disabled={busy || started !== null} onChange={(e) => setMessage(e.target.value)} />}
                </Field>
              ) : (
                <SchemaForm fields={fields} values={values} problems={problems} onChange={setValues} disabled={busy || started !== null} />
              )}
            </Form>
            {error && <ApiErrorMessage error={error} />}
            {busy && <RunStarting />}
            {started && <LiveRunCard runId={started} />}
            <DialogFooter>
              {started ? (
                <Button variant="secondary" onClick={() => setOpen(false)}>
                  {t("ds.close")}
                </Button>
              ) : (
                <>
                  <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
                    {t("ds.cancel")}
                  </Button>
                  <Button type="submit" form="run-agent-form" disabled={busy} aria-busy={busy}>
                    <Play aria-hidden />
                    {busy ? t("runs.live.starting") : t("agents.profile.run_start")}
                  </Button>
                </>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
