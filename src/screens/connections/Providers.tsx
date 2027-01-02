// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The AI providers of a workspace (M04 section 3): what is configured, whether each key works, and
 * the four things that can be done to one — test it, replace its key, rename it, remove it.
 *
 * **No key is ever on this screen.** `listProviders` and `getProvider` return `has_key` and a status
 * and neither the key nor its handle, so there is nothing here to hide; the write-only form is in
 * `ProviderForm`. A provider's state is shown as an icon *and* a label, never by colour alone.
 *
 * **What is offered is a hint, not the permission check.** `listRoles` says which actions a role
 * grants, so a role that cannot manage providers is not shown controls it cannot use; a share or a
 * team can allow more than the role does, and the server decides every call either way — so every
 * refusal is still shown by its `message_key`.
 */
import { useQuery, useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleDashed, CircleCheck, KeyRound, Lock, MoreHorizontal, Pencil, Plus, RefreshCw, TestTube, Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { walkPages } from "../../api/paging";
import { useApi, useMyActions } from "../../api/react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "../../ds/components/menu";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge, type BadgeTone } from "../../ds/patterns/Badge";
import { CardGridEmpty } from "../../ds/patterns/CardGrid";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import connectionsScreenWords from "../../i18n/lazy/connectionsScreen.json";
import { Link } from "../../shell/router";
import { ConnectionList, ConnectionRow, RowWhen, StateReason, hostOf } from "./ConnectionList";
import { ConnectionsFrame } from "./ConnectionsFrame";
import { ResultLine } from "../m05/parts";
import { SectionHead } from "./SectionHead";
import { modelsKey } from "../m06/catalogue";
import { PROVIDERS_KEY, ProviderForm, type Provider, type SaveNotice } from "./ProviderForm";

addCatalogue(connectionsScreenWords);

const MANAGE = "provider.manage";
/** `listProviders` allows 100 a page; the cap bounds the walk rather than trusting the cursor. */
const PAGE = 100;
const MAX_PAGES = 10;
/** `listProviderModels` allows 200 a page: the count is read in as few calls as the API allows. */
const MODELS_PAGE = 200;
/** A provider's catalogue changes when it is tested or its key replaced; otherwise it is kept. */
const MODELS_STALE_MS = 5 * 60_000;

/**
 * Adding a provider is a short form, so a sheet (decision 20; mockup V4): the dialog's width for a
 * sheet, hung from the top of the screen rather than centred, and a bottom sheet on a phone.
 */
const SHEET =
  "max-w-sheet top-stack-2xl translate-y-0 max-tablet:top-auto max-tablet:bottom-0 max-tablet:max-h-[90dvh] max-tablet:w-full max-tablet:max-w-none max-tablet:rounded-b-none";

type Dialogue = { kind: "create" } | { kind: "edit" | "key" | "remove"; provider: Provider };

export default function Providers() {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const actions = useMyActions();
  const providers = useSuspenseQuery({
    queryKey: PROVIDERS_KEY,
    queryFn: async () => {
      const items: Provider[] = [];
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

  const [open, setOpen] = useState<Dialogue | null>(null);
  const [notice, setNotice] = useState<SaveNotice | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const mayManage = actions.has(MANAGE);

  const add = mayManage ? (
    <Button onClick={() => setOpen({ kind: "create" })}>
      <Plus aria-hidden />
      {t("connections.providers.add")}
    </Button>
  ) : null;

  /** What it is, in words: "OpenAI", "Ollama · localhost:11434". */
  const describe = (provider: Provider) => {
    const kind = t(`connections.provider_form.kind_${provider.kind}`);
    return provider.base_url ? `${kind} · ${hostOf(provider.base_url)}` : kind;
  };

  const finish = (saved: SaveNotice) => {
    // A new key or address may change what the provider offers: its model count is read again.
    void queryClient.invalidateQueries({ queryKey: ["provider-models"] });
    setOpen(null);
    setError(null);
    setNotice(saved);
  };

  const test = async (provider: Provider) => {
    setError(null);
    setNotice({ key: "ds.busy.testing", vars: {}, tone: "activity" });
    try {
      const { data, error: refused } = await client.POST("/v1/providers/{provider_id}/test", {
        params: { path: { provider_id: provider.id } },
      });
      if (!data) throw refused;
      await queryClient.invalidateQueries({ queryKey: PROVIDERS_KEY });
      void queryClient.invalidateQueries({ queryKey: modelsKey(provider.id) });
      setNotice(
        data.ok
          ? { key: "connections.providers.tested_ok", vars: { name: provider.name, count: data.models_found } }
          : { key: "connections.providers.tested_failed", vars: { name: provider.name }, tone: "danger" },
      );
    } catch (thrown) {
      setNotice(null);
      setError(asErrorBody(thrown));
    }
  };

  /**
   * "Refresh the models": the provider is asked again what it offers (`refreshProviderModels`), so a
   * model it added since shows without anything else having to happen. The service tests the stored
   * key on the way and stores what it learns, so the row's state is read again whether it answers or
   * refuses; a refusal is shown by its `message_key`, like every other.
   */
  const refresh = async (provider: Provider) => {
    setError(null);
    setNotice({ key: "ds.busy.refreshing", vars: {}, tone: "activity" });
    try {
      const { data, error: refused } = await client.POST("/v1/providers/{provider_id}/models/refresh", {
        params: { path: { provider_id: provider.id } },
      });
      if (!data) throw refused;
      setNotice({ key: "connections.providers.refreshed", vars: { name: provider.name } });
    } catch (thrown) {
      setNotice(null);
      setError(asErrorBody(thrown));
    } finally {
      void queryClient.invalidateQueries({ queryKey: PROVIDERS_KEY });
      void queryClient.invalidateQueries({ queryKey: modelsKey(provider.id) });
    }
  };

  return (
    <ConnectionsFrame current="providers">
      {/* The page is the navigation's "Connections"; AI providers are one section of it. */}
      {/* One primary: the section's Add, here while there is a list and in the empty state when not. */}
      <SectionHead
        title={t("connections.providers.title")}
        intro={
          providers.length > 0 ? (
            <>
              {t("connections.list.providers_body")}{" "}
              <Link href="/settings/models" className="text-accent underline underline-offset-4">
                {t("connections.list.models_link")}
              </Link>
            </>
          ) : undefined
        }
        action={providers.length > 0 ? add : null}
      />
      {/* Announced where it happened, and it stays on screen: a notice that fades is a notice the
          person who looked away never had. */}
      <ResultLine tone={notice?.tone} text={notice ? t(notice.key, notice.vars) : null} />
      {error && <ApiErrorMessage error={error} />}

      {providers.length === 0 ? (
        <CardGridEmpty>
          <EmptyState illustration="connections" titleKey="connections.providers.empty_title" bodyKey="connections.providers.body" offerAssistant action={add} />
        </CardGridEmpty>
      ) : (
        <ConnectionList label={t("connections.providers.title")}>
          {providers.map((provider) => (
            <ConnectionRow
              key={provider.id}
              title={provider.name}
              meta={
                <>
                  {describe(provider)}
                  <ModelCount provider={provider} />
                </>
              }
              state={
                <>
                  <KeyState provider={provider} />
                  {provider.has_key && provider.status === "failing" && provider.last_test_error && (
                    <StateReason>{t(`errors.${provider.last_test_error}`, { defaultValue: "" })}</StateReason>
                  )}
                </>
              }
              when={<RowWhen at={provider.last_tested_at} doneKey="connections.list.tested" neverKey="connections.list.never_tested" />}
              side={
                mayManage && (
                  <>
                    {/* A refused key is the row's one thing to do: said on the row, not only in ⋯. */}
                    {provider.has_key && provider.status === "failing" && (
                      <Button size="sm" variant="secondary" onClick={() => setOpen({ kind: "key", provider })}>
                        <TriangleAlert aria-hidden />
                        {t("connections.providers.replace_key")}
                        <span className="sr-only">{` ${provider.name}`}</span>
                      </Button>
                    )}
                    <Menu>
                      <MenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={t("connections.providers.actions", { name: provider.name })}>
                          <MoreHorizontal aria-hidden />
                        </Button>
                      </MenuTrigger>
                      <MenuContent align="end">
                        <MenuItem onSelect={() => void test(provider)}>
                          <TestTube aria-hidden />
                          {t(provider.has_key ? "connections.providers.test" : "connections.list.test_connection")}
                        </MenuItem>
                        <MenuItem onSelect={() => void refresh(provider)}>
                          <RefreshCw aria-hidden />
                          {t("connections.providers.refresh")}
                        </MenuItem>
                        {provider.has_key && (
                          <MenuItem onSelect={() => setOpen({ kind: "key", provider })}>
                            <KeyRound aria-hidden />
                            {t("connections.providers.replace_key")}
                          </MenuItem>
                        )}
                        <MenuItem onSelect={() => setOpen({ kind: "edit", provider })}>
                          <Pencil aria-hidden />
                          {t("connections.providers.edit")}
                        </MenuItem>
                        <MenuSeparator />
                        <MenuItem onSelect={() => setOpen({ kind: "remove", provider })}>
                          <Trash2 aria-hidden />
                          {t("connections.providers.remove")}…
                        </MenuItem>
                      </MenuContent>
                    </Menu>
                  </>
                )
              }
            />
          ))}
        </ConnectionList>
      )}

      {/* Mounted only while open, so a key typed into a form that was cancelled does not survive it. */}
      {open !== null && open.kind !== "remove" && (
        <Dialog open onOpenChange={(isOpen) => !isOpen && setOpen(null)}>
          <DialogContent className={open.kind === "create" ? SHEET : undefined}>
            <ProviderForm
              mode={open.kind}
              provider={open.kind === "create" ? undefined : open.provider}
              onDone={finish}
              onCancel={() => setOpen(null)}
            />
          </DialogContent>
        </Dialog>
      )}
      {open?.kind === "remove" && (
        <RemoveDialog
          provider={open.provider}
          onClose={() => setOpen(null)}
          onRemoved={(name) => finish({ key: "connections.providers.removed", vars: { name } })}
        />
      )}
    </ConnectionsFrame>
  );
}

/**
 * " · 14 models" (mockup V4, oaf-ui#138): how many models the provider offers, counted from
 * `listProviderModels` at 200 a page until `next_cursor` is null. The read is the one Settings › Models
 * and the agent's model picker keep under the same key (`modelsKey`), so it is made once per provider
 * and shared; nothing is shown while it loads or when it is refused. A refused key offers no models, and
 * its row already says so, so no count is shown for it.
 */
function ModelCount({ provider }: { provider: Provider }) {
  const t = useT();
  const client = useApi();
  const failing = provider.has_key && provider.status === "failing";
  const models = useQuery({
    queryKey: modelsKey(provider.id),
    enabled: !failing,
    staleTime: MODELS_STALE_MS,
    retry: false,
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/providers/{provider_id}/models", {
          params: { path: { provider_id: provider.id }, query: { limit: MODELS_PAGE, cursor } },
        });
        if (!data) throw error;
        return data;
      }),
  });
  if (failing || !models.data) return null;
  return <span data-testid="provider-model-count">{` · ${t("connections.list.models", { count: models.data.length })}`}</span>;
}

/** Icon plus label: what is known about this provider's key, never colour alone. */
function KeyState({ provider }: { provider: Provider }) {
  const t = useT();
  if (!provider.has_key) {
    return (
      <Badge tone="neutral" icon={Lock}>
        {t("connections.providers.status_no_key")}
      </Badge>
    );
  }
  const tone: BadgeTone = provider.status === "ok" ? "ok" : provider.status === "failing" ? "danger" : "neutral";
  const icon = provider.status === "ok" ? CircleCheck : provider.status === "failing" ? CircleAlert : CircleDashed;
  return (
    <Badge tone={tone} icon={icon}>
      {t(`connections.providers.status_${provider.status}`)}
    </Badge>
  );
}

/** Removing destroys the key, so it is asked rather than assumed, and a refusal keeps the ask open. */
function RemoveDialog({ provider, onClose, onRemoved }: { provider: Provider; onClose(): void; onRemoved(name: string): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      const { error: refused, response } = await client.DELETE("/v1/providers/{provider_id}", {
        params: { path: { provider_id: provider.id } },
      });
      if (!response.ok) throw refused;
      await queryClient.invalidateQueries({ queryKey: PROVIDERS_KEY });
      onRemoved(provider.name);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent>
        <DialogTitle>{t("connections.providers.remove_title", { name: provider.name })}</DialogTitle>
        <DialogDescription>{t("connections.providers.remove_body")}</DialogDescription>
        {error && <ApiErrorMessage error={error} />}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {t("ds.cancel")}
          </Button>
          <Button busy={busy} busyLabel={t("ds.busy.deleting")} onClick={() => void remove()}>
            {t("connections.providers.remove_submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
