// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Try an agent** (S8, narrowing oaf-ui#9 and P3-3c): the shortest path from an installed server to
 * an agent that has answered something.
 *
 * Three M06 writes and one M09 write, each behind a control a person can see: pick a provider and one
 * of its models and the screen creates a draft (`createAgent`), writes the model and a one-line prompt
 * into it (`updateAgentDraft`), and publishes it (`publishAgent`); then a question starts a run of
 * exactly that version (`startRun`).
 *
 * **Every draft write names the revision it was made against.** The revision is the agent's ETag
 * (M06 section 3, edit lock), so it is read from the response of the call before and sent as
 * `If-Match` — never assumed, and never carried over from an earlier read.
 *
 * The agent builder, the agents list and the agent profile are not here: they belong to the full task
 * this slice narrows. What is here is the one path the thin slice needs, and it is built on M16
 * components throughout.
 */
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Plus, Sparkles } from "lucide-react";
import { useRef, useState } from "react";
import { asErrorBody, uiError, type ApiErrorBody } from "../../api/errors";
import { newId } from "../../api/ids";
import { walkPages, MAX_PAGES as WALK_MAX_PAGES } from "../../api/paging";
import { useApi } from "../../api/react";
import { topLevelRun } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input, Textarea } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { navigate } from "../../shell/router";
import { sortedByName } from "../m04/modelOptions";

/** `listProviders` and `listProviderModels` both take the kernel's page params (1..200). */
const PAGE = 100;
const MAX_PAGES = 10;
/**
 * How many pages of models the walk follows: the paging module's own bound, 5,000 at this page size,
 * which is far past any real catalogue. Reaching it is **reported** rather than quietly truncated —
 * `walkPages` throws instead of answering with what it has, so a model missing from this list is
 * never mistaken for a model the provider does not offer.
 */
const MODEL_PAGES = WALK_MAX_PAGES;

export const PROVIDERS_KEY = ["providers"] as const;
export const modelsKey = (providerId: string) => ["provider-models", providerId] as const;

/**
 * The field a one-shot agent run's question travels in.
 *
 * `startRun`'s `input` is an open map (`dict[str, Any]` in M09's contract), and this is the one shape
 * on this screen that no contract, ADR or kernel model pins down. It is named once, here, so the day
 * the end-to-end demo settles it there is a single line to change rather than a search.
 */
export const RUN_INPUT_FIELD = "message";

type Published = { agentId: string; version: number; name: string };

/**
 * The draft revision an answer carries, which is its ETag (M06 section 3, the edit lock).
 *
 * **Absent is a failure, not a reason to reuse the one before.** Falling back to the previous read's
 * revision looked harmless and was the one value guaranteed to be wrong: the write that just
 * succeeded moved the draft on, so the next write would be refused `agent.stale_draft` and the
 * person would be told somebody else had edited their agent, which is a confident lie.
 */
function revisionOf(response: Response): string {
  const etag = response.headers.get("etag");
  if (etag === null || etag === "") throw uiError("ui.unknown_error_key");
  return etag;
}

export default function TryAgent() {
  const t = useT();
  const client = useApi();
  const providers = useSuspenseQuery({
    queryKey: PROVIDERS_KEY,
    queryFn: async () => {
      const items: { id: string; name: string }[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < MAX_PAGES; page++) {
        const { data, error } = await client.GET("/v1/providers", { params: { query: { limit: PAGE, cursor } } });
        if (!data) throw error;
        items.push(...data.items);
        cursor = data.next_cursor ?? undefined;
        if (!cursor) break;
      }
      return items;
    },
  }).data;

  const [name, setName] = useState(() => t("agents.try.default_name"));
  const [providerId, setProviderId] = useState("");
  const [modelName, setModelName] = useState("");
  const [published, setPublished] = useState<Published | null>(null);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  /**
   * The `Idempotency-Key` for asking **this** question, minted once and kept while the question
   * stands.
   *
   * The key belongs to the operation, not to the press. A fresh one on every press would make a
   * second press a second run — which is what the first version of this did, and what a test of two
   * presses found: the first run had already started, the screen had not yet been replaced by the run
   * page, and the key that would have made the repeat harmless had been thrown away on success.
   * Change the question and it is a different operation, so it gets its own key.
   */
  const asking = useRef<{ question: string; key: string } | null>(null);

  const models = useQuery({
    queryKey: modelsKey(providerId),
    enabled: providerId !== "",
    // Paged like every other list: a provider with more than one page of models had everything past
    // the first page unselectable, and some providers publish hundreds.
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error: refused } = await client.GET("/v1/providers/{provider_id}/models", {
          params: { path: { provider_id: providerId }, query: { limit: PAGE, cursor } },
        });
        if (!data) throw refused;
        return data;
      }, MODEL_PAGES),
  });

  const header = (
    <div className="grid gap-1">
      <PageHeader title={t("agents.try.title")} />
      <p className="text-sm text-fg-muted">{t("agents.try.body")}</p>
    </div>
  );

  if (providers.length === 0) {
    return (
      <Page>
        {header}
        <EmptyState
          titleKey="agents.try.no_providers_title"
          bodyKey="agents.try.no_providers_body"
          action={
            <Button onClick={() => navigate("/connections")}>
              <Plus aria-hidden />
              {t("agents.try.add_provider")}
            </Button>
          }
        />
      </Page>
    );
  }

  const chooseProvider = (id: string) => {
    setProviderId(id);
    // A model of the provider that is no longer chosen is not a model of this agent.
    setModelName("");
  };

  const createAndPublish = async () => {
    setBusy(true);
    setError(null);
    try {
      const created = await client.POST("/v1/agents", { body: { name } });
      if (!created.data) throw created.error;
      const agentId = created.data.id;
      // The ETag of the answer is the draft revision; the next write must name it.
      const drafted = await client.PATCH("/v1/agents/{agent_id}", {
        params: { path: { agent_id: agentId }, header: { "if-match": revisionOf(created.response) } },
        // Conversation memory on (S37): an agent made here can be chatted with on its own page, where
        // a follow-up question is answered with the earlier turns in view (plan 2.1).
        body: { model: { provider_id: providerId, model_name: modelName }, prompt: t("agents.try.trial_prompt"), memory: { conversation: true, notes: false, notes_scope: "agent" } },
      });
      if (!drafted.data) throw drafted.error;
      const version = await client.POST("/v1/agents/{agent_id}/publish", {
        params: { path: { agent_id: agentId }, header: { "if-match": revisionOf(drafted.response) } },
      });
      if (!version.data) throw version.error;
      setPublished({ agentId, version: version.data.version, name: created.data.name });
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  const ask = async () => {
    if (!published) return;
    setBusy(true);
    setError(null);
    if (asking.current?.question !== question) asking.current = { question, key: newId() };
    try {
      const { data: run, error: refused } = await client.POST("/v1/runs", {
        // A header on the public route that the published document does not declare (oaf-api's
        // `StartRunBody` note), so it goes as a plain request header rather than a typed parameter.
        headers: { "Idempotency-Key": asking.current.key },
        body: topLevelRun({
          definition: { kind: "agent", id: published.agentId, version: published.version },
          input: { [RUN_INPUT_FIELD]: question },
          test: false,
        }),
      });
      if (!run) throw refused;
      navigate(`/runs/${run.id}`);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  const noModels = providerId !== "" && models.isSuccess && models.data.length === 0;
  // A refused catalogue read is shown rather than left as an empty list of models: without this the
  // person meets a dropdown with nothing in it and no reason given.
  const modelsRefusal = models.isError ? asErrorBody(models.error) : null;

  return (
    <Page>
      {header}
      {error && <ApiErrorMessage error={error} />}
      {modelsRefusal && <ApiErrorMessage error={modelsRefusal} />}

      <Form onSubmit={(e) => e.preventDefault()} className="rounded-lg border border-border bg-surface p-4">
        <Field label={t("agents.try.name")}>
          {(p) => <Input {...p} value={name} disabled={published !== null} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label={t("agents.try.provider")}>
          {(p) => (
            <Select value={providerId} disabled={published !== null} onValueChange={chooseProvider}>
              <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]}>
                <SelectValue placeholder={t("ds.select.placeholder")} />
              </SelectTrigger>
              <SelectContent>
                {sortedByName(providers, (provider) => provider.name).map((provider) => (
                  <SelectItem key={provider.id} value={provider.id}>
                    {provider.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("agents.try.model")} error={noModels ? t("agents.try.no_models") : undefined}>
          {(p) => (
            <Select value={modelName} disabled={published !== null || providerId === "" || noModels} onValueChange={setModelName}>
              <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]} aria-invalid={p["aria-invalid"]}>
                <SelectValue placeholder={t("ds.select.placeholder")} />
              </SelectTrigger>
              <SelectContent>
                {sortedByName(models.data ?? [], (model) => model.model_name).map((model) => (
                  <SelectItem key={model.model_name} value={model.model_name}>
                    {model.model_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        {published === null && (
          <Button className="w-fit" disabled={busy || name.trim() === "" || modelName === ""} onClick={() => void createAndPublish()}>
            <Sparkles aria-hidden />
            {busy ? t("agents.try.creating") : t("agents.try.create")}
          </Button>
        )}
      </Form>

      {/* The question box exists only once there is a published version to run: a prompt with nowhere
          to send it is a form that can only fail. */}
      {published !== null && (
        <Form
          className="rounded-lg border border-border bg-surface p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void ask();
          }}
        >
          <p role="status" className="text-sm text-fg-muted">
            {t("agents.try.published", { name: published.name, version: published.version })}
          </p>
          <Field label={t("agents.try.prompt")} description={t("agents.try.prompt_hint")}>
            {(p) => <Textarea {...p} value={question} onChange={(e) => setQuestion(e.target.value)} autoFocus />}
          </Field>
          <Button className="w-fit" type="submit" disabled={busy || question.trim() === ""}>
            {busy ? t("agents.try.asking") : t("agents.try.ask")}
          </Button>
        </Form>
      )}
    </Page>
  );
}
