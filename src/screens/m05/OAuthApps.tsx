// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workspace's own OAuth apps (Phase 3 Task 2g, M05 section 3; admin, `oauth_app.manage`).
 *
 * In phase 3 every OAuth connection signs in through **the workspace's own app** for its provider
 * (Google, GitHub); there is no platform app (P3S-2), so a Gmail or GitHub sign-in needs one here
 * first. The client secret is write-only: `listOAuthApps` never returns it, and this form clears it
 * once `createOAuthApp` answers.
 */
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { useT } from "../../i18n";
import { OAUTH_APPS_KEY, PAGE, readAll, type OAuthApp } from "./data";
import { When } from "./parts";

const PROVIDERS = ["google", "github"] as const;

export default function OAuthApps() {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const apps = useSuspenseQuery({
    queryKey: OAUTH_APPS_KEY,
    queryFn: () => readAll((cursor) => client.GET("/v1/oauth-apps", { params: { query: { limit: PAGE, cursor } } })),
  }).data;
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const remove = async (app: OAuthApp) => {
    setError(null);
    setNotice("");
    try {
      const { response, error: refused } = await client.DELETE("/v1/oauth-apps/{oauth_app_id}", { params: { path: { oauth_app_id: app.id } } });
      if (!response.ok) throw refused;
      await queryClient.invalidateQueries({ queryKey: OAUTH_APPS_KEY });
      setNotice(t("connections.oauth_apps.removed", { provider: t(`connections.oauth_apps.provider_${app.provider}`, { defaultValue: app.provider }) }));
    } catch (thrown) {
      setError(asErrorBody(thrown));
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-base font-semibold text-fg">{t("connections.section.oauth_apps")}</h2>
        <Button onClick={() => setAdding(true)}>
          <Plus aria-hidden />
          {t("connections.oauth_apps.add")}
        </Button>
      </div>
      <p className="text-sm text-fg-muted">{t("connections.oauth_apps.body")}</p>
      <p role="status" className="text-sm text-fg-muted empty:hidden">
        {notice}
      </p>
      {error && <ApiErrorMessage error={error} />}
      {apps.length === 0 ? (
        <EmptyState titleKey="connections.oauth_apps.empty_title" bodyKey="connections.oauth_apps.empty_body" />
      ) : (
        <Table stack>
          <TableCaption>{t("connections.oauth_apps.caption")}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>{t("connections.oauth_apps.provider")}</TableHead>
              <TableHead>{t("connections.oauth_apps.client_id")}</TableHead>
              <TableHead>{t("connections.oauth_apps.added")}</TableHead>
              <TableHead className="sr-only">{t("connections.services.column_actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {apps.map((app) => (
              <TableRow key={app.id}>
                <TableCell slot="title" className="font-medium">{t(`connections.oauth_apps.provider_${app.provider}`, { defaultValue: app.provider })}</TableCell>
                <TableCell label={t("connections.oauth_apps.client_id")} className="font-mono text-xs break-all">{app.client_id}</TableCell>
                <TableCell label={t("connections.oauth_apps.added")}>
                  <When at={app.created_at} />
                </TableCell>
                <TableCell slot="actions" className="text-right">
                  <Button size="sm" variant="ghost" onClick={() => void remove(app)}>
                    <Trash2 aria-hidden />
                    {t("connections.oauth_apps.remove", { provider: t(`connections.oauth_apps.provider_${app.provider}`, { defaultValue: app.provider }) })}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {adding && (
        <Dialog open onOpenChange={(o) => !o && setAdding(false)}>
          <DialogContent>
            <AddApp
              onCancel={() => setAdding(false)}
              onDone={(app) => {
                setAdding(false);
                setNotice(t("connections.oauth_apps.saved", { provider: t(`connections.oauth_apps.provider_${app.provider}`, { defaultValue: app.provider }) }));
              }}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

function AddApp({ onDone, onCancel }: { onDone(app: OAuthApp): void; onCancel(): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [provider, setProvider] = useState<string>(PROVIDERS[0]);
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const ready = clientId.trim() !== "" && clientSecret !== "";

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/oauth-apps", { body: { provider, client_id: clientId.trim(), client_secret: clientSecret } });
      if (!data) throw refused;
      setClientSecret("");
      await queryClient.invalidateQueries({ queryKey: OAUTH_APPS_KEY });
      onDone(data);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DialogTitle>{t("connections.oauth_apps.add")}</DialogTitle>
      <DialogDescription>{t("connections.oauth_apps.add_body")}</DialogDescription>
      {error && <ApiErrorMessage error={error} />}
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !busy) void save();
        }}
      >
        <Field label={t("connections.oauth_apps.provider")}>
          {(p) => (
            <Select value={provider} onValueChange={setProvider}>
              <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PROVIDERS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {t(`connections.oauth_apps.provider_${k}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("connections.oauth_apps.client_id")}>
          {(p) => <Input {...p} value={clientId} onChange={(e) => setClientId(e.target.value)} autoComplete="off" spellCheck={false} />}
        </Field>
        <Field label={t("connections.oauth_apps.client_secret")} description={t("connections.setup.secret_hint")}>
          {(p) => <Input {...p} type="password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} autoComplete="off" spellCheck={false} />}
        </Field>
        <DialogFooter>
          <Button variant="secondary" onClick={onCancel}>
            {t("ds.cancel")}
          </Button>
          <Button type="submit" disabled={busy || !ready}>
            {t("connections.oauth_apps.save")}
          </Button>
        </DialogFooter>
      </Form>
    </>
  );
}
