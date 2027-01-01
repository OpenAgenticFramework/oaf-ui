// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Operator console → Addresses (oaf-ui#61, `getPublicOrigins`, `setPublicOrigins`): the API's public address and the
 * addresses the interface is opened from. The gateway takes these as its authority for cross-origin calls, so an
 * address missing here is a browser that cannot use the API, and the API address is where sign-in providers send
 * people back (`{api}/v1/auth/callback/{kind}`).
 *
 * **What the server refuses is said at the field** (HIG `entering-data.md`, "Dynamically validate field values"): the
 * grammar is oaf-api's (`m17_setup/origins.py`): lower case, `http` or `https`, a host and an optional port, no path,
 * no trailing slash, no wildcard, no IPv6 literal, at most 32 interface addresses.
 *
 * **The address this page is open from cannot be removed here**: saving without it would lock the operator out of
 * this very page. It is shown as text, with why.
 *
 * **A save that cuts access is reviewed first, in the page** (no dialog, decision 20): changing the API address or
 * removing an interface address shows what changes and what it breaks, with Save changes and Keep editing. Any other
 * save goes straight through. It is reversible by saving again, so this is a review and not an alert (HIG `alerts.md`).
 *
 * `PUT` replaces the pair whole. The form starts from a fresh read and is not refreshed under the operator's edits.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Field, FieldError, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Banner } from "../../ds/patterns/Banner";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { Loading } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/publicOrigins.json";
import { OperatorFrame } from "./OperatorFrame";

addCatalogue(words);

type Origins = components["schemas"]["PublicOrigins"];
export const ORIGINS_KEY = ["operator", "origins"] as const;
export const PROVIDERS_KEY = ["operator", "sign-in-settings"] as const;
/** oaf-api `MAX_UI_ORIGINS`. */
export const MAX_UI_ORIGINS = 32;
const PROVIDER_NAMES: Record<string, string> = { google: "Google", microsoft: "Microsoft", oidc: "OpenID Connect" };

/** oaf-api's `ORIGIN_PATTERN`, anchored, with its 300-character limit. */
const ORIGIN = /^https?:\/\/[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:([1-9][0-9]{0,3}|[1-5][0-9]{4}|6[0-4][0-9]{3}|65[0-4][0-9]{2}|655[0-2][0-9]|6553[0-5]))?$/;

export type OriginProblem = "blank" | "scheme" | "upper" | "path" | "default_port" | "invalid";

/** What is wrong with an address, in the order a person fixes it, or `null` when oaf-api will record it. */
export function originProblem(value: string): OriginProblem | null {
  if (value === "") return "blank";
  if (value.length <= 300 && ORIGIN.test(value)) {
    // oaf-api records it, but a browser leaves the default port out of `Origin`, so it would never match (oaf-api
    // `routes_auth.py` says the same).
    return /^https:\/\/.*:443$|^http:\/\/.*:80$/.test(value) ? "default_port" : null;
  }
  if (!/^https?:\/\//i.test(value)) return "scheme";
  if (value !== value.toLowerCase()) return "upper";
  if (/^https?:\/\/[^/]+\/./i.test(value) || value.endsWith("/")) return "path";
  return "invalid";
}

export default function PublicOrigins() {
  const t = useT();
  const client = useApi();
  const origins = useQuery({
    queryKey: ORIGINS_KEY,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/operator/origins");
      if (!data) throw error;
      return data;
    },
    // The form copies what it is shown once: saving a cached copy could undo another operator's change.
    refetchOnWindowFocus: false,
  });
  return (
    <OperatorFrame current="addresses">
      <div className="oaf-plate grid gap-stack-sm">
        <h2 className="text-base font-semibold text-fg">{t("operator.origins.title")}</h2>
        <p className="text-sm text-fg-muted">{t("operator.origins.intro")}</p>
      </div>
      {origins.isError && <ApiErrorBanner error={asErrorBody(origins.error)} onRetry={() => void origins.refetch()} />}
      {!origins.isError && !(origins.data && origins.isFetchedAfterMount) && <Loading />}
      {origins.data && origins.isFetchedAfterMount && !origins.isError && <OriginsForm initial={origins.data} />}
    </OperatorFrame>
  );
}

/**
 * The standing warnings of the saved layout, as one note (one banner per surface): titled by the warning when there is
 * one, and by "Two things to check" with each as a paragraph when there are both.
 */
function Warnings({ warnings }: { warnings: Origins["warnings"] }) {
  const t = useT();
  const found = (["not_https", "cross_site"] as const).filter((w) => warnings.includes(w));
  if (found.length === 0) return null;
  if (found.length === 1)
    return (
      <Banner tone="warning" note title={t(`operator.origins.${found[0]}_title`)}>
        {t(`operator.origins.${found[0]}_body`)}
      </Banner>
    );
  return (
    <Banner tone="warning" note title={t("operator.origins.both_title")}>
      {found.map((w) => (
        <p key={w}>
          <span className="font-semibold">{t(`operator.origins.${w}_title`)}.</span> {t(`operator.origins.${w}_body`)}
        </p>
      ))}
    </Banner>
  );
}

type Row = { key: number; value: string };

/** Starts from what the server holds; mounted only once that is known, and again after each save. */
function OriginsForm({ initial: first }: { initial: Origins }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const queryClient = useQueryClient();
  const here = window.location.origin;
  const [initial, setInitial] = useState(first);
  const [api, setApi] = useState(first.api_public_origin);
  const nextKey = useRef(first.ui_origins.length);
  const [rows, setRows] = useState<Row[]>(first.ui_origins.map((value, key) => ({ key, value })));
  // The saved row this page is open from, by key: only it is shown as text and kept. A new row with the same address
  // stays an input, so it can be fixed or removed (review P1-2).
  const hereOf = (saved: Row[]) => saved.find((r) => r.value === here)?.key ?? null;
  const [hereKey, setHereKey] = useState<number | null>(() => hereOf(first.ui_origins.map((value, key) => ({ key, value }))));
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [saved, setSaved] = useState(false);
  const inputs = useRef(new Map<string, HTMLElement>());
  const focusNext = useRef<string | null>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  // The providers that send people back to the API address, for the review; while loading or refused, the review says
  // it without naming them.
  const providers = useQuery({
    queryKey: PROVIDERS_KEY,
    queryFn: async () => {
      const { data, error: refused } = await client.GET("/v1/operator/sign-in-settings");
      if (!data) throw refused;
      return data;
    },
  });
  const configured = providers.data ? providers.data.providers.filter((p) => p.configured).map((p) => PROVIDER_NAMES[p.kind] ?? p.kind) : null;

  useEffect(() => {
    if (focusNext.current === null) return;
    inputs.current.get(focusNext.current)?.focus();
    focusNext.current = null;
  }, [rows, reviewing]);
  useEffect(() => {
    if (reviewing) reviewHeading.current?.focus();
  }, [reviewing]);

  const list = new Intl.ListFormat(i18n.language, { type: "conjunction" });
  const uiValues = rows.map((r) => r.value.trim());
  const apiValue = api.trim();
  // A repeated address is the editable row's problem, never the kept row's (which is text and cannot be fixed), in
  // whichever order they come; otherwise the later of two repeats (review-439b, P2-A).
  const keptIndex = rows.findIndex((r) => r.key === hereKey);
  const repeats = (i: number) =>
    i !== keptIndex && (uiValues.indexOf(uiValues[i]) !== i || (keptIndex >= 0 && uiValues[keptIndex] === uiValues[i]));
  const problemOf = (name: string, value: string, index?: number): string | undefined => {
    if (!submitted && !touched.has(name)) return undefined;
    const problem = originProblem(value);
    if (problem) return t(`operator.origins.problem.${problem}`);
    if (index !== undefined && repeats(index)) return t("operator.origins.problem.duplicate");
    if (index !== undefined && index >= MAX_UI_ORIGINS) return t("operator.origins.problem.too_many", { max: MAX_UI_ORIGINS });
    return undefined;
  };
  const firstInvalid = (): string | null => {
    if (originProblem(apiValue)) return "api";
    const bad = uiValues.findIndex((v, i) => originProblem(v) !== null || repeats(i) || i >= MAX_UI_ORIGINS);
    return bad < 0 ? null : `ui-${rows[bad].key}`;
  };
  const dropped = initial.ui_origins.filter((o) => !uiValues.includes(o));
  const apiChanged = apiValue !== initial.api_public_origin;
  // oaf-api sends provider sign-in back to the first interface address and builds emailed links on it
  // (`oidc.py`, `sessions.py`); with none, provider sign-in answers `platform.unavailable` (review P1-1).
  const firstBefore = initial.ui_origins[0] ?? null;
  const firstAfter = uiValues[0] ?? null;
  const firstChanged = firstBefore !== null && firstAfter !== firstBefore;

  const edited = () => {
    setSaved(false);
    setReviewing(false);
  };
  const touch = (name: string) => setTouched((s) => (s.has(name) ? s : new Set(s).add(name)));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.PUT("/v1/operator/origins", { body: { api_public_origin: apiValue, ui_origins: uiValues } });
      if (!data) throw refused;
      queryClient.setQueryData(ORIGINS_KEY, data);
      setInitial(data);
      setApi(data.api_public_origin);
      const savedRows = data.ui_origins.map((value) => ({ key: nextKey.current++, value }));
      setRows(savedRows);
      setHereKey(hereOf(savedRows));
      focusNext.current = "save";
      setTouched(new Set());
      setSubmitted(false);
      setReviewing(false);
      setSaved(true);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  const submit = () => {
    setSubmitted(true);
    setSaved(false);
    const bad = firstInvalid();
    if (bad) {
      inputs.current.get(bad)?.focus();
      return;
    }
    // Also when only the first address changes: sign-in and emailed links move with it (review-439b, P2-B).
    if ((apiChanged || dropped.length > 0 || firstChanged) && !reviewing) {
      setReviewing(true);
      return;
    }
    void save();
  };

  const full = rows.length >= MAX_UI_ORIGINS;
  const apiProblem = problemOf("api", apiValue);

  return (
    <>
      <Warnings warnings={initial.warnings} />
      <div className="grid gap-stack-md rounded-lg border border-border bg-surface p-inset-lg">
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) submit();
          }}
        >
          <Field label={t("operator.origins.api")} description={t("operator.origins.api_hint")} error={apiProblem} announceError>
            {(p) => (
              <Input
                {...p}
                ref={(el) => {
                  if (el) inputs.current.set("api", el);
                  else inputs.current.delete("api");
                }}
                type="url"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                className="font-mono"
                value={api}
                onChange={(e) => {
                  setApi(e.target.value);
                  edited();
                }}
                onBlur={() => touch("api")}
              />
            )}
          </Field>
          <fieldset className="grid min-w-0 gap-stack-sm" aria-describedby="origins-ui-hint">
            <legend className="mb-stack-sm text-sm font-medium text-fg">{t("operator.origins.ui")}</legend>
            <ul className="grid gap-stack-sm">
              {rows.map((row, i) => {
                const name = `ui-${row.key}`;
                const firstNote = i === 0 && (
                  <p id={`${name}-first`} className="text-sm text-fg-muted">
                    {t("operator.origins.first")}
                  </p>
                );
                if (row.key === hereKey)
                  return (
                    <li key={row.key} className="grid gap-stack-xs">
                      <div className="flex min-h-control flex-wrap items-center justify-between gap-x-inline-md gap-y-stack-xs" data-testid="origin-here">
                        <span className="font-mono text-sm break-all text-fg">{row.value}</span>
                        <span className="inline-flex items-center gap-inline-xs text-sm text-fg-muted">
                          <CircleCheck aria-hidden className="size-icon-sm shrink-0" />
                          {t("operator.origins.here")}
                        </span>
                      </div>
                      {firstNote}
                    </li>
                  );
                const problem = problemOf(name, uiValues[i], i);
                return (
                  <li key={row.key} className="grid gap-stack-xs">
                    <div className="flex items-center gap-inline-sm">
                      <Input
                        ref={(el) => {
                          if (el) inputs.current.set(name, el);
                          else inputs.current.delete(name);
                        }}
                        aria-label={t("operator.origins.ui_n", { n: i + 1 })}
                        aria-invalid={problem ? true : undefined}
                        aria-describedby={[problem && `${name}-err`, i === 0 && `${name}-first`].filter(Boolean).join(" ") || undefined}
                        type="url"
                        inputMode="url"
                        autoComplete="off"
                        spellCheck={false}
                        className="min-w-0 flex-1 font-mono"
                        value={row.value}
                        onChange={(e) => {
                          const value = e.target.value;
                          setRows((rs) => rs.map((r) => (r.key === row.key ? { ...r, value } : r)));
                          edited();
                        }}
                        onBlur={() => touch(name)}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={t("operator.origins.remove_label", { address: row.value || t("operator.origins.ui_n", { n: i + 1 }) })}
                        onClick={() => {
                          const next = rows[i + 1] ?? rows[i - 1];
                          setRows((rs) => rs.filter((r) => r.key !== row.key));
                          focusNext.current = next && next.key !== hereKey ? `ui-${next.key}` : "add";
                          edited();
                        }}
                      >
                        <Trash2 aria-hidden />
                        {t("operator.origins.remove")}
                      </Button>
                    </div>
                    {problem && (
                      <FieldError id={`${name}-err`} announce>
                        {problem}
                      </FieldError>
                    )}
                    {firstNote}
                  </li>
                );
              })}
            </ul>
            <div id="origins-ui-hint" className="grid gap-stack-xs text-sm text-fg-muted">
              <p>{t("operator.origins.ui_hint", { max: MAX_UI_ORIGINS })}</p>
              {hereKey !== null && <p>{t("operator.origins.here_why")}</p>}
            </div>
            <Button
              ref={(el) => {
                if (el) inputs.current.set("add", el);
                else inputs.current.delete("add");
              }}
              type="button"
              size="sm"
              variant="ghost"
              className="justify-self-start"
              disabled={full}
              onClick={() => {
                const key = nextKey.current++;
                setRows((rs) => [...rs, { key, value: "" }]);
                focusNext.current = `ui-${key}`;
                edited();
              }}
            >
              <Plus aria-hidden />
              {t("operator.origins.add")}
            </Button>
            {full && <p className="text-sm text-fg-muted">{t("operator.origins.full", { max: MAX_UI_ORIGINS })}</p>}
          </fieldset>
          {error && <ApiErrorMessage error={error} />}
          {reviewing ? (
            <div className="grid gap-stack-sm rounded-md bg-surface-muted p-inset-md" role="group" aria-labelledby="origins-review" data-testid="origins-review">
              <h3
                id="origins-review"
                ref={reviewHeading}
                tabIndex={-1}
                className="font-semibold text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {t("operator.origins.review_title")}
              </h3>
              <dl className="grid gap-stack-xs text-sm">
                {apiChanged && (
                  <div className="grid gap-x-inline-md sm:grid-cols-[8rem_minmax(0,1fr)]">
                    <dt className="text-fg-muted">{t("operator.origins.review_api")}</dt>
                    <dd className="font-mono break-all text-fg">
                      {initial.api_public_origin} → {apiValue}
                    </dd>
                  </div>
                )}
                {dropped.length > 0 && (
                  <div className="grid gap-x-inline-md sm:grid-cols-[8rem_minmax(0,1fr)]">
                    <dt className="text-fg-muted">{t("operator.origins.review_removed")}</dt>
                    <dd className="grid font-mono break-all text-fg">
                      {dropped.map((o) => (
                        <span key={o}>{o}</span>
                      ))}
                    </dd>
                  </div>
                )}
              </dl>
              {apiChanged && (
                <p className="text-sm text-fg">
                  {configured === null
                    ? t("operator.origins.review_api_unknown")
                    : configured.length > 0
                      ? t("operator.origins.review_api_providers", { providers: list.format(configured), count: configured.length })
                      : t("operator.origins.review_api_none")}{" "}
                  {t("operator.origins.review_api_connections")}
                </p>
              )}
              {firstChanged && (
                <p className="text-sm text-fg">
                  {firstAfter === null ? t("operator.origins.review_first_none") : t("operator.origins.review_first", { address: firstAfter })}
                </p>
              )}
              {dropped.length > 0 && <p className="text-sm text-fg">{t("operator.origins.review_removed_body", { addresses: list.format(dropped) })}</p>}
              <div className="flex flex-wrap gap-inline-sm">
                <Button type="submit" busy={busy} busyLabel={t("ds.busy.saving")}>
                  {t("operator.origins.save_changes")}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    focusNext.current = "save";
                    setReviewing(false);
                  }}
                >
                  {t("operator.origins.keep_editing")}
                </Button>
              </div>
            </div>
          ) : (
            <Button
              ref={(el) => {
                if (el) inputs.current.set("save", el);
                else inputs.current.delete("save");
              }}
              type="submit"
              className="w-fit"
              busy={busy}
              busyLabel={t("ds.busy.saving")}
            >
              {t("operator.origins.save")}
            </Button>
          )}
          <p role="status" className="inline-flex w-fit items-center gap-inline-xs text-sm text-success empty:hidden">
            {saved && (
              <>
                <DrawIcon icon={CircleCheck} className="size-icon-sm shrink-0" />
                {t("operator.origins.saved")}
              </>
            )}
          </p>
          <p className="text-xs text-fg-muted">{t("operator.origins.step_up_note")}</p>
        </Form>
      </div>
    </>
  );
}
