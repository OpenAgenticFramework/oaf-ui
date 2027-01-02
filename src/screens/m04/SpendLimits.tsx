// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Soft spend limits** (M04 `getSpendLimits` / `setSpendLimits`, P3-10a): the amounts that warn
 * when the workspace's estimated spend for a UTC day or a UTC month reaches them.
 *
 * **A soft limit refuses nothing.** M4 emits `provider.spend_limit.passed` once per limit per period
 * and an alert rule can email people about it; no run is stopped (M04 open question 4, ruled
 * 2026-10-31). The screen says so beside the form, because "limit" otherwise reads as a cap.
 *
 * **At most one limit per period, and the whole list is sent.** `setSpendLimits` replaces every
 * limit with the list it is given (`[]` removes them all), so saving the monthly limit sends the
 * daily one back unchanged, and removing one sends the other alone. Monthly is offered first: it is
 * the period phase 1 ruled on, and the day is the finer extra the contract allows.
 *
 * **The amount is text, in US dollars.** The service holds `numeric(20,6)` and the only currency is
 * USD (provider prices are in USD); the typed amount is sent as a decimal string so it reaches the
 * service exactly as typed, never through a float. What this screen refuses itself is only what is
 * not a positive amount at all; anything else is the service's to answer.
 *
 * Read with `provider.read`, changed with `provider.manage` (admin and up); without the second the
 * limits are shown and no control is.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Loading } from "../../ds/patterns/Loading";
import { ResultLine } from "../m05/parts";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import settingsScreenWords from "../../i18n/lazy/settingsScreen.json";
import { formatUsd, parseAmount, toUnits, fromUnits } from "../m13/money";

addCatalogue(settingsScreenWords);

export type SpendLimit = components["schemas"]["SpendLimit"];
export type Period = SpendLimit["period"];

export const PROVIDER_MANAGE = "provider.manage";
export const SPEND_LIMITS_KEY = ["spend-limits"] as const;
/** Monthly first: the period phase 1 ruled on. */
export const PERIODS: Period[] = ["month", "day"];

/** The workspace's soft limits, shared by this section and the banner above the usage table. */
export function useSpendLimits() {
  const client = useApi();
  return useQuery({
    queryKey: SPEND_LIMITS_KEY,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/spend-limits");
      if (!data) throw error;
      return data.limits ?? [];
    },
  });
}

/** A stored amount as a person would type it back: "50.000000" reads "50". */
function plain(amount: string): string {
  const units = toUnits(amount);
  return units === null ? amount : fromUnits(units);
}

export function SpendLimits({ mayManage }: { mayManage: boolean }) {
  const t = useT();
  const { i18n } = useTranslation();
  const limits = useSpendLimits();

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-surface p-4" aria-labelledby="spend-limits-title">
      <h2 id="spend-limits-title" className="text-base font-semibold text-fg">
        {t("settings.spend_limits.title")}
      </h2>
      <p className="text-sm text-fg-muted">{t("settings.spend_limits.intro")}</p>
      {limits.isPending && <Loading />}
      {limits.isError && <ApiErrorBanner error={asErrorBody(limits.error)} onRetry={() => void limits.refetch()} />}
      {limits.data && (
        <>
          {limits.data.length === 0 ? (
            <p className="text-sm text-fg">{t("settings.spend_limits.none")}</p>
          ) : (
            <ul className="grid gap-1" aria-label={t("settings.spend_limits.current")}>
              {PERIODS.flatMap((period) => limits.data.filter((l) => l.period === period)).map((limit) => (
                <li key={limit.period} className="text-sm text-fg">
                  {t(`settings.spend_limits.limit_${limit.period}`, { amount: formatUsd(limit.amount, i18n.language) })}
                </li>
              ))}
            </ul>
          )}
          {mayManage && <LimitForm limits={limits.data} />}
        </>
      )}
    </section>
  );
}

function LimitForm({ limits }: { limits: SpendLimit[] }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const queryClient = useQueryClient();
  const current = (p: Period) => limits.find((l) => l.period === p);
  const [period, setPeriod] = useState<Period>("month");
  const [typed, setTyped] = useState(() => (current("month") ? plain(current("month")!.amount) : ""));
  /** What is being sent: the amount (`save`) or a period's removal; `false` while idle. */
  const [busy, setBusy] = useState<false | "save" | Period>(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const amount = parseAmount(typed);
  const invalid = typed.trim() !== "" && amount === null;

  /** Sends the whole list; `true` only when the service stored it. */
  const send = async (action: "save" | Period, next: SpendLimit[], saidAfter: (saved: SpendLimit[]) => string): Promise<boolean> => {
    setBusy(action);
    setError(null);
    setNotice(null);
    try {
      const { data, error: refused } = await client.PUT("/v1/spend-limits", { body: { limits: next } });
      if (!data) throw refused;
      const saved = data.limits ?? [];
      queryClient.setQueryData(SPEND_LIMITS_KEY, saved);
      // The banner's totals depend on which limits exist, so they are read again.
      await queryClient.invalidateQueries({ queryKey: ["usage", "period"] });
      setNotice(saidAfter(saved));
      return true;
    } catch (thrown) {
      setError(asErrorBody(thrown));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (busy || amount === null) return;
    // The other period's limit goes back as it is: the list sent is the whole list.
    const others = limits.filter((l) => l.period !== period);
    void send("save", [...others, { period, amount, currency: "USD" }], (saved) => {
      const stored = saved.find((l) => l.period === period);
      return t(`settings.spend_limits.saved_${period}`, { amount: formatUsd(stored?.amount ?? amount, i18n.language) });
    });
  };

  const remove = (p: Period) => {
    if (busy) return;
    void send(
      p,
      limits.filter((l) => l.period !== p),
      () => t(`settings.spend_limits.removed_${p}`),
    ).then((stored) => {
      // Only a removal the service stored empties the field; a refused one keeps what was there.
      if (stored && p === period) setTyped("");
    });
  };

  return (
    <div className="grid gap-4 border-t border-border pt-4">
      <Form onSubmit={save}>
        <div className="grid gap-stack-sm">
          <span id="spend-limit-period" className="text-sm font-medium text-fg">
            {t("settings.spend_limits.period_label")}
          </span>
          <Select
            value={period}
            onValueChange={(v) => {
              const p = v as Period;
              setPeriod(p);
              setTyped(current(p) ? plain(current(p)!.amount) : "");
              setNotice(null);
            }}
          >
            <SelectTrigger aria-labelledby="spend-limit-period" className="w-full sm:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PERIODS.map((p) => (
                <SelectItem key={p} value={p}>
                  {t(`settings.spend_limits.period.${p}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Field
          label={t("settings.spend_limits.amount_label")}
          description={t("settings.spend_limits.amount_help")}
          error={invalid ? t("settings.spend_limits.amount_invalid") : undefined}
        >
          {(p) => (
            <Input
              {...p}
              className="w-full sm:w-48"
              inputMode="decimal"
              autoComplete="off"
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value);
                setNotice(null);
              }}
            />
          )}
        </Field>
        {error && <ApiErrorMessage error={error} />}
        <ResultLine text={notice} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy === false ? amount === null : busy !== "save"} busy={busy === "save"} busyLabel={t("ds.busy.saving")}>
            {t("settings.spend_limits.save")}
          </Button>
          {PERIODS.filter((p) => current(p)).map((p) => (
            <Button key={p} variant="secondary" disabled={busy !== false && busy !== p} busy={busy === p} busyLabel={t("ds.busy.deleting")} onClick={() => remove(p)}>
              {t(`settings.spend_limits.remove_${p}`)}
            </Button>
          ))}
        </div>
      </Form>
    </div>
  );
}
