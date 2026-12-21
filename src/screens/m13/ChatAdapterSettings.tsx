// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Chat adapters** (M13 section 3, P4S-31, design 6.13; phase 4 Task 7d): where approvals can be
 * sent besides email.
 *
 * - `ChatAdapterSettings` — Settings → Notifications (`/settings/notifications`), for whoever holds
 *   `notification_settings.manage` (admins and up): the **workspace's** Mattermost server and bot.
 * - `TelegramUnavailable` — Operator console → Chat notifications (`/operator/notifications`, linked
 *   from nowhere): says Telegram is not available yet. Its settings (`TelegramSettings`) are not routed
 *   until the service exists (oaf-api#534).
 *
 * **A bot token is write-only.** Neither read carries it, so the field always opens empty, is never
 * filled from the server and is cleared after a save; the screen says whether one is stored
 * (`configured`) and when. **A Mattermost token is bound to the URL it was saved with**: the service
 * refuses a changed server address without a new token (`notify.chat_settings_invalid`), so the screen
 * asks for one as soon as the address differs from the stored one, rather than letting the save fail.
 * Each save is checked against the chat service once by M13; a refusal is shown by its key.
 *
 * WhatsApp is not built (design 6.13).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, CircleDashed, CloudOff } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Banner } from "../../ds/patterns/Banner";
import { Badge } from "../../ds/patterns/Badge";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { Loading } from "../../ds/patterns/Loading";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { useT } from "../../i18n";

type MattermostAdapter = components["schemas"]["MattermostAdapter"];

/** M13's action for the Mattermost settings (min role admin). */
export const NOTIFICATION_SETTINGS_MANAGE = "notification_settings.manage";
export const MATTERMOST_KEY = ["settings", "notifications", "mattermost"] as const;

export function Stored({ configured, at }: { configured: boolean; at: string | null }) {
  const t = useT();
  const { i18n } = useTranslation();
  const when = at ? new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(at)) : "";
  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-sm text-fg-muted" data-adapter-state={configured ? "configured" : "not_configured"}>
      <Badge tone={configured ? "ok" : "neutral"} icon={configured ? CircleCheck : CircleDashed}>
        {t(configured ? "chat_adapters.configured" : "chat_adapters.not_configured")}
      </Badge>
      {configured && at && <span>{t("chat_adapters.configured_at", { when })}</span>}
    </span>
  );
}

/** Settings → Notifications: the workspace's Mattermost adapter, a section of the settings page (`settings/Settings.tsx`). */
export default function ChatAdapterSettings() {
  const t = useT();
  const client = useApi();
  const query = useQuery({
    queryKey: MATTERMOST_KEY,
    queryFn: async (): Promise<MattermostAdapter> => {
      const { data, error } = await client.GET("/v1/settings/notifications/mattermost");
      if (!data) throw error;
      return data;
    },
  });
  return (
    <>
      <p className="text-sm text-fg-muted">{t("chat_adapters.intro")}</p>
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <ApiErrorBanner error={asErrorBody(query.error)} onRetry={() => void query.refetch()} />
      ) : (
        <MattermostForm stored={query.data} />
      )}
    </>
  );
}

function MattermostForm({ stored }: { stored: MattermostAdapter }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [serverUrl, setServerUrl] = useState(stored.server_url ?? "");
  /** Never seeded, never read back: the only way a value gets in here is somebody typing it. */
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [saved, setSaved] = useState(false);

  const url = serverUrl.trim();
  // A stored token is bound to the address it was saved with (M13 section 3).
  const needsToken = !stored.configured || url !== (stored.server_url ?? "");
  const ready = url !== "" && (!needsToken || token !== "");

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const { data, error: refused } = await client.PUT("/v1/settings/notifications/mattermost", {
        body: token === "" ? { server_url: url } : { server_url: url, bot_token: token },
      });
      if (!data) throw refused;
      queryClient.setQueryData(MATTERMOST_KEY, data);
      setToken("");
      setSaved(true);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="grid gap-4 rounded-lg border border-border bg-surface p-4" aria-labelledby="mattermost-title">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="mattermost-title" className="text-base font-semibold text-fg">
          {t("chat_adapters.mattermost.title")}
        </h2>
        <Stored configured={stored.configured} at={stored.configured_at} />
      </div>
      <p className="text-sm text-fg-muted">{t("chat_adapters.mattermost.intro")}</p>
      <Form onSubmit={(e) => void save(e)}>
        <Field label={t("chat_adapters.mattermost.server_url")} description={t("chat_adapters.mattermost.server_url_help")}>
          {(p) => (
            <Input
              {...p}
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder={t("chat_adapters.mattermost.server_url_placeholder")}
              value={serverUrl}
              onChange={(e) => {
                setServerUrl(e.target.value);
                setSaved(false);
              }}
            />
          )}
        </Field>
        <Field
          label={t("chat_adapters.mattermost.bot_token")}
          description={t(needsToken ? (stored.configured ? "chat_adapters.mattermost.token_needed_new_url" : "chat_adapters.token_help") : "chat_adapters.token_kept")}
        >
          {(p) => (
            <Input
              {...p}
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={token}
              onChange={(e) => {
                setToken(e.target.value);
                setSaved(false);
              }}
            />
          )}
        </Field>
        {error && <ApiErrorMessage error={error} />}
        {saved && (
          <p role="status" className="inline-flex items-center gap-inline-xs text-sm text-success">
            <DrawIcon icon={CircleCheck} className="size-icon-sm shrink-0" />
            {t("chat_adapters.saved")}
          </p>
        )}
        <Button type="submit" className="w-fit" busy={busy} busyLabel={t("ds.busy.saving")} disabled={!ready}>
          {t("chat_adapters.save")}
        </Button>
      </Form>
    </section>
  );
}

/** Operator console → Chat notifications: Telegram has no service behind it yet (oaf-api#534), so the page says so and calls nothing. */
export function TelegramUnavailable() {
  const t = useT();
  return (
    <Page width="form">
      <PageHeader title={t("chat_adapters.telegram.page_title")} />
      {/* Not available (feedback states, F-091): the blocked look, like every other "can't" in the app. */}
      <Banner tone="blocked" icon={CloudOff} data-testid="telegram-unavailable" title={t("chat_adapters.telegram.unavailable")} />
    </Page>
  );
}
