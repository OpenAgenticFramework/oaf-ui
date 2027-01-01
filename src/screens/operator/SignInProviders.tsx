// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Operator console → Sign-in → **Sign-in providers** (oaf-ui#61, `getSignInSettings`, `configureSignInProvider`):
 * Google, Microsoft and any OpenID Connect provider, each set up or its credentials replaced in its own row.
 *
 * **What the server gives and keeps.** `getSignInSettings` says which kinds are configured and nothing else: not the
 * client ID, not the issuer (oaf-api#218), never the secret. `configureSignInProvider` replaces the whole entry and
 * always takes the secret, so the form starts empty and asks for every field again (HIG `entering-data.md`, "Never
 * prepopulate a password field"). The issuer is required for Microsoft and OpenID Connect and refused for Google;
 * Microsoft's must name one Entra tenant, or `organizations`, `consumers` or `common` (oaf-api `oidc.py`).
 *
 * **The return address** to register with the provider is `{API address}/v1/auth/callback/{kind}` (oaf-api `oidc.py`),
 * read from Addresses, with Copy.
 *
 * **Replacing credentials says what it changes in the row**, not in a dialog: from the save on, the provider uses the
 * new ones, and a mistake only stops that provider (passwords keep working) and is fixed by saving again (HIG
 * `alerts.md`, no alert for an undoable action).
 *
 * Not here yet: testing a provider (oaf-api#219) and removing one (oaf-api#218). The section says so.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Circle, CircleCheck, Copy, Info } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { Banner } from "../../ds/patterns/Banner";
import { useCopy } from "../../ds/patterns/copy";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/signInProviders.json";
import { ORIGINS_KEY, PROVIDERS_KEY } from "./PublicOrigins";

addCatalogue(words);

export type ProviderKind = "google" | "microsoft" | "oidc";
const KINDS: ProviderKind[] = ["google", "microsoft", "oidc"];
/** oaf-api `CLIENT_ID_MAX`, `CLIENT_SECRET_MAX`, `ISSUER_MAX`. */
const CLIENT_ID_MAX = 200;
const CLIENT_SECRET_MAX = 500;
const ISSUER_MAX = 500;
/** oaf-api `ISSUER_PATTERN` (an absolute https URL naming a host, no userinfo, no fragment). */
const ISSUER = /^https:\/\/[A-Za-z0-9][A-Za-z0-9.-]*(:[0-9]{1,5})?([/?][!-"$-~]*)?$/;
/** oaf-api `MICROSOFT_ISSUER_PATTERN`. */
const MICROSOFT_ISSUER = /^https:\/\/login[.]microsoftonline[.]com\/([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|organizations|consumers|common)\/v2[.]0$/;

/**
 * The issuer as it is checked and sent: trimmed, and for Microsoft the directory ID in lower case, the only case oaf-api
 * accepts (`MICROSOFT_TENANT_ID`) and the one Entra shows, so a pasted upper-case ID is not refused for its case.
 */
export function normalIssuer(kind: ProviderKind, value: string): string {
  const trimmed = value.trim();
  if (kind !== "microsoft") return trimmed;
  return trimmed.replace(/^(https:\/\/login[.]microsoftonline[.]com\/)([0-9A-Fa-f]{8}(?:-[0-9A-Fa-f]{4}){3}-[0-9A-Fa-f]{12})(\/v2[.]0)$/, (_, head: string, id: string, tail: string) => `${head}${id.toLowerCase()}${tail}`);
}

/** What is wrong with an issuer for this kind of provider, or `null`. */
export function issuerProblem(kind: ProviderKind, value: string): "blank" | "https" | "microsoft" | null {
  if (value === "") return "blank";
  if (!ISSUER.test(value)) return "https";
  if (kind === "microsoft" && !MICROSOFT_ISSUER.test(value)) return "microsoft";
  return null;
}

/** The first body field in oaf-kernel's `details.errors[].loc`, or `undefined`. */
function refusedBodyField(details: unknown): string | undefined {
  // The route's own checks name the field directly (`details.field`, oaf-api `routes_operator.py`); a body that fails
  // the schema names it in oaf-kernel's `details.errors[].loc` (`["body", "issuer"]`).
  const field = (details as { field?: unknown } | undefined)?.field;
  if (typeof field === "string") return field;
  const errors = (details as { errors?: { loc?: unknown[] }[] } | undefined)?.errors;
  const loc = Array.isArray(errors) ? errors.find((e) => Array.isArray(e.loc) && e.loc[0] === "body")?.loc : undefined;
  return typeof loc?.[1] === "string" ? loc[1] : undefined;
}

export function SignInProviders() {
  const t = useT();
  const client = useApi();
  const headingId = useId();
  const settings = useQuery({
    queryKey: PROVIDERS_KEY,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/operator/sign-in-settings");
      if (!data) throw error;
      return data;
    },
  });
  const origins = useQuery({
    queryKey: ORIGINS_KEY,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/operator/origins");
      if (!data) throw error;
      return data;
    },
  });
  const [open, setOpen] = useState<ProviderKind | null>(null);
  const [saved, setSaved] = useState<{ kind: ProviderKind; replaced: boolean } | null>(null);
  const buttons = useRef(new Map<ProviderKind, HTMLButtonElement>());
  const focusOn = useRef<ProviderKind | null>(null);
  useEffect(() => {
    if (open !== null || focusOn.current === null) return;
    buttons.current.get(focusOn.current)?.focus();
    focusOn.current = null;
  }, [open, settings.data]);

  const configured = new Set((settings.data?.providers ?? []).filter((p) => p.configured).map((p) => p.kind));
  const close = (kind: ProviderKind) => {
    focusOn.current = kind;
    setOpen(null);
  };

  return (
    <section aria-labelledby={headingId} className="grid gap-4 rounded-lg border border-border bg-surface p-4">
      <div className="grid gap-stack-xs">
        <h2 id={headingId} className="text-base font-semibold">
          {t("operator.sign_in.title")}
        </h2>
        <p className="text-sm text-fg-muted">{t("operator.sign_in.intro")}</p>
      </div>
      {saved && (
        <Banner tone="success" title={t(saved.replaced ? "operator.sign_in.replaced_title" : "operator.sign_in.saved_title", { name: t(`operator.sign_in.kind.${saved.kind}.name`) })}>
          {t("operator.sign_in.saved_body", { name: t(`operator.sign_in.kind.${saved.kind}.name`) })}
        </Banner>
      )}
      {settings.isError ? (
        <ApiErrorMessage error={asErrorBody(settings.error)} />
      ) : (
        <ul className="grid divide-y divide-border rounded-md border border-border">
          {KINDS.map((kind) => {
            const isOn = configured.has(kind);
            const name = t(`operator.sign_in.kind.${kind}.name`);
            return (
              <li key={kind} className="grid min-w-0 gap-stack-md p-inset-md">
                <div className="flex flex-wrap items-center justify-between gap-x-inline-md gap-y-stack-xs">
                  <div className="grid min-w-0">
                    <span className="font-medium text-fg">{name}</span>
                    <span className="text-sm text-fg-muted">{t(`operator.sign_in.kind.${kind}.about`)}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-inline-sm">
                    {settings.data && (
                      <Badge tone={isOn ? "ok" : "neutral"} icon={isOn ? CircleCheck : Circle}>
                        {t(isOn ? "operator.sign_in.configured" : "operator.sign_in.not_configured")}
                      </Badge>
                    )}
                    {open !== kind && (
                      <Button
                        ref={(el) => {
                          if (el) buttons.current.set(kind, el);
                          else buttons.current.delete(kind);
                        }}
                        size="sm"
                        variant="secondary"
                        disabled={!settings.data || open !== null}
                        aria-label={t(isOn ? "operator.sign_in.replace_label" : "operator.sign_in.set_up_label", { name })}
                        onClick={() => {
                          setSaved(null);
                          setOpen(kind);
                        }}
                      >
                        {t(isOn ? "operator.sign_in.replace" : "operator.sign_in.set_up")}
                      </Button>
                    )}
                  </div>
                </div>
                {open === kind && (
                  <ProviderForm
                    kind={kind}
                    replace={isOn}
                    api={origins.isPending ? undefined : (origins.data?.api_public_origin ?? null)}
                    onCancel={() => close(kind)}
                    onSaved={() => {
                      setSaved({ kind, replaced: isOn });
                      close(kind);
                    }}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-sm text-fg-muted">{t("operator.sign_in.no_remove")}</p>
    </section>
  );
}

/** `api`: the API address, `undefined` while it loads, `null` when it could not be read. */
function ProviderForm({ kind, replace, api, onCancel, onSaved }: { kind: ProviderKind; replace: boolean; api: string | null | undefined; onCancel(): void; onSaved(): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const name = t(`operator.sign_in.kind.${kind}.name`);
  const needsIssuer = kind !== "google";
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [issuer, setIssuer] = useState("");
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [copied, copy] = useCopy();
  const first = useRef<HTMLInputElement>(null);
  const fields = useRef(new Map<string, HTMLInputElement>());
  useEffect(() => first.current?.focus(), []);

  const shown = (field: string) => submitted || touched.has(field);
  // Checked on leaving a field only once something was typed in it: passing an empty field is not a mistake yet, and
  // a blank one is said when saving.
  const touch = (field: string) => (e: { currentTarget: HTMLInputElement }) => {
    if (e.currentTarget.value !== "") setTouched((s) => (s.has(field) ? s : new Set(s).add(field)));
  };
  const issuerValue = normalIssuer(kind, issuer);
  const problems = {
    client_id: clientId.trim() === "" ? t("operator.sign_in.problem.client_id") : null,
    client_secret: secret === "" ? t("operator.sign_in.problem.client_secret") : null,
    issuer: needsIssuer && issuerProblem(kind, issuerValue) ? t(`operator.sign_in.problem.issuer_${issuerProblem(kind, issuerValue)}`) : null,
  };
  // A field the server refused (`request.validation`), said at that field.
  const refusedField = error?.error.code === "request.validation" ? refusedBodyField(error.error.details) : undefined;
  const fieldError = (field: keyof typeof problems) => (shown(field) ? problems[field] : null) ?? (refusedField === field ? t("operator.sign_in.problem.refused") : null);
  const redirect = api ? `${api}/v1/auth/callback/${kind}` : null;

  const save = async () => {
    setSubmitted(true);
    const bad = (Object.keys(problems) as (keyof typeof problems)[]).find((f) => problems[f]);
    if (bad) {
      fields.current.get(bad)?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    // A dropped network or an unanswered code check throws rather than answers: said in the form, and the form is
    // usable again either way (review of #442, P1-1).
    try {
      const { data, error: refused } = await client.PUT("/v1/operator/sign-in/{provider}", {
        params: { path: { provider: kind } },
        body: { client_id: clientId.trim(), client_secret: secret, ...(needsIssuer ? { issuer: issuerValue } : {}) },
      });
      if (!data) throw refused;
    } catch (thrown) {
      setError(asErrorBody(thrown));
      return;
    } finally {
      setBusy(false);
    }
    await queryClient.invalidateQueries({ queryKey: PROVIDERS_KEY });
    onSaved();
  };
  const register = (field: string) => (el: HTMLInputElement | null) => {
    if (el) fields.current.set(field, el);
    else fields.current.delete(field);
  };

  return (
    <Form
      aria-label={name}
      className="min-w-0 rounded-md bg-surface-muted p-inset-md [overflow-wrap:anywhere]"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void save();
      }}
    >
      {replace ? (
        <Banner tone="info" note>
          {t("operator.sign_in.replace_note", { name })}
        </Banner>
      ) : (
        <div className="grid gap-stack-xs">
          <p className="text-sm font-medium text-fg">{t("operator.sign_in.redirect", { name })}</p>
          {redirect ? (
            <div className="flex flex-wrap items-center gap-inline-sm">
              <code className="min-w-0 rounded-sm bg-surface px-2 py-1 font-mono text-sm break-all text-fg" data-testid="redirect-address">
                {redirect}
              </code>
              <Button type="button" size="sm" variant="secondary" aria-label={t("operator.sign_in.copy_label", { name })} onClick={() => void copy(redirect)}>
                <Copy aria-hidden />
                {t(copied ? "operator.sign_in.copied" : "operator.sign_in.copy")}
              </Button>
            </div>
          ) : api === null ? (
            <p className="text-sm text-fg-muted">{t("operator.sign_in.redirect_unknown")}</p>
          ) : null}
          <p className="text-sm text-fg-muted">{t("operator.sign_in.redirect_hint")}</p>
        </div>
      )}
      <Field label={t("operator.sign_in.client_id")} description={t(`operator.sign_in.kind.${kind}.client_id_hint`)} error={fieldError("client_id")} announceError>
        {(p) => (
          <Input
            {...p}
            ref={(el) => {
              first.current = el;
              register("client_id")(el);
            }}
            autoComplete="off"
            spellCheck={false}
            maxLength={CLIENT_ID_MAX}
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            onBlur={touch("client_id")}
          />
        )}
      </Field>
      <Field label={t("operator.sign_in.client_secret")} description={t("operator.sign_in.client_secret_hint")} error={fieldError("client_secret")} announceError>
        {(p) => <Input {...p} ref={register("client_secret")} type="password" autoComplete="new-password" maxLength={CLIENT_SECRET_MAX} value={secret} onChange={(e) => setSecret(e.target.value)} onBlur={touch("client_secret")} />}
      </Field>
      {needsIssuer && (
        <Field label={t("operator.sign_in.issuer")} description={t(`operator.sign_in.kind.${kind}.issuer_hint`)} error={fieldError("issuer")} announceError>
          {(p) => (
            <Input
              {...p}
              ref={register("issuer")}
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              maxLength={ISSUER_MAX}
              value={issuer}
              onChange={(e) => setIssuer(e.target.value)}
              onBlur={touch("issuer")}
            />
          )}
        </Field>
      )}
      {!replace && (
        <p className="flex items-start gap-inline-xs text-sm text-fg-muted">
          <Info aria-hidden className="mt-0.5 size-icon-sm shrink-0" />
          {t("operator.sign_in.no_test")}
        </p>
      )}
      {error && !refusedField && <ApiErrorMessage error={error} />}
      <div className="flex flex-wrap gap-inline-sm">
        <Button type="submit" busy={busy} busyLabel={t("ds.busy.saving")}>
          {t(replace ? "operator.sign_in.replace_go" : "operator.sign_in.save", { name })}
        </Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>
          {t("operator.sign_in.cancel")}
        </Button>
      </div>
      <p className="text-xs text-fg-muted">{t("operator.sign_in.step_up_note")}</p>
    </Form>
  );
}
