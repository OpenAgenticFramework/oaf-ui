// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A published workflow's webhook step: how to call it** (oaf-ui#129, M11).
 *
 * A publish arms one webhook per webhook step, and a webhook a publish made has **no secret**: it
 * answers no call until somebody makes one (`rotate_webhook_secret`, M11). So the step shows:
 *
 * - its full address (`<api origin>/v1/hooks/<token>`) with **Copy**;
 * - whether a signing secret (or, in header-key mode, a key) exists yet (`spec_view.credential_set`);
 * - **Create signing secret** / **Create header key** (or a new one), shown **once** in `SecretOnce`
 *   and never filled from the server afterwards;
 * - a copyable `curl` example with the headers of the `oaf` profile: `OAF-Webhook-Timestamp`,
 *   `OAF-Webhook-Signature: v1=<hex HMAC-SHA256 of v1:<timestamp>:<Idempotency-Key>:<body>>` and the
 *   `Idempotency-Key` a signed call must carry; or `OAF-Webhook-Key` in header-key mode.
 *
 * The webhook is the one whose `spec_view.source_node_id` is this step (or the workflow's only
 * webhook, from a service that does not say). Controls are gated like the agent's (`trigger.edit`).
 *
 * This is the one place the how-to lives (oaf-ui#125): Edit › Triggers links its webhook rows here
 * (`focusOnMount`, which brings this part into view with the focus on its heading) instead of repeating it.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, Copy, KeyRound, TriangleAlert, Webhook } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { walkPages } from "../../api/paging";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { LoadingLabel, Skeleton } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { SecretOnce, useCopy, useLatestRequest } from "../../ds/patterns/SecretOnce";
import type { components } from "../../api/schema";
import { useTranslation } from "react-i18next";
import { addWebhookWords } from "./webhookWords";
import { addCatalogue } from "../../i18n/lazy";
import agentTriggersWords from "../../i18n/lazy/agentTriggers.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";

addCatalogue(agentTriggersWords);
addCatalogue(agentsScreenWords);

type Trigger = components["schemas"]["Trigger"];

export const workflowTriggersKey = (workflowId: string) => ["triggers", { workflowId }] as const;

/** Every trigger of a workflow (`listTriggers` by target), as one cached read the page's parts share. */
export function workflowTriggersQuery(client: ReturnType<typeof useApi>, workflowId: string) {
  return {
    queryKey: workflowTriggersKey(workflowId),
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error: refused } = await client.GET("/v1/triggers", { params: { query: { target_kind: "workflow", target_id: workflowId, limit: 100, cursor } } });
        if (!data) throw refused;
        return data;
      }),
  };
}

/** The webhook of `nodeId` among a workflow's triggers. */
export function webhookOfStep(triggers: readonly Trigger[], nodeId: string): Trigger | undefined {
  const hooks = triggers.filter((tr) => tr.kind === "webhook");
  return hooks.find((tr) => tr.spec_view.source_node_id === nodeId) ?? (hooks.length === 1 && hooks[0].spec_view.source_node_id === undefined ? hooks[0] : undefined);
}

/** The `curl` a sender runs, with `secret` in it while it is on screen, else `placeholder`. */
export function curlExample(url: string, mode: "signature" | "header_key", secret: string | null, placeholder: string): string {
  const value = secret ?? placeholder;
  const body = `BODY='{"message": "hello"}'`;
  if (mode === "header_key")
    return [`URL='${url}'`, `KEY='${value}'`, body, `curl -sS -X POST "$URL" -H 'Content-Type: application/json' -H "OAF-Webhook-Key: $KEY" -H "Idempotency-Key: $(openssl rand -hex 16)" --data-binary "$BODY"`].join("\n");
  return [
    `URL='${url}'`,
    `SECRET='${value}'`,
    body,
    `TS=$(date +%s); ID=$(openssl rand -hex 16)`,
    `SIG=$(printf 'v1:%s:%s:%s' "$TS" "$ID" "$BODY" | openssl dgst -sha256 -hmac "$SECRET" -hex | sed 's/^.* //')`,
    `curl -sS -X POST "$URL" -H 'Content-Type: application/json' -H "OAF-Webhook-Timestamp: $TS" -H "OAF-Webhook-Signature: v1=$SIG" -H "Idempotency-Key: $ID" --data-binary "$BODY"`,
  ].join("\n");
}

export function WorkflowWebhook({ workflowId, nodeId, focusOnMount }: { workflowId: string; nodeId: string; focusOnMount?: boolean }) {
  addWebhookWords(useTranslation().i18n);
  const t = useT();
  const id = useId();
  const client = useApi();
  const queryClient = useQueryClient();
  const actions = useMyActions();
  const permissions = { read: actions.has("trigger.read"), edit: actions.has("trigger.edit") };
  const [copiedUrl, copyUrl] = useCopy();
  const [copiedCurl, copyCurl] = useCopy();
  const [secret, setSecret] = useState<string | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const rotating = useLatestRequest();
  const triggers = useQuery({ ...workflowTriggersQuery(client, workflowId), enabled: permissions.read });
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!focusOnMount) return;
    heading.current?.focus();
    heading.current?.scrollIntoView?.({ block: "start" });
  }, [focusOnMount]);
  if (!permissions.read) return null;
  const hook = triggers.data ? webhookOfStep(triggers.data, nodeId) : undefined;
  const mode = hook?.spec_view.auth_mode === "header_key" ? "header_key" : "signature";
  const ready = hook?.spec_view.credential_set === true;
  const url = hook?.url ?? "";

  const rotate = async () => {
    if (!hook) return;
    setError(null);
    const answer = await rotating.run(() => client.POST("/v1/triggers/{trigger_id}/rotate-secret", { params: { path: { trigger_id: hook.id } } }));
    if (answer === null) return;
    if (!answer.data) {
      setError(asErrorBody(answer.error));
      return;
    }
    setSecret(answer.data.secret);
    void queryClient.invalidateQueries({ queryKey: workflowTriggersKey(workflowId) });
  };

  return (
    <section aria-labelledby={`${id}-title`} className="grid gap-3 rounded-lg border border-border bg-surface p-4" data-testid="workflow-webhook">
      <h2 id={`${id}-title`} ref={heading} tabIndex={-1} className="flex items-center gap-2 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        <Webhook aria-hidden className="size-4 text-fg-muted" />
        {t("workflows.webhook.title")}
      </h2>
      {triggers.isError && <ApiErrorMessage error={asErrorBody(triggers.error)} />}
      {triggers.isPending ? (
        <div aria-busy="true" className="grid gap-2" data-testid="webhook-loading">
          <LoadingLabel />
          <Skeleton className="h-7 w-full" />
        </div>
      ) : !hook ? (
        <p className="text-sm text-fg-muted">{t("workflows.webhook.none")}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded-sm bg-surface-muted px-2 py-1 font-mono text-xs" data-testid="webhook-url">
              {url}
            </code>
            <Button size="sm" variant="secondary" onClick={() => void copyUrl(url)} disabled={url === ""}>
              {copiedUrl ? <DrawIcon icon={CircleCheck} className="text-success" /> : <Copy aria-hidden />}
              {copiedUrl ? t("agents.entry.copied") : t("agents.entry.copy_url")}
            </Button>
          </div>
          <p role="status" className="flex items-start gap-inline-xs text-sm text-fg" data-testid="webhook-credential" data-tone={ready ? "success" : "warning"}>
            {ready ? <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-success" /> : <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />}
            {t(`workflows.webhook.${mode}_${ready ? "set" : "missing"}`)}
          </p>
          {secret !== null && <SecretOnce secret={secret} onClose={() => setSecret(null)} />}
          {permissions.edit && (
            <Button size="sm" variant={ready ? "secondary" : "primary"} className="w-fit" busy={rotating.pending} busyLabel={t(ready ? "ds.busy.updating" : "ds.busy.creating")} onClick={() => void rotate()}>
              <KeyRound aria-hidden />
              {t(`workflows.webhook.${mode}_${ready ? "replace" : "create"}`)}
            </Button>
          )}
          <div className="grid gap-2">
            <h3 className="text-sm font-semibold">{t("workflows.webhook.example")}</h3>
            <p className="text-sm text-fg-muted">{t(`workflows.webhook.example_${mode}`)}</p>
            {/* Focusable, so a keyboard can scroll the long lines (axe scrollable-region-focusable). */}
            <pre tabIndex={0} aria-label={t("workflows.webhook.example")} className="overflow-x-auto rounded-sm bg-surface-muted p-2 font-mono text-xs whitespace-pre" data-testid="webhook-curl">
              {curlExample(url, mode, secret, t(`workflows.webhook.placeholder_${mode}`))}
            </pre>
            <Button size="sm" variant="secondary" className="w-fit" onClick={() => void copyCurl(curlExample(url, mode, secret, t(`workflows.webhook.placeholder_${mode}`)))}>
              {copiedCurl ? <DrawIcon icon={CircleCheck} className="text-success" /> : <Copy aria-hidden />}
              {copiedCurl ? t("agents.entry.copied") : t("workflows.webhook.copy_example")}
            </Button>
          </div>
        </>
      )}
      {error && <ApiErrorMessage error={error} />}
    </section>
  );
}
