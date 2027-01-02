// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workspace's own OAuth apps (Phase 3 Task 2g, M05 section 3; admin, `oauth_app.manage`).
 *
 * In phase 3 every OAuth connection signs in through **the workspace's own app** for its provider
 * (Google, GitHub); there is no platform app (P3S-2), so a Gmail or GitHub sign-in needs one here
 * first. The client secret is write-only: `listOAuthApps` never returns it, and this form clears it
 * once `createOAuthApp` answers.
 *
 * Each app is a row (oaf-ui#132): what it signs in to, and Remove… in its ⋯, which asks first. Its
 * client id is not on the row: it is a raw id nobody reads back (audit W14).
 */
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Lock, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "../../ds/components/menu";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { CardGridEmpty } from "../../ds/patterns/CardGrid";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import connectionsScreenWords from "../../i18n/lazy/connectionsScreen.json";
import { ConfirmRemove, ConnectionList, ConnectionRow, RowWhen } from "../connections/ConnectionList";
import { SectionHead } from "../connections/SectionHead";
import { OAUTH_APPS_KEY, PAGE, readAll, type OAuthApp } from "./data";
import { ResultLine } from "./parts";

addCatalogue(connectionsScreenWords);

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
  const [removing, setRemoving] = useState<OAuthApp | null>(null);
  const [notice, setNotice] = useState("");

  const providerName = (app: OAuthApp) => t(`connections.oauth_apps.provider_${app.provider}`, { defaultValue: app.provider });

  const remove = async (app: OAuthApp) => {
    const { response, error: refused } = await client.DELETE("/v1/oauth-apps/{oauth_app_id}", { params: { path: { oauth_app_id: app.id } } });
    if (!response.ok) throw refused;
    setRemoving(null);
    await queryClient.invalidateQueries({ queryKey: OAUTH_APPS_KEY });
    setNotice(t("connections.oauth_apps.removed", { provider: providerName(app) }));
  };

  const add = (
    <Button onClick={() => setAdding(true)}>
      <Plus aria-hidden />
      {t("connections.oauth_apps.add")}
    </Button>
  );

  return (
    <>
      {/* One primary: the section's Add, in the empty state while there is nothing to list. */}
      <SectionHead title={t("connections.section.oauth_apps")} intro={t("connections.oauth_apps.body")} action={apps.length > 0 ? add : null} />
      <ResultLine text={notice} />
      {apps.length === 0 ? (
        <CardGridEmpty>
          <EmptyState illustration="connections" titleKey="connections.oauth_apps.empty_title" bodyKey="connections.oauth_apps.empty_body" action={add} />
        </CardGridEmpty>
      ) : (
        <ConnectionList label={t("connections.section.oauth_apps")}>
          {apps.map((app) => (
            <ConnectionRow
              key={app.id}
              title={t("connections.list.oauth_title", { provider: providerName(app) })}
              // What it signs in to, not its client id (audit W14: no raw ids in rows).
              meta={t(`connections.list.oauth_for_${app.provider}`, { defaultValue: "" }) || undefined}
              state={
                <Badge tone="neutral" icon={Lock}>
                  {t("connections.list.oauth_secret_kept")}
                </Badge>
              }
              when={<RowWhen at={app.created_at} doneKey="connections.list.added" neverKey="connections.list.never_used" />}
              side={
                <Menu>
                  <MenuTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label={t("connections.list.actions", { name: providerName(app) })}>
                      <MoreHorizontal aria-hidden />
                    </Button>
                  </MenuTrigger>
                  <MenuContent align="end">
                    <MenuItem onSelect={() => setRemoving(app)}>
                      <Trash2 aria-hidden />
                      {t("connections.list.remove")}
                    </MenuItem>
                  </MenuContent>
                </Menu>
              }
            />
          ))}
        </ConnectionList>
      )}
      {removing && (
        <ConfirmRemove
          title={t("connections.list.oauth_remove_title", { provider: providerName(removing) })}
          body={t("connections.list.oauth_remove_body", { provider: providerName(removing) })}
          submit={t("connections.list.oauth_remove_submit")}
          onConfirm={() => remove(removing)}
          onClose={() => setRemoving(null)}
        />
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
          <Button type="submit" disabled={!busy && !ready} busy={busy} busyLabel={t("ds.busy.saving")}>
            {t("connections.oauth_apps.save")}
          </Button>
        </DialogFooter>
      </Form>
    </>
  );
}
