// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The installation's one Telegram bot** (M13 section 3). Not routed: no service answers
 * `/v1/operator/notifications/telegram` until oaf-api#534, so `/operator/notifications` shows
 * `TelegramUnavailable` (`ChatAdapterSettings.tsx`) instead. Its token is write-only, as there.
 */
import { CircleCheck } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema.pending";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { Loading } from "../../ds/patterns/Loading";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { useT } from "../../i18n";
import { Stored } from "./ChatAdapterSettings";

type TelegramAdapter = components["schemas"]["TelegramAdapter"];

export const TELEGRAM_KEY = ["operator", "notifications", "telegram"] as const;

export function TelegramSettings() {
  const t = useT();
  const client = useApi();
  const query = useQuery({
    queryKey: TELEGRAM_KEY,
    queryFn: async (): Promise<TelegramAdapter> => {
      const { data, error } = await client.GET("/v1/operator/notifications/telegram");
      if (!data) throw error;
      return data;
    },
  });
  return (
    <Page width="form">
      <PageHeader title={t("chat_adapters.telegram.page_title")} />
      <p className="text-sm text-fg-muted">{t("chat_adapters.telegram.page_intro")}</p>
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <ApiErrorBanner error={asErrorBody(query.error)} onRetry={() => void query.refetch()} />
      ) : (
        <TelegramForm stored={query.data} />
      )}
    </Page>
  );
}

function TelegramForm({ stored }: { stored: TelegramAdapter }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  /** Never seeded, never read back. */
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [saved, setSaved] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || token === "") return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const { data, error: refused } = await client.PUT("/v1/operator/notifications/telegram", { body: { bot_token: token } });
      if (!data) throw refused;
      queryClient.setQueryData(TELEGRAM_KEY, data);
      setToken("");
      setSaved(true);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="grid gap-4 rounded-lg border border-border bg-surface p-4" aria-labelledby="telegram-title">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="telegram-title" className="text-base font-semibold text-fg">
          {t("chat_adapters.telegram.title")}
        </h2>
        <Stored configured={stored.configured} at={stored.configured_at} />
      </div>
      {stored.bot_username && (
        <p className="text-sm text-fg" data-testid="telegram-bot">
          {t("chat_adapters.telegram.bot", { name: `@${stored.bot_username}` })}
        </p>
      )}
      <p className="text-sm text-fg-muted">{t("chat_adapters.telegram.intro")}</p>
      <Form onSubmit={(e) => void save(e)}>
        <Field label={t("chat_adapters.telegram.bot_token")} description={t(stored.configured ? "chat_adapters.telegram.token_replace" : "chat_adapters.token_help")}>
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
        <Button type="submit" className="w-fit" busy={busy} busyLabel={t("ds.busy.saving")} disabled={token === ""}>
          {t("chat_adapters.save")}
        </Button>
      </Form>
    </section>
  );
}
