// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Operator console → Platform health** (M13 `PlatformHealth`, P2-10c).
 *
 * The operator's one page about the whole installation: runner capacity and busy boxes, failing
 * boxes, queue depth and the oldest wait, overdue file purges, sign-up keys still waiting, and the
 * warnings the service derives from them — among them the standing note that some egress allowlist
 * entries reach every workspace (ruling R30).
 *
 * **Not reported is not zero.** The service answers `null` for a part whose module could not be
 * asked (and `runners: {}`), so an unreachable runner never reads as an idle one. Every count here
 * shows "Not reported" for that, never `0`. The one exception the service itself makes is the queue's
 * oldest wait, which is also `null` when the queue is empty: with a depth of `0` that is "nothing
 * waiting", and with any other depth it is still "Not reported".
 *
 * **Read, then the isolation check.** Failing boxes are the reason to want the check, so
 * `runRunnerCheck` sits below the counts, and only here: Maintenance links to it (oaf-ui#109). It
 * starts containers, so it never runs on arrival.
 *
 * The report is refused, never trimmed, for anybody but the operator with a recent second factor;
 * the shell answers the step-up, and any other refusal is shown by its key.
 */
import { useQuery } from "@tanstack/react-query";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { Suspense, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { ApiErrorBanner } from "../../ds/patterns/ApiErrorMessage";
import { Loading, RouteFallback } from "../../ds/patterns/Loading";
import { useT, type Translate } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import operatorScreenWords from "../../i18n/lazy/operatorScreen.json";
import { OperatorFrame } from "./OperatorFrame";
import { RunnerCheck } from "./RunnerCheck";
import { lazyRoute } from "../../lazyRoute";

addCatalogue(operatorScreenWords);

// Loaded with this page, not with the first load (`check:bundle-size`).
const Versions = lazyRoute(() => import("./Versions"));

export type HealthReport = components["schemas"]["HealthReport"];

export const HEALTH_KEY = ["operator", "health"] as const;

export function usePlatformHealth() {
  const client = useApi();
  return useQuery({
    queryKey: HEALTH_KEY,
    queryFn: async (): Promise<HealthReport> => {
      const { data, error } = await client.GET("/v1/operator/health");
      if (!data) throw error;
      return data;
    },
  });
}

/** A count the service sent, or `null`/absent for "nobody reported". Only a real number is a number. */
function reported(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * A wait in seconds as the reader would say it: seconds under two minutes, minutes under two hours,
 * then hours. Localised by `Intl`, so "95 seconds" and "95 segundos" come from the same call.
 */
export function waitText(seconds: number, language: string): string {
  const unit = (value: number, name: "second" | "minute" | "hour") =>
    new Intl.NumberFormat(language, { style: "unit", unit: name, unitDisplay: "long", maximumFractionDigits: name === "hour" ? 1 : 0 }).format(value);
  if (seconds < 120) return unit(Math.round(seconds), "second");
  if (seconds < 7200) return unit(Math.round(seconds / 60), "minute");
  return unit(seconds / 3600, "hour");
}

/** A warning in words, from its code. A code this UI has no words for is still named, never dropped. */
function warningText(code: string, t: Translate, exists: (key: string) => boolean): string {
  const key = `operator.health.warnings.${code.replace(/^health\./, "")}`;
  return exists(key) ? t(key) : t("operator.health.unknown_warning", { code });
}

export default function PlatformHealth() {
  const t = useT();
  const query = usePlatformHealth();
  return (
    <OperatorFrame
      current="health"
      action={
        <Button variant="secondary" busy={query.isFetching} busyLabel={t("ds.busy.checking")} onClick={() => void query.refetch()}>
          <RefreshCw aria-hidden />
          {t("operator.health.refresh")}
        </Button>
      }
    >
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <ApiErrorBanner error={asErrorBody(query.error)} onRetry={() => void query.refetch()} />
      ) : (
        <Report report={query.data} />
      )}
      <Suspense fallback={<RouteFallback />}>
        <Versions />
      </Suspense>
      <RunnerCheck />
    </OperatorFrame>
  );
}

function Report({ report }: { report: HealthReport }) {
  const t = useT();
  const { i18n } = useTranslation();
  const numbers = new Intl.NumberFormat(i18n.language);
  const notReported = t("operator.health.not_reported");
  const count = (value: unknown) => {
    const n = reported(value);
    return n === null ? notReported : numbers.format(n);
  };

  const depth = reported(report.queue_depth);
  const oldest = reported(report.queue_oldest_wait_s);
  const wait = oldest !== null ? waitText(oldest, i18n.language) : depth === 0 ? t("operator.health.nothing_waiting") : notReported;

  return (
    <>
      {report.warnings.length > 0 && (
        // Warnings, not failures (feedback states, F-047): the warning tone and its triangle, which tilts once.
        <section data-tone="warning" className="grid gap-2 rounded-lg border border-transparent bg-warning-bg p-4" aria-labelledby="health-warnings">
          <h2 id="health-warnings" className="flex items-center gap-2 text-base font-semibold text-fg">
            <TriangleAlert aria-hidden className="size-4 shrink-0 fb-tilt-once text-warning" />
            {t("operator.health.warnings_title")}
          </h2>
          <ul aria-labelledby="health-warnings" className="grid list-disc gap-stack-sm pl-5 text-sm text-fg">
            {report.warnings.map((code) => (
              <li key={code} data-code={code}>
                {warningText(code, t, (key) => i18n.exists(key))}
              </li>
            ))}
          </ul>
        </section>
      )}
      <Card id="health-runners" title={t("operator.health.runners_title")}>
        <Fact label={t("operator.health.capacity")} value={count(report.runners.capacity)} />
        <Fact label={t("operator.health.busy")} value={count(report.runners.busy)} />
        <Fact label={t("operator.health.failing_boxes")} value={count(report.failing_boxes)} />
      </Card>
      <Card id="health-queue" title={t("operator.health.queue_title")}>
        <Fact label={t("operator.health.queue_depth")} value={count(report.queue_depth)} />
        <Fact label={t("operator.health.oldest_wait")} value={wait} />
      </Card>
      <Card id="health-housekeeping" title={t("operator.health.housekeeping_title")}>
        <Fact label={t("operator.health.purges_overdue")} value={count(report.purges_overdue)} />
        <Fact label={t("operator.health.signup_keys_pending")} value={count(report.signup_keys_pending)} />
      </Card>
    </>
  );
}

function Card({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="grid gap-3 rounded-lg border border-border bg-surface p-4" aria-labelledby={id}>
      <h2 id={id} className="text-base font-semibold">
        {title}
      </h2>
      <dl className="grid gap-3 sm:grid-cols-3">{children}</dl>
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1">
      <dt className="text-sm font-medium text-fg-muted">{label}</dt>
      <dd className="text-sm text-fg">{value}</dd>
    </div>
  );
}
