// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **One webhook of the agent** (M11): its address with **Copy**, a **Test** that fires it once with a
 * message and opens the run it started, on/off, a new secret, and delete.
 *
 * **The secret is shown once** (on create, and on rotate) in `SecretOnce`, never filled from the
 * server afterwards and never kept once the panel is closed. The address carries no secret: a caller
 * signs with the secret or sends it as a header key (`spec_view.auth_mode`).
 */
import { Copy, KeyRound, Play, Trash2, Webhook } from "lucide-react";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { useCopy, useLatestRequest, useStoreTrigger, type EntryPermissions, type Trigger } from "./entryPoints";

import { SecretOnce } from "../../ds/patterns/SecretOnce";
import { addCatalogue } from "../../i18n/lazy";
import agentTriggersWords from "../../i18n/lazy/agentTriggers.json";
import feedbackWords from "../../i18n/lazy/agentFeedback.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";

addCatalogue(agentTriggersWords);
addCatalogue(feedbackWords);
addCatalogue(agentsScreenWords);

export { SecretOnce };

export function TriggerSwitch({ trigger, permissions, onError }: { trigger: Trigger; permissions: EntryPermissions; onError(e: ApiErrorBody | null): void }) {
  const t = useT();
  const client = useApi();
  const store = useStoreTrigger(trigger.target.id);
  const [busy, setBusy] = useState(false);
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        className="size-4 accent-accent"
        checked={trigger.enabled}
        disabled={!permissions.edit || busy}
        onChange={async (e) => {
          setBusy(true);
          onError(null);
          const path = e.target.checked ? "/v1/triggers/{trigger_id}/enable" : "/v1/triggers/{trigger_id}/disable";
          const { data, error } = await client.POST(path, { params: { path: { trigger_id: trigger.id } } });
          setBusy(false);
          if (data) store(data);
          else onError(asErrorBody(error));
        }}
      />
      {t("agents.entry.on")}
    </label>
  );
}

export function DeleteTrigger({ trigger }: { trigger: Trigger }) {
  const t = useT();
  const client = useApi();
  const store = useStoreTrigger(trigger.target.id);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)} aria-label={t("agents.entry.delete_trigger", { kind: t(`agents.entry.kind.${trigger.kind}`) })}>
        <Trash2 aria-hidden />
      </Button>
      {open && (
        <Dialog open onOpenChange={setOpen}>
          <DialogContent>
            <DialogTitle>{t("agents.entry.delete_title")}</DialogTitle>
            <DialogDescription>{t("agents.entry.delete_body")}</DialogDescription>
            {error && <ApiErrorMessage error={error} />}
            <DialogFooter>
              <Button variant="secondary" onClick={() => setOpen(false)}>
                {t("ds.cancel")}
              </Button>
              <Button
                onClick={async () => {
                  const { response, error: refused } = await client.DELETE("/v1/triggers/{trigger_id}", { params: { path: { trigger_id: trigger.id } } });
                  if (response.status !== 204) setError(asErrorBody(refused));
                  else {
                    store(null, trigger.id);
                    setOpen(false);
                  }
                }}
              >
                {t("agents.entry.delete")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

export function WebhookCard({ trigger, permissions }: { trigger: Trigger; permissions: EntryPermissions }) {
  const t = useT();
  const client = useApi();
  const [copied, copy] = useCopy();
  const [message, setMessage] = useState(() => t("agents.entry.test_default"));
  const [testRun, setTestRun] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [busy, setBusy] = useState(false);
  const url = trigger.url ?? "";

  const test = async () => {
    setBusy(true);
    setError(null);
    setTestRun(null);
    // M06 S0-2: an agent run's question is `input.message`.
    const { data, error: refused } = await client.POST("/v1/triggers/{trigger_id}/test", {
      params: { path: { trigger_id: trigger.id } },
      body: { input: { message } },
    });
    setBusy(false);
    if (data) setTestRun(data.run_id);
    else setError(asErrorBody(refused));
  };
  const rotating = useLatestRequest();
  const rotate = async () => {
    setError(null);
    const answer = await rotating.run(() => client.POST("/v1/triggers/{trigger_id}/rotate-secret", { params: { path: { trigger_id: trigger.id } } }));
    // Only the latest rotation's secret is the live one: an older answer is never shown.
    if (answer === null) return;
    if (answer.data) setSecret(answer.data.secret);
    else setError(asErrorBody(answer.error));
  };

  return (
    <li className="grid gap-3 rounded-md border border-border p-3" data-testid="webhook-card">
      <div className="flex flex-wrap items-center gap-2">
        <Webhook aria-hidden className="size-4 text-fg-muted" />
        <span className="font-medium">{t("agents.entry.kind.webhook")}</span>
        {!trigger.enabled && <Badge>{t("agents.entry.off")}</Badge>}
        <span className="ml-auto flex items-center gap-2">
          <TriggerSwitch trigger={trigger} permissions={permissions} onError={setError} />
          {permissions.edit && <DeleteTrigger trigger={trigger} />}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 break-all rounded-sm bg-surface-muted px-2 py-1 font-mono text-xs" data-testid="webhook-url">
          {url}
        </code>
        <Button size="sm" variant="secondary" onClick={() => void copy(url)} disabled={url === ""}>
          <Copy aria-hidden />
          {copied ? t("agents.entry.copied") : t("agents.entry.copy_url")}
        </Button>
      </div>
      {secret !== null && <SecretOnce secret={secret} onClose={() => setSecret(null)} />}
      {permissions.test && (
        <div className="flex flex-wrap items-end gap-2">
          <Field label={t("agents.entry.test_message")} className="min-w-48 flex-1">
            {(p) => <Input {...p} value={message} onChange={(e) => setMessage(e.target.value)} />}
          </Field>
          <Button
            size="sm"
            onClick={() => void test()}
            busy={busy}
            busyLabel={t("ds.busy.testing")}
            disabledReason={!trigger.enabled ? t("agent_feedback.webhook_off") : message.trim() === "" ? t("agent_feedback.test_message_first") : undefined}
          >
            <Play aria-hidden />
            {t("agents.entry.test")}
          </Button>
        </div>
      )}
      {testRun !== null && (
        <p role="status" className="text-sm">
          {t("agents.entry.test_started")}{" "}
          <Link href={`/runs/${encodeURIComponent(testRun)}`} className="text-accent underline-offset-4 hover:underline">
            {t("agents.entry.open_run")}
          </Link>
        </p>
      )}
      {permissions.edit && (
        <Button size="sm" variant="ghost" className="w-fit" busy={rotating.pending} busyLabel={t("ds.busy.updating")} onClick={() => void rotate()}>
          <KeyRound aria-hidden />
          {t("agents.entry.rotate")}
        </Button>
      )}
      {error && <ApiErrorMessage error={error} />}
    </li>
  );
}
