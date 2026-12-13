// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **One template's form** (`/templates/:slug`, oaf-ui#68), drawn from the fields the API describes.
 * The service checks every value; a refusal is shown under the field it names.
 *
 * What it makes are drafts, and the workflow cannot be tested until its agent is published, so the
 * page ends on those two steps with a link to each rather than leaving the person in the editor.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Field, Form, type FieldControlProps } from "../../ds/components/form";
import { Input, Textarea } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { connectionsQuery } from "../m05/data";
import { KeyEntry } from "./KeyEntry";
import { firstDraft, isComplete, isList, local, refusalOf, startersQuery, TEMPLATES_PATH, valuesOf, type Draft, type Starter, type StarterField, type UsedStarter, useMayUse } from "./starters";

const LINK = "text-accent underline underline-offset-4";

export function UseStarter({ slug }: { slug: string }) {
  const t = useT();
  const { i18n } = useTranslation();
  const starters = useQuery(startersQuery(useApi()));
  const starter = starters.data?.find((s) => s.slug === slug);
  const mayUse = useMayUse();
  return (
    <Page>
      <PageHeader title={starter ? local(starter.title, i18n.language) : t("nav.templates")} />
      <Link href={TEMPLATES_PATH} className={`w-fit text-sm ${LINK}`}>
        {t("starters.all")}
      </Link>
      {starters.isError && <ApiErrorMessage error={asErrorBody(starters.error)} />}
      {starters.data && !starter && <p className="text-sm text-fg-muted">{t("starters.not_found")}</p>}
      {starter && (mayUse ? <StarterForm key={starter.slug} starter={starter} /> : <p className="text-sm text-fg-muted">{t("starters.read_only")}</p>)}
    </Page>
  );
}

function StarterForm({ starter }: { starter: Starter }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => firstDraft(starter, i18n.language));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [made, setMade] = useState<UsedStarter | null>(null);
  if (made) return <Made made={made} starter={starter} />;

  const refusal = error && refusalOf(error);
  const onField = refusal && starter.fields.some((f) => f.name === refusal.field);
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/starters/{slug}/use", {
        params: { path: { slug: starter.slug } },
        body: { values: valuesOf(starter, draft) },
        // The agents are written in the language of the page, which may not be the browser's.
        headers: { "Accept-Language": i18n.language },
      });
      if (!data) throw refused;
      void queryClient.invalidateQueries({ queryKey: ["workflows"] });
      void queryClient.invalidateQueries({ queryKey: ["agents"] });
      setMade(data);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Form
      className="max-w-2xl"
      aria-label={local(starter.title, i18n.language)}
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && isComplete(starter, draft)) void create();
      }}
    >
      <p className="text-sm text-fg-muted">{local(starter.summary, i18n.language)}</p>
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
      <Button type="submit" className="w-fit" disabled={busy || !isComplete(starter, draft)}>
        {t("starters.create")}
      </Button>
    </Form>
  );
}

function NoModel() {
  const t = useT();
  return (
    <p role="alert" className="text-sm text-danger">
      {t("starters.no_model")}{" "}
      <Link href="/settings" className={LINK}>
        {t("starters.open_settings")}
      </Link>
    </p>
  );
}

interface ControlProps {
  field: StarterField;
  value: string | boolean;
  error?: string;
  onChange(value: string | boolean): void;
}

function StarterControl({ field, value, error, onChange }: ControlProps) {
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
        </label>
        {help && (
          <p id={`${id}-help`} className="text-sm text-fg-muted">
            {help}
          </p>
        )}
        {error && (
          <p id={`${id}-err`} className="text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    );
  const text = String(value);
  return (
    <Field label={label} description={help} error={error}>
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
  if (!connections.data) return <p id={control.id} className="text-sm text-fg-muted">{t("shell.loading")}</p>;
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

function Made({ made, starter }: { made: UsedStarter; starter: Starter }) {
  const t = useT();
  const { i18n } = useTranslation();
  return (
    <section role="status" className="grid max-w-2xl gap-3 rounded-lg border border-border bg-surface p-4">
      <h2 className="text-base font-semibold text-fg">{t("starters.made_title")}</h2>
      <p className="text-sm text-fg-muted">{t("starters.made_body")}</p>
      <ol className="grid list-decimal gap-2 pl-5 text-sm">
        {starter.before_publish && <li>{local(starter.before_publish, i18n.language)}</li>}
        {made.agent_ids.map((id) => (
          <li key={id}>
            <Link href={`/agents/${encodeURIComponent(id)}`} className={LINK}>
              {t("starters.open_agent")}
            </Link>{" "}
            {t("starters.publish_agent")}
          </li>
        ))}
        {made.workflow_id && (
          <li>
            <Link href={`/workflows/${encodeURIComponent(made.workflow_id)}`} className={LINK}>
              {t("starters.open_workflow")}
            </Link>{" "}
            {t("starters.publish_workflow")}
          </li>
        )}
      </ol>
    </section>
  );
}
