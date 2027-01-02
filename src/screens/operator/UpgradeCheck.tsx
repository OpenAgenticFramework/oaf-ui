// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Operator console → Maintenance: the last upgrade check** (M17, P2-9e; owner decision D2, option A).
 *
 * Shows the last `oaf-admin upgrade-check` result — when it ran, which release it tried, whether it
 * passed and, in plain words, each thing it says would break — and the exact `oaf-admin` command to
 * upgrade, check again or roll back. **It is read-only.** The upgrade and the rollback stay commands
 * because they need the maintenance credential (`oaf_maint`) that a person holds on the host, so there
 * is no button here that could start one.
 *
 * **A pass is both halves.** `passed` is shown as a pass only when no problem is listed beside it:
 * the service already promises that, and a screen that trusted one half would show a green badge
 * over a list of breakages if the two ever drifted apart.
 *
 * **No check yet is an empty state, not an error.** `getLastUpgradeCheck` answers `404
 * maintenance.not_found` when none has ever run, because a body carrying `passed` is one a caller
 * could read as a pass. Here that is the empty state, with the command that runs the first check.
 *
 * **An unfilled placeholder is blanked.** oaf-api drops an empty param rather than send it, so a
 * report that lacks (say) the failing module leaves `{module}` in the catalogue's sentence. Every
 * placeholder the template names is filled — with the param, or with nothing — and the hole that
 * leaves (`()`, a double space, a space before a full stop) is closed.
 *
 * **The isolation check is on Platform health only** (oaf-ui#109, audit W9: one place for each
 * thing), beside the failing boxes it explains. Maintenance says where it is and links there.
 */
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Lock, XCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { i18n as I18n } from "i18next";
import { asErrorBody, isApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { Loading } from "../../ds/patterns/Loading";
import { OperatorFrame } from "./OperatorFrame";
import { useT, type Translate } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import operatorScreenWords from "../../i18n/lazy/operatorScreen.json";
import { Link } from "../../shell/router";

addCatalogue(operatorScreenWords);

export type LastUpgradeCheck = components["schemas"]["LastUpgradeCheck"];
export type UpgradeCheckProblem = components["schemas"]["UpgradeCheckProblem"];

/** Platform health, where the isolation check is run. */
const HEALTH_PATH = "/operator/health";

export const UPGRADE_CHECK_KEY = ["operator", "upgrade-check"] as const;

/** Params that are byte counts: decimal text from the service, grouped for the reader here. */
const BYTE_PARAMS = new Set(["free_bytes", "required_bytes", "database_bytes"]);

/** The last check, or `null` when none has ever run. Any other refusal is thrown to be shown. */
export function useLastUpgradeCheck() {
  const client = useApi();
  return useQuery({
    queryKey: UPGRADE_CHECK_KEY,
    queryFn: async (): Promise<LastUpgradeCheck | null> => {
      const { data, error } = await client.GET("/v1/operator/upgrade-check");
      if (data) return data;
      if (isApiErrorBody(error) && error.error.code === "maintenance.not_found") return null;
      throw error;
    },
  });
}

/** Whether a check passed: `passed`, **and** nothing listed as breaking. */
export function checkPassed(check: LastUpgradeCheck): boolean {
  return check.passed && check.problems.length === 0;
}

/**
 * One problem in plain words, from its `message_key` in the catalogue. Every placeholder the
 * template names is filled, blank when the service sent no param for it, and the gap that leaves is
 * closed. A key this UI has no words for is still named by its code rather than dropped.
 */
export function problemText(problem: UpgradeCheckProblem, t: Translate, i18n: I18n): string {
  if (!i18n.exists(problem.message_key)) return t("operator.upgrade_check.unknown_problem", { code: problem.code });
  const template = String(i18n.getResource(i18n.language, "translation", problem.message_key) ?? i18n.getResource("en", "translation", problem.message_key) ?? "");
  const numbers = new Intl.NumberFormat(i18n.language);
  const given = (name: string) => (problem.params[name] ?? "") !== "";
  // The hole is closed in the **template**, before any value goes in: a finding is the service's
  // own text (a function signature such as `oaf.f()`, say) and must reach the reader unchanged.
  const shaped = template
    .replace(/\{(\w+)\}/g, (hole, name: string) => (given(name) ? hole : ""))
    .replace(/\s*\(\s*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([.,:;])/g, "$1")
    .replace(/:\s*$/, "")
    .trim();
  return shaped.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = problem.params[name];
    return BYTE_PARAMS.has(name) && /^\d+$/.test(value) ? numbers.format(Number(value)) : value;
  });
}

export default function Maintenance() {
  const t = useT();
  return (
    <OperatorFrame current="maintenance">
      <UpgradeCheck />
      <section className="grid gap-1 rounded-lg border border-border bg-surface p-4" aria-labelledby="maintenance-isolation">
        <h2 id="maintenance-isolation" className="text-base font-semibold text-fg">
          {t("operator.runner_check.title")}
        </h2>
        <p className="text-sm text-fg-muted">{t("operator.maintenance.isolation_body")}</p>
        <Link href={HEALTH_PATH} className="w-fit text-sm text-accent underline-offset-4 hover:underline">
          {t("operator.maintenance.isolation_link")}
        </Link>
      </section>
    </OperatorFrame>
  );
}

/** The last check's card and the commands that follow from it. */
export function UpgradeCheck() {
  const t = useT();
  const query = useLastUpgradeCheck();

  if (query.isPending) return <Loading />;
  if (query.isError) return <ApiErrorMessage error={asErrorBody(query.error)} />;

  const check = query.data;
  if (check === null) {
    return (
      <section className="grid gap-3 rounded-lg border border-dashed border-border-strong bg-surface p-6" aria-labelledby="upgrade-check-empty">
        <h2 id="upgrade-check-empty" className="text-lg font-semibold">
          {t("operator.upgrade_check.empty_title")}
        </h2>
        <p className="text-sm text-fg-muted">{t("operator.upgrade_check.empty_body")}</p>
        <Command text={t("operator.upgrade_check.cmd_check", { version: t("operator.upgrade_check.version_placeholder") })} />
      </section>
    );
  }
  return (
    <>
      <LastCheck check={check} />
      <Commands check={check} />
    </>
  );
}

function LastCheck({ check }: { check: LastUpgradeCheck }) {
  const t = useT();
  const { i18n } = useTranslation();
  const passed = checkPassed(check);
  const time = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "medium" });
  return (
    <section className="grid gap-4 rounded-lg border border-border bg-surface p-4" aria-labelledby="upgrade-check-title">
      <h2 id="upgrade-check-title" className="text-base font-semibold">
        {t("operator.upgrade_check.title")}
      </h2>
      <p className="text-sm text-fg-muted">{t("operator.upgrade_check.intro")}</p>
      <dl className="grid gap-3 sm:grid-cols-3">
        <div className="grid gap-1">
          <dt className="text-sm font-medium text-fg-muted">{t("operator.upgrade_check.ran_at")}</dt>
          <dd className="text-sm text-fg">
            <time dateTime={check.ran_at}>{time.format(new Date(check.ran_at))}</time>
          </dd>
        </div>
        <div className="grid gap-1">
          <dt className="text-sm font-medium text-fg-muted">{t("operator.upgrade_check.target_version")}</dt>
          <dd className="font-mono text-sm break-all text-fg">{check.target_version ?? t("operator.upgrade_check.unknown_version")}</dd>
        </div>
        <div className="grid gap-1">
          <dt className="text-sm font-medium text-fg-muted">{t("operator.upgrade_check.result")}</dt>
          <dd>
            {passed ? (
              <Badge tone="ok" icon={CheckCircle2}>
                {t("operator.upgrade_check.passed")}
              </Badge>
            ) : (
              <Badge tone="danger" icon={XCircle}>
                {t("operator.upgrade_check.not_passed")}
              </Badge>
            )}
          </dd>
        </div>
      </dl>
      {check.problems.length > 0 ? (
        <div className="grid gap-2">
          <h3 id="upgrade-check-breaks" className="text-sm font-semibold">
            {t("operator.upgrade_check.what_breaks")}
          </h3>
          <ul aria-labelledby="upgrade-check-breaks" className="grid list-disc gap-stack-sm pl-5 text-sm text-fg">
            {check.problems.map((problem, index) => (
              <li key={`${problem.code}-${index}`} data-code={problem.code} className="wrap-anywhere">
                {problemText(problem, t, i18n)}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        passed && <p className="text-sm text-fg">{t("operator.upgrade_check.nothing_breaks")}</p>
      )}
    </section>
  );
}

function Commands({ check }: { check: LastUpgradeCheck }) {
  const t = useT();
  const version = check.target_version ?? t("operator.upgrade_check.version_placeholder");
  return (
    <section className="grid gap-4 rounded-lg border border-border bg-surface p-4" aria-labelledby="upgrade-check-commands">
      <h2 id="upgrade-check-commands" className="text-base font-semibold">
        {t("operator.upgrade_check.commands_title")}
      </h2>
      <p className="text-sm text-fg-muted">{t("operator.upgrade_check.commands_body")}</p>
      {checkPassed(check) ? (
        <div className="grid gap-stack-sm">
          <h3 className="text-sm font-semibold">{t("operator.upgrade_check.upgrade_label")}</h3>
          <Command text={t("operator.upgrade_check.cmd_upgrade", { version })} />
        </div>
      ) : (
        <div className="grid gap-stack-sm">
          <h3 className="text-sm font-semibold">{t("operator.upgrade_check.check_label")}</h3>
          {/* Blocked until a check passes (feedback states, F-091): the closed lock in the blocked tone, then the words. */}
          <p data-blocked-reason="" className="inline-flex items-start gap-inline-xs text-sm text-fg">
            <Lock aria-hidden className="mt-0.5 size-icon-sm shrink-0 text-blocked" />
            <span>{t("operator.upgrade_check.upgrade_blocked")}</span>
          </p>
          <Command text={t("operator.upgrade_check.cmd_check", { version })} />
        </div>
      )}
      <div className="grid gap-stack-sm">
        <h3 className="text-sm font-semibold">{t("operator.upgrade_check.rollback_label")}</h3>
        <Command text={t("operator.upgrade_check.cmd_rollback")} />
      </div>
    </section>
  );
}

/** A command to copy onto the host: monospaced, wrapping rather than widening the page. */
function Command({ text }: { text: string }) {
  return (
    <pre className="rounded-md border border-border bg-surface-muted px-3 py-2 font-mono text-xs whitespace-pre-wrap text-fg wrap-anywhere">
      <code>{text}</code>
    </pre>
  );
}
