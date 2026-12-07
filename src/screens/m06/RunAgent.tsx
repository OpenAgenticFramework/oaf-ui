// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Run a published agent** (OpenAgenticFramework#593; M09 `startRun`, M06 *Amendments (2026-11-27,
 * OpenAgenticFramework#593)*).
 *
 * - An agent that declares no input (no `input_schema`, or one that asks for no field) **runs at once**
 *   with no input: one click starts the run and the page links to it.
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
 * `inputSchema` comes from `declaredInput`: until oaf-api serves `input_schema` every agent reads as
 * declaring none, so the button runs it at once; the form appears as soon as the API sends one.
 */
import { Play } from "lucide-react";
import { useRef, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { newId } from "../../api/ids";
import { useApi } from "../../api/react";
import { topLevelRun } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Form } from "../../ds/components/form";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { SchemaForm } from "../../ds/patterns/SchemaForm";
import { fieldsOf, initialValues, readValues, type FieldProblem, type FieldValues, type JsonSchema } from "../../ds/patterns/schemaFormModel";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import type { Agent } from "./agents";

export function RunAgent({
  agent,
  version,
  inputSchema,
  ready = true,
}: {
  agent: Agent;
  version: number;
  inputSchema: JsonSchema | null | undefined;
  /** False until the version's declaration is known, so a quick click cannot run it without one. */
  ready?: boolean;
}) {
  const t = useT();
  const client = useApi();
  const fields = fieldsOf(inputSchema);
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<FieldValues>({});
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
          // No input at all for an agent that declares none (M06 #593 point 2), not an empty message.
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
      return true;
    } catch (thrown) {
      setError(asErrorBody(thrown));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    const read = readValues(fields, values);
    setProblems(read.problems);
    if (Object.keys(read.problems).length > 0) return;
    if (await start(read.value)) setOpen(false);
  };

  return (
    <>
      <Button
        size="sm"
        disabled={busy || !ready}
        onClick={() => {
          setStarted(null);
          if (fields.length === 0) {
            void start(undefined);
            return;
          }
          setValues(initialValues(fields, inputSchema));
          setProblems({});
          setError(null);
          setOpen(true);
        }}
      >
        <Play aria-hidden />
        {t("agents.profile.run")}
      </Button>
      {started && (
        <p role="status" data-testid="run-started" className="order-last basis-full text-sm text-fg">
          {t("agents.profile.run_started")}{" "}
          <Link href={`/runs/${encodeURIComponent(started)}`} className="font-medium text-accent underline underline-offset-4">
            {t("agents.profile.run_open")}
          </Link>
        </p>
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
            <DialogDescription>{t("agents.profile.run_body")}</DialogDescription>
            <Form
              id="run-agent-form"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <SchemaForm fields={fields} values={values} problems={problems} onChange={setValues} disabled={busy} />
            </Form>
            {error && <ApiErrorMessage error={error} />}
            <DialogFooter>
              <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
                {t("ds.cancel")}
              </Button>
              <Button type="submit" form="run-agent-form" disabled={busy}>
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
