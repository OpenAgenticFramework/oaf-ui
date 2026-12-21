// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Import agents and workflows from a file** (`/agents/import`, `/workflows/import`, oaf-ui#73).
 *
 * Four steps, and nothing is written before the last of them:
 *
 * 1. **the file**, read in the page. Only "is this an export at all" is checked here; a version this
 *    release cannot read, a file over the service's size limit, one nested too deep and one still
 *    carrying an identifier of the install it came from are each the service's to refuse, because
 *    each has its own thing to do about it.
 * 2. **what it would make**, from `previewDefinitionImport`, which writes nothing: the agents and
 *    workflows by name, **each agent's allowed hosts** where the file names any (so a person sees
 *    what an imported agent may reach before it exists), the service's password warning, and
 *    anything this install does not have.
 * 3. **the blanks**: one connection and one model per blank the file lists. The connection control
 *    offers the connections that fit and links to Connections when none does
 *    (`./ConnectionChoice`, which says why it is no longer the Templates form's own control).
 * 4. **the drafts it made**, each a link, and that they still have to be published.
 *
 * **`missing` is not empty means the import will be refused**, so step 2 says so and offers no
 * Create: the preview reports every missing tool version and step kind at once, which is the whole
 * reason to ask it rather than find out one at a time.
 *
 * **The allowed hosts come from the file, not from the preview.** The preview answers an agent's
 * name; the hosts are in the bundle this page already holds. Which is also why they are shown only
 * when the file has them — an agent that may reach nothing says nothing.
 */
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CircleCheck, FileUp, Lock, TriangleAlert, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { modelOptionsQuery } from "../m04/modelOptions";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { LoadingLabel } from "../../ds/patterns/Loading";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { ADD_CONNECTION_PATH, ConnectionChoice } from "./ConnectionChoice";
import { FileProblemMessage, Refusal } from "./Refusal";
import {
  answersComplete,
  FILE_BYTES_CAP,
  importBody,
  listPath,
  modelFromValue,
  modelValue,
  noAnswers,
  readBundle,
  type Answers,
  type Area,
  type ConnectionBlank,
  type DefinitionBundle,
  type FileProblem,
  type ImportedDefinitions,
  type ImportPreview,
  type ModelBlank,
} from "./portability";

const LINK = "text-accent underline underline-offset-4";
const CARD = "grid gap-2 rounded-lg border border-border bg-surface p-4";

export default function ImportScreen({ area }: { area: Area }) {
  const t = useT();
  const client = useApi();
  const [bundle, setBundle] = useState<DefinitionBundle | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [answers, setAnswers] = useState<Answers>(noAnswers);
  const [made, setMade] = useState<ImportedDefinitions | null>(null);
  const [problem, setProblem] = useState<FileProblem | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [busy, setBusy] = useState(false);
  // "Read the file" pressed with no file chosen: said under the field (validation B), not silence (F-063).
  const [noFile, setNoFile] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const startAgain = () => {
    setBundle(null);
    setPreview(null);
    setAnswers(noAnswers());
    setMade(null);
    setProblem(null);
    setError(null);
    if (input.current) input.current.value = "";
  };

  /** Another file was chosen: what is on screen belongs to the last one, and Create would make it. */
  const chooseAnother = () => {
    setNoFile(false);
    setBundle(null);
    setPreview(null);
    setAnswers(noAnswers());
    setProblem(null);
    setError(null);
  };

  const read = async () => {
    const file = input.current?.files?.[0];
    if (!file) {
      setNoFile(true);
      input.current?.focus();
      return;
    }
    setBusy(true);
    setProblem(null);
    setError(null);
    setPreview(null);
    setBundle(null);
    try {
      if (file.size > FILE_BYTES_CAP) {
        setProblem("file_too_big");
        return;
      }
      const result = readBundle(await file.text());
      if ("problem" in result) {
        setProblem(result.problem);
        return;
      }
      const { data, error: refused } = await client.POST("/v1/definitions/import/preview", { body: { bundle: result.bundle } });
      if (!data) throw refused;
      setBundle(result.bundle);
      setPreview(data);
      setAnswers(noAnswers());
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    if (!bundle || !preview) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/definitions/import", { body: importBody(bundle, preview, answers) });
      if (!data) throw refused;
      setMade(data);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  if (made)
    return (
      <Page width="form">
        <PageHeader title={t("portability.import_title")} />
        <Made made={made} onAgain={startAgain} />
      </Page>
    );

  const missing = preview?.missing ?? [];
  const blocked = missing.length > 0;
  return (
    <Page width="form">
      {/* The page's head is one group, as on the run page: the way back above the title, then what the
          page does, so the shell keeps it beside its menu button on a phone. */}
      <div className="grid gap-stack-xs">
        <Link href={listPath(area)} className="inline-flex w-fit items-center gap-inline-xs text-sm text-fg-muted underline-offset-4 hover:text-fg hover:underline">
          <ArrowLeft aria-hidden className="size-icon-sm" />
          {t(area === "agents" ? "portability.agents" : "portability.workflows")}
        </Link>
        <PageHeader title={t("portability.import_title")} />
        <p className="text-sm text-fg-muted">{t("portability.import_intro")}</p>
      </div>

      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void read();
        }}
      >
        <Field label={t("portability.file_label")} description={t("portability.file_help")} error={noFile ? t("portability.no_file") : undefined} announceError>
          {(p) => <input {...p} ref={input} type="file" accept="application/json,.json" className="text-sm text-fg" disabled={busy} onChange={chooseAnother} />}
        </Field>
        {/* Busy while the file is read and the preview asked for (F-016): the activity tint, a spinner and
            the gerund, focus kept. */}
        <Button type="submit" variant="secondary" className="w-fit" busy={busy && !preview} busyLabel={t("portability.reading_busy")}>
          <FileUp aria-hidden />
          {t("portability.read")}
        </Button>
      </Form>

      {problem && <FileProblemMessage problem={problem} />}
      {error && !preview && <Refusal error={error} />}

      {bundle && preview && (
        <div className="grid gap-4">
          <WillMake preview={preview} bundle={bundle} />
          {blocked && <Missing preview={preview} />}
          {!blocked && <Blanks preview={preview} answers={answers} onAnswers={setAnswers} />}
          {error && <Refusal error={error} />}
          {!blocked && (
            <Button
              className="w-fit"
              busy={busy}
              busyLabel={t("ds.busy.creating")}
              disabledReason={answersComplete(preview, answers) ? undefined : t("portability.blanks_unanswered")}
              onClick={() => void create()}
            >
              <Upload aria-hidden />
              {t("portability.create")}
            </Button>
          )}
        </div>
      )}
    </Page>
  );
}

/** Step 2: what the import would make, and the service's warning about typed values. */
function WillMake({ preview, bundle }: { preview: ImportPreview; bundle: DefinitionBundle }) {
  const t = useT();
  const hostsOf = new Map((bundle.agents ?? []).map((agent) => [agent.name, agent.allowed_hosts ?? []]));
  const secrets = preview.may_hold_secrets ?? [];
  return (
    <>
      <section className={CARD}>
        <h2 className="text-base font-semibold text-fg">{t("portability.will_make")}</h2>
        <p className="text-sm text-fg-muted">{t("portability.will_make_body")}</p>
        {(preview.agents ?? []).length > 0 && (
          <>
            <h3 className="text-sm font-medium text-fg">{t("portability.agents")}</h3>
            <ul className="grid list-disc gap-1 pl-5 text-sm text-fg">
              {(preview.agents ?? []).map((name) => {
                const hosts = hostsOf.get(name) ?? [];
                return (
                  <li key={name} className="wrap-anywhere">
                    {name}
                    {hosts.length > 0 && <span className="block text-fg-muted">{t("portability.may_reach", { hosts: hosts.join(", ") })}</span>}
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {(preview.workflows ?? []).length > 0 && (
          <>
            <h3 className="text-sm font-medium text-fg">{t("portability.workflows")}</h3>
            <ul className="grid list-disc gap-1 pl-5 text-sm text-fg">
              {(preview.workflows ?? []).map((name) => (
                <li key={name} className="wrap-anywhere">
                  {name}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      {secrets.length > 0 && (
        // A warning (F-048): the warning tone with its stripe and its triangle, which tilts once as it
        // arrives; no longer the Needs you teal.
        <section role="alert" data-tone="warning" className="oaf-notice grid gap-2 rounded-lg border border-warning-border bg-warning-bg p-4 text-fg">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <TriangleAlert aria-hidden className="fb-tilt-once size-4 shrink-0 text-warning" />
            {t("portability.secrets_title")}
          </h2>
          <p className="text-sm">{t("portability.secrets_body")}</p>
          <ul className="grid list-disc gap-1 pl-5 text-sm">
            {secrets.map((note) => (
              <li key={note.item} className="wrap-anywhere">
                {t("portability.secrets_of", { name: note.item, places: (note.where ?? []).join(", ") })}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** What this install does not have. Every one at once, which is why the preview is asked. */
function Missing({ preview }: { preview: ImportPreview }) {
  const t = useT();
  return (
    // Blocked, not failed (F-091): nothing went wrong, this server lacks a part. The blocked tone, its
    // stripe and a lock that settles.
    <section role="alert" data-tone="blocked" className="oaf-notice grid gap-2 rounded-lg border border-blocked-border bg-blocked-bg p-4">
      <h2 className="flex items-center gap-2 text-base font-semibold text-fg">
        <Lock aria-hidden className="fb-settle size-4 shrink-0 text-blocked" />
        {t("portability.missing_title")}
      </h2>
      <p className="text-sm text-fg">{t("portability.missing_body")}</p>
      <ul className="grid list-disc gap-1 pl-5 text-sm text-fg">
        {(preview.missing ?? []).map((item) => (
          <li key={`${item.kind}:${item.ref}`} className="wrap-anywhere">
            {t(item.kind === "tool" ? "portability.missing_tool" : "portability.missing_node_kind", { ref: item.ref })}
            {(item.needed_by ?? []).length > 0 && <span className="text-fg-muted"> — {t("portability.needed_by", { names: (item.needed_by ?? []).join(", ") })}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Step 3: one answer per blank, and nothing is sent until every one of them has one. */
function Blanks({ preview, answers, onAnswers }: { preview: ImportPreview; answers: Answers; onAnswers(next: Answers): void }) {
  const t = useT();
  const connections = preview.connections ?? [];
  const models = preview.models ?? [];
  if (connections.length === 0 && models.length === 0) return null;
  return (
    <section className={CARD}>
      <h2 className="text-base font-semibold text-fg">{t("portability.blanks_fill_title")}</h2>
      <p className="text-sm text-fg-muted">{t("portability.blanks_fill_body")}</p>
      {connections.map((blank) => (
        <ConnectionBlankField
          key={blank.name}
          blank={blank}
          value={answers.connections[blank.name] ?? ""}
          onChange={(connectionId) => onAnswers({ ...answers, connections: { ...answers.connections, [blank.name]: connectionId } })}
        />
      ))}
      {models.map((blank) => (
        <ModelBlankField
          key={blank.name}
          blank={blank}
          value={answers.models[blank.name]}
          onChange={(choice) => onAnswers({ ...answers, models: { ...answers.models, [blank.name]: choice } })}
        />
      ))}
    </section>
  );
}

/** What a blank says about itself: who used it, and the kind it needs. */
function blankHelp(t: (key: string, vars?: Record<string, unknown>) => string, blank: { kind?: string | null; used_by?: string[] }): string {
  const lines = [];
  if ((blank.used_by ?? []).length > 0) lines.push(t("portability.blank_used_by", { names: (blank.used_by ?? []).join(", ") }));
  if (blank.kind) lines.push(t("portability.blank_kind", { kind: blank.kind }));
  return lines.join(" ");
}

function ConnectionBlankField({ blank, value, onChange }: { blank: ConnectionBlank; value: string; onChange(connectionId: string): void }) {
  const t = useT();
  return (
    <Field label={blank.name} description={blankHelp(t, blank)}>
      {(control) => <ConnectionChoice control={control} kinds={blank.kind ? [blank.kind] : []} value={value} onChange={onChange} />}
    </Field>
  );
}

/**
 * A model blank: any of this workspace's models, whatever the file's provider kind was.
 *
 * **The provider kind is a hint and not a filter**, which is the service's own rule: a model is a
 * name on a provider, and nothing says an `openai` model cannot be replaced by an `anthropic` one.
 * Filtering on it here would hide the only model a workspace has.
 */
function ModelBlankField({ blank, value, onChange }: { blank: ModelBlank; value: ReturnType<typeof modelFromValue>; onChange(choice: ReturnType<typeof modelFromValue>): void }) {
  const t = useT();
  const options = useQuery(modelOptionsQuery(useApi(), null));
  const hint = [t("portability.model_wanted", { model: blank.model_name }), blank.provider_kind ? t("portability.model_provider", { kind: blank.provider_kind }) : "", blankHelp(t, blank)]
    .filter((line) => line !== "")
    .join(" ");
  return (
    <Field label={blank.name} description={hint}>
      {(control) => {
        if (options.isError) return <Refusal error={asErrorBody(options.error)} />;
        if (!options.data)
          return (
            <div id={control.id} aria-busy="true">
              <LoadingLabel />
            </div>
          );
        if (options.data.models.length === 0)
          return (
            <p className="text-sm text-fg">
              {t("portability.no_model")}{" "}
              <Link id={control.id} href={ADD_CONNECTION_PATH} className={LINK} aria-describedby={control["aria-describedby"]}>
                {t("portability.add_model")}
              </Link>
            </p>
          );
        return (
          <Select value={value ? modelValue(value) : ""} onValueChange={(next) => onChange(modelFromValue(next))}>
            <SelectTrigger {...control}>
              <SelectValue placeholder={t("portability.choose_model")} />
            </SelectTrigger>
            <SelectContent>
              {options.data.models.map((model) => (
                <SelectItem key={modelValue(model)} value={modelValue(model)}>
                  {t("portability.model_option", { model: model.model_name, provider: options.data.names.get(model.provider_id) ?? model.provider_id })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );
      }}
    </Field>
  );
}

/** Step 4: a link to each draft, and that each still has to be published. */
function Made({ made, onAgain }: { made: ImportedDefinitions; onAgain(): void }) {
  const t = useT();
  return (
    // Done (success B): the success tone and its stripe, the check drawn once.
    <section role="status" data-tone="success" className="oaf-notice grid gap-3 rounded-lg border border-success-border bg-success-bg p-4">
      <h2 className="flex items-center gap-2 text-base font-semibold text-fg">
        <DrawIcon icon={CircleCheck} className="size-4 shrink-0 text-success" />
        {t("portability.done_title")}
      </h2>
      <p className="text-sm text-fg-muted">{t("portability.done_body")}</p>
      <ul className="grid list-disc gap-2 pl-5 text-sm">
        {(made.agents ?? []).map((agent) => (
          <li key={agent.agent_id}>
            <Link href={`/agents/${encodeURIComponent(agent.agent_id)}`} className={LINK}>
              {t("portability.open_agent", { name: agent.name })}
            </Link>
          </li>
        ))}
        {(made.workflows ?? []).map((workflow) => (
          <li key={workflow.workflow_id}>
            <Link href={`/workflows/${encodeURIComponent(workflow.workflow_id)}`} className={LINK}>
              {t("portability.open_workflow", { name: workflow.name })}
            </Link>
          </li>
        ))}
      </ul>
      <Button variant="secondary" className="w-fit" onClick={onAgain}>
        {t("portability.import_again")}
      </Button>
    </section>
  );
}
