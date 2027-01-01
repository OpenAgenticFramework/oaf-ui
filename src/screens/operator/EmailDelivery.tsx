// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Operator console → Email** (M13 `getEmailDelivery`, `configureEmailDelivery`,
 * `testEmailDelivery`): the installation's SMTP server, whether it works, and the mail it could not
 * deliver; and, below it, **inbound email** (`InboundEmail.tsx`, oaf-ui#61).
 *
 * **The password is write-only.** The service never returns it and takes the login with every save
 * (it keeps no way to name the stored one), so the field starts empty and saving asks for it again.
 * It goes in the request body and nowhere else.
 *
 * **A failed test says why.** The service answers `notify.email_delivery_failed` with a fixed reason
 * word in `details.reason` (connect, TLS, login refused…), shown here in plain words. Mail given up on
 * after its last attempt is counted for the last day with the newest failure's kind and reason, so a
 * dropped message is not silent. Those fields are read only when the service sends them.
 */
import { CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Banner } from "../../ds/patterns/Banner";
import { cn } from "../../ds/cn";
import { Loading } from "../../ds/patterns/Loading";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { InboundEmail } from "./InboundEmail";
import { OperatorFrame } from "./OperatorFrame";
import { useT } from "../../i18n";
import words from "../../i18n/lazy/emailDelivery.json";
import { addCatalogue } from "../../i18n/lazy";

addCatalogue(words);

/** The newest message given up on, as the service reports it (oaf-api, `getEmailDelivery`). */
export interface EmailFailure {
  template: string;
  reason: string;
  queued_at: string;
}

/** The settings view, plus the failure fields a service that counts them adds. */
export type EmailDeliveryView = components["schemas"]["EmailDeliveryView"] & {
  failed_last_day?: number;
  last_failure?: EmailFailure | null;
};
type Tls = "starttls" | "implicit" | "none";

export const EMAIL_DELIVERY_KEY = ["operator", "email-delivery"] as const;
const TLS_MODES: Tls[] = ["starttls", "implicit", "none"];
const DEFAULT_PORT: Record<Tls, string> = { starttls: "587", implicit: "465", none: "25" };
const TEMPLATES = new Set(["verify_email", "password_reset", "invitation", "alert", "pending_action", "support_grant_requested", "buyer_restored"]);
const REASONS = new Set([
  "smtp_connect_failed",
  "smtp_timeout",
  "smtp_tls_failed",
  "smtp_auth_refused",
  "smtp_credential_unusable",
  "smtp_refused",
  "smtp_plaintext_refused",
  "smtp_bad_message",
  "smtp_failed",
  "plaintext_needs_private_address",
]);

/** The plain-words key for a reason word, or none for a word this screen does not know. */
export function reasonKey(reason: unknown): string | null {
  return typeof reason === "string" && REASONS.has(reason) ? `email_delivery.reason.${reason}` : null;
}

function errorReason(error: ApiErrorBody | null): string | null {
  return reasonKey(error?.error.details?.reason);
}

export default function EmailDelivery() {
  const t = useT();
  const client = useApi();
  const query = useQuery({
    queryKey: EMAIL_DELIVERY_KEY,
    queryFn: async (): Promise<EmailDeliveryView> => {
      const { data, error } = await client.GET("/v1/operator/email-delivery");
      if (!data) throw error;
      return data as EmailDeliveryView;
    },
    // The form copies what it is shown once; a refresh under the operator's typing would not reach it.
    refetchOnWindowFocus: false,
  });
  return (
    <OperatorFrame current="email">
      <p className="text-sm text-fg-muted">{t("email_delivery.intro")}</p>
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <ApiErrorBanner error={asErrorBody(query.error)} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <Status view={query.data} />
          <SettingsForm stored={query.data} />
          <TestForm configured={query.data.configured} />
        </>
      )}
      {/* Its own read: it is another service's setting (oaf-triggers), and SMTP being down does not hide it. */}
      <InboundEmail />
    </OperatorFrame>
  );
}

function Status({ view }: { view: EmailDeliveryView }) {
  const t = useT();
  const { i18n } = useTranslation();
  const failed = view.failed_last_day ?? 0;
  const last = view.last_failure ?? null;
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  return (
    <section className="grid gap-2 rounded-lg border border-border bg-surface p-4">
      <h2 className="text-base font-semibold">{t("email_delivery.status_title")}</h2>
      {view.configured ? (
        <>
          <p className="text-sm">{t("email_delivery.on", { from: view.from_address ?? "", host: view.host ?? "", port: view.port ?? "" })}</p>
          {/* The last test's outcome in its tone, with its icon (feedback states, F-040): never colour alone. */}
          <p data-test-outcome={view.last_test_ok === true ? "ok" : view.last_test_ok === false ? "failed" : "never"} className={cn("inline-flex items-start gap-inline-xs text-sm", view.last_test_ok === true ? "text-success" : view.last_test_ok === false ? "text-danger" : "text-fg-muted")}>
            {view.last_test_ok === true && <CircleCheck aria-hidden className="mt-0.5 size-icon-sm shrink-0" />}
            {view.last_test_ok === false && <CircleAlert aria-hidden className="mt-0.5 size-icon-sm shrink-0" />}
            <span>{view.last_test_ok === true ? t("email_delivery.test_ok") : view.last_test_ok === false ? t("email_delivery.test_failed") : t("email_delivery.test_never")}</span>
          </p>
        </>
      ) : (
        <p className="text-sm">{t("email_delivery.off")}</p>
      )}
      {failed > 0 && (
        <Banner tone="danger" urgent>
          <p>{t("email_delivery.failed_count", { count: failed })}</p>
          {last && (
            <p>
              {t("email_delivery.last_failure", {
                template: t(`email_delivery.template.${TEMPLATES.has(last.template) ? last.template : "other"}`),
                reason: t(reasonKey(last.reason) ?? "email_delivery.reason.smtp_failed"),
                at: date.format(new Date(last.queued_at)),
              })}
            </p>
          )}
        </Banner>
      )}
    </section>
  );
}

function SettingsForm({ stored }: { stored: EmailDeliveryView }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [host, setHost] = useState(stored.host ?? "");
  const [tls, setTls] = useState<Tls>((stored.tls as Tls | null | undefined) ?? "starttls");
  const [port, setPort] = useState(stored.port != null ? String(stored.port) : DEFAULT_PORT.starttls);
  const [from, setFrom] = useState(stored.from_address ?? "");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [saved, setSaved] = useState(false);

  const changed = () => setSaved(false);
  const ready = host.trim() !== "" && from.trim() !== "" && username.trim() !== "" && password !== "" && /^\d+$/.test(port.trim());

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const { data, error: refused } = await client.PUT("/v1/operator/email-delivery", {
        body: {
          host: host.trim(),
          port: Number(port.trim()),
          tls,
          from_address: from.trim(),
          credential: { username: username.trim(), password },
        },
      });
      if (!data) throw refused;
      queryClient.setQueryData(EMAIL_DELIVERY_KEY, data);
      // The password is never kept on the page once the service has it.
      setPassword("");
      setSaved(true);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  const reason = errorReason(error);
  return (
    <section className="grid gap-4 rounded-lg border border-border bg-surface p-4">
      <h2 className="text-base font-semibold">{t("email_delivery.settings_title")}</h2>
      <Form onSubmit={(e) => void save(e)}>
        <Field label={t("email_delivery.host")} description={t("email_delivery.host_help")}>
          {(p) => (
            <Input
              {...p}
              autoComplete="off"
              spellCheck={false}
              value={host}
              onChange={(e) => {
                setHost(e.target.value);
                changed();
              }}
            />
          )}
        </Field>
        <div className="grid gap-stack-sm">
          <span id="email-delivery-tls" className="text-sm font-medium text-fg">
            {t("email_delivery.tls")}
          </span>
          <Select
            value={tls}
            onValueChange={(v) => {
              const next = v as Tls;
              // Follow the usual port for the new mode unless the operator typed their own.
              if (port === DEFAULT_PORT[tls]) setPort(DEFAULT_PORT[next]);
              setTls(next);
              changed();
            }}
          >
            <SelectTrigger aria-labelledby="email-delivery-tls" className="w-full sm:w-96">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TLS_MODES.map((mode) => (
                <SelectItem key={mode} value={mode}>
                  {t(`email_delivery.tls_${mode}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {/* A real risk, so a warning (feedback states, F-067): the triangle in the warning tone beside the words. */}
          {tls === "none" && (
            <p data-tone="warning" className="inline-flex items-start gap-inline-xs text-xs text-fg">
              <TriangleAlert aria-hidden className="mt-px size-icon-sm shrink-0 text-warning" />
              <span>{t("email_delivery.tls_none_help")}</span>
            </p>
          )}
        </div>
        <Field label={t("email_delivery.port")} description={t("email_delivery.port_help")}>
          {(p) => (
            <Input
              {...p}
              inputMode="numeric"
              className="w-32"
              value={port}
              onChange={(e) => {
                setPort(e.target.value);
                changed();
              }}
            />
          )}
        </Field>
        <Field label={t("email_delivery.from")} description={t("email_delivery.from_help")}>
          {(p) => (
            <Input
              {...p}
              type="email"
              autoComplete="off"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                changed();
              }}
            />
          )}
        </Field>
        <Field label={t("email_delivery.username")}>
          {(p) => (
            <Input
              {...p}
              autoComplete="off"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                changed();
              }}
            />
          )}
        </Field>
        <Field label={t("email_delivery.password")} description={t("email_delivery.password_help")}>
          {(p) => (
            <Input
              {...p}
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                changed();
              }}
            />
          )}
        </Field>
        {error && <ApiErrorMessage error={error}>{reason && <p>{t("email_delivery.failed_because", { reason: t(reason) })}</p>}</ApiErrorMessage>}
        <p role="status" className="inline-flex items-center gap-inline-xs text-sm text-success empty:hidden">
          {saved && (
            <>
              <DrawIcon icon={CircleCheck} className="size-icon-sm shrink-0" />
              {t("email_delivery.saved")}
            </>
          )}
        </p>
        <Button type="submit" className="w-fit" busy={busy} busyLabel={t("ds.busy.saving")} disabled={!ready}>
          {t("email_delivery.save")}
        </Button>
      </Form>
    </section>
  );
}

function TestForm({ configured }: { configured: boolean }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [to, setTo] = useState("");
  const [language, setLanguage] = useState<"en" | "es">("en");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !configured || to.trim() === "") return;
    setBusy(true);
    setError(null);
    setSentTo(null);
    try {
      const { data, error: refused } = await client.POST("/v1/operator/email-delivery/test", { body: { to: to.trim(), language } });
      if (!data) throw refused;
      setSentTo(to.trim());
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
      // The service records the result either way; the status above reads it again.
      void queryClient.invalidateQueries({ queryKey: EMAIL_DELIVERY_KEY });
    }
  };

  const reason = errorReason(error);
  return (
    <section className="grid gap-4 rounded-lg border border-border bg-surface p-4">
      <h2 className="text-base font-semibold">{t("email_delivery.test_title")}</h2>
      <Form onSubmit={(e) => void send(e)}>
        <Field label={t("email_delivery.test_to")}>
          {(p) => (
            <Input
              {...p}
              type="email"
              autoComplete="off"
              disabled={!configured}
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setSentTo(null);
              }}
            />
          )}
        </Field>
        <div className="grid gap-stack-sm">
          <span id="email-delivery-language" className="text-sm font-medium text-fg">
            {t("email_delivery.test_language")}
          </span>
          <Select value={language} onValueChange={(v) => setLanguage(v as "en" | "es")} disabled={!configured}>
            <SelectTrigger aria-labelledby="email-delivery-language" className="w-full sm:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="en">{t("shell.language_en")}</SelectItem>
              <SelectItem value="es">{t("shell.language_es")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {error && <ApiErrorMessage error={error}>{reason && <p>{t("email_delivery.failed_because", { reason: t(reason) })}</p>}</ApiErrorMessage>}
        <p role="status" className="inline-flex items-center gap-inline-xs text-sm text-success empty:hidden">
          {sentTo && (
            <>
              <DrawIcon icon={CircleCheck} className="size-icon-sm shrink-0" />
              {t("email_delivery.test_sent", { to: sentTo })}
            </>
          )}
        </p>
        <Button type="submit" className="w-fit" busy={busy} busyLabel={t("ds.busy.sending")} disabled={configured && to.trim() === ""} disabledReason={configured ? undefined : t("email_delivery.test_needs_settings")}>
          {t("email_delivery.test_send")}
        </Button>
      </Form>
    </section>
  );
}
