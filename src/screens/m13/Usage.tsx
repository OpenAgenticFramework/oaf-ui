// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Settings → Usage** (M13 `getUsage`, P3-10a): tokens and estimated spend by provider, by agent and
 * by day; the workspace's soft spend limits (M04, `SpendLimits`); and a banner while a soft limit
 * is passed.
 *
 * **Admins and up** (M13's `usage.read`, `min_role="admin"`). A section of the settings page
 * (`settings/Settings.tsx`), which opens General for anybody else, so no usage read starts for them.
 *
 * **Every number is the API's.** Each row is one `UsageRow` as `getUsage` answers it, every page
 * walked, and the totals row is their exact sum (decimal strings added as scaled integers, never as
 * floats). `unknown_usage_calls` is shown, not dropped: those calls add nothing to the estimated
 * spend, and a total that silently excludes them is a number somebody would act on.
 *
 * **By agent is one row per published version**, as oaf-api#54 groups it: the key is the trusted
 * `version_ref` (`agent:agt_…:3`), named here through M6's `getAgent`, and the version beside it.
 * Usage that belongs to no agent (a key test, a workflow) is not on that page; the screen says
 * where to find it rather than leave the totals looking short.
 *
 * **The banner is worked out from the same two reads M4 compares** (M04 section 3): the estimated
 * spend for the current UTC day or UTC month, totalled from `getUsage` from the period's start, set
 * against the limit for that period. It warns as M4 does, from the moment the total *reaches* the
 * amount, and says that nothing was stopped.
 */
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { walkPages } from "../../api/paging";
import { useApi, useMyActions } from "../../api/react";
import type { components } from "../../api/schema";
import { AgentRobotAvatar } from "../../ds/avatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../ds/components/tabs";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Banner } from "../../ds/patterns/Banner";
import { Loading } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import settingsScreenWords from "../../i18n/lazy/settingsScreen.json";
import { Link } from "../../shell/router";
import { PROVIDERS_KEY, type Provider } from "../connections/ProviderForm";
import { useAgent } from "../m06/agents";
import { PROVIDER_MANAGE, SpendLimits, useSpendLimits, type Period, type SpendLimit } from "../m04/SpendLimits";
import { ALERT_READ } from "../settings/AlertRules";
import { useUtcClock } from "./clock";
import { formatUsd, reaches, sumDecimals } from "./money";

addCatalogue(settingsScreenWords);

export type UsageRow = components["schemas"]["UsageRow"];
export type Group = "provider" | "agent" | "day";
export type Range = "month" | "last_30_days" | "all";

export const USAGE_READ = "usage.read";
export const GROUPS: Group[] = ["provider", "agent", "day"];
const RANGES: Range[] = ["month", "last_30_days", "all"];
/** The most `getUsage` gives in one page; the screen walks every page either way. */
const PAGE = 200;
const DAY_MS = 86_400_000;

/** The start of the current UTC day or UTC month: the period M4 totals a soft limit over. */
export function periodStart(period: Period, now: Date = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), period === "month" ? 1 : now.getUTCDate())).toISOString();
}

/**
 * Where a range starts, or `undefined` for all time. "Last 30 days" is exactly thirty times
 * twenty-four hours before `now`, not since a midnight; "this month" is the UTC month's start.
 */
export function rangeStart(range: Range, now: Date): string | undefined {
  if (range === "all") return undefined;
  if (range === "month") return periodStart("month", now);
  return new Date(now.getTime() - 30 * DAY_MS).toISOString();
}

/** Every group `getUsage` answers for `groupBy` from `from` on, all pages walked. */
function useUsageRows(groupBy: Group | "provider", from: string | undefined, keyPrefix: readonly string[] = ["usage", "table"]) {
  const client = useApi();
  return useQuery({
    queryKey: [...keyPrefix, groupBy, from ?? null],
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/usage", { params: { query: { group_by: groupBy, from, limit: PAGE, cursor } } });
        if (!data) throw error;
        return data;
      }),
  });
}

export interface Totals {
  calls: number;
  input_tokens: number;
  output_tokens: number;
  cached_tokens: number;
  unknown_usage_calls: number;
  estimated_spend: string;
}

/** The exact totals of `rows`: integers added, decimal strings added exactly. */
export function totalsOf(rows: UsageRow[]): Totals {
  return {
    calls: rows.reduce((n, r) => n + r.calls, 0),
    input_tokens: rows.reduce((n, r) => n + r.input_tokens, 0),
    output_tokens: rows.reduce((n, r) => n + r.output_tokens, 0),
    cached_tokens: rows.reduce((n, r) => n + r.cached_tokens, 0),
    unknown_usage_calls: rows.reduce((n, r) => n + r.unknown_usage_calls, 0),
    estimated_spend: sumDecimals(rows.map((r) => r.estimated_spend)),
  };
}

/** An agent version ref as M9 writes it: `agent:<agent id>:<version or test snapshot>`. */
export function parseAgentRef(key: string | null): { agentId: string; version: string } | null {
  const m = /^agent:([^:]+):(.+)$/.exec(key ?? "");
  return m ? { agentId: m[1], version: m[2] } : null;
}

export default function Usage() {
  const t = useT();
  const actions = useMyActions();
  // Moves at each UTC midnight and when the page comes back on another day, so the periods below
  // are the current ones on a page that stays open.
  const clock = useUtcClock();
  return (
    <>
      <p className="text-sm text-fg-muted">{t("settings.usage.intro")}</p>
      <SoftLimitBanners mayReadAlerts={actions.has(ALERT_READ)} clock={clock} />
      <SpendLimits mayManage={actions.has(PROVIDER_MANAGE)} />
      <UsageSection clock={clock} />
    </>
  );
}

/** One banner per soft limit the current period has reached. Nothing while none has. */
function SoftLimitBanners({ mayReadAlerts, clock }: { mayReadAlerts: boolean; clock: Date }) {
  const limits = useSpendLimits().data ?? [];
  return (
    <>
      {limits.map((limit) => (
        <SoftLimitBanner key={limit.period} limit={limit} mayReadAlerts={mayReadAlerts} clock={clock} />
      ))}
    </>
  );
}

function SoftLimitBanner({ limit, mayReadAlerts, clock }: { limit: SpendLimit; mayReadAlerts: boolean; clock: Date }) {
  const t = useT();
  const { i18n } = useTranslation();
  const usage = useUsageRows("provider", periodStart(limit.period, clock), ["usage", "period"]);
  // A refused read is said: a banner that quietly fails to appear is the case this exists for.
  if (usage.isError) return <ApiErrorMessage error={asErrorBody(usage.error)} />;
  if (!usage.data) return null;
  const totals = totalsOf(usage.data);
  if (!reaches(totals.estimated_spend, limit.amount)) return null;
  // A warning (feedback states, F-046): the warning tone, its triangle tilts once; not the running tone.
  return (
    <Banner tone="warning" data-testid={`soft-limit-banner-${limit.period}`} title={t(`settings.usage.banner_title_${limit.period}`)}>
      <p>
        {t(`settings.usage.banner_body_${limit.period}`, {
          spent: formatUsd(totals.estimated_spend, i18n.language),
          limit: formatUsd(limit.amount, i18n.language),
        })}
      </p>
      {totals.unknown_usage_calls > 0 && <p>{t("settings.usage.banner_unpriced", { count: totals.unknown_usage_calls })}</p>}
      {mayReadAlerts && (
        <Link href="/settings/alerts" className="w-fit underline underline-offset-4">
          {t("settings.usage.banner_alerts")}
        </Link>
      )}
    </Banner>
  );
}

function UsageSection({ clock }: { clock: Date }) {
  const t = useT();
  const [group, setGroup] = useState<Group>("provider");
  // When the range was picked: "last 30 days" counts back from then. The clock moving on (a new
  // UTC day) moves every range with it; whichever is later is the one measured from.
  const [range, setRange] = useState<{ range: Range; pickedAt: Date }>(() => ({ range: "month", pickedAt: new Date() }));
  const from = rangeStart(range.range, clock > range.pickedAt ? clock : range.pickedAt);

  return (
    <section className="grid gap-3" aria-labelledby="usage-title">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="usage-title" className="mr-auto text-base font-semibold text-fg">
          {t("settings.usage.table_title")}
        </h2>
        <span id="usage-range" className="text-sm text-fg-muted">
          {t("settings.usage.range_label")}
        </span>
        <Select value={range.range} onValueChange={(v) => setRange({ range: v as Range, pickedAt: new Date() })}>
          <SelectTrigger aria-labelledby="usage-range" className="w-full sm:w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RANGES.map((r) => (
              <SelectItem key={r} value={r}>
                {t(`settings.usage.range.${r}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Tabs value={group} onValueChange={(v) => setGroup(v as Group)}>
        <TabsList aria-label={t("settings.usage.group_label")}>
          {GROUPS.map((g) => (
            <TabsTrigger key={g} value={g}>
              {t(`settings.usage.group.${g}`)}
            </TabsTrigger>
          ))}
        </TabsList>
        {GROUPS.map((g) => (
          <TabsContent key={g} value={g}>
            <UsageTable group={g} from={from} />
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}

function UsageTable({ group, from }: { group: Group; from: string | undefined }) {
  const t = useT();
  const { i18n } = useTranslation();
  const usage = useUsageRows(group, from);
  const numbers = new Intl.NumberFormat(i18n.language);

  if (usage.isPending) return <Loading />;
  if (usage.isError) return <ApiErrorMessage error={asErrorBody(usage.error)} />;
  const rows = usage.data;
  const totals = totalsOf(rows);

  return (
    <div className="grid gap-3">
      {group === "agent" && <p className="text-sm text-fg-muted">{t("settings.usage.agent_note")}</p>}
      {rows.length === 0 ? (
        <p className="text-sm text-fg-muted">{t("settings.usage.empty")}</p>
      ) : (
        <Table stack data-testid={`usage-table-${group}`}>
          <TableCaption>{t(`settings.usage.caption.${group}`)}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>{t(`settings.usage.column.${group}`)}</TableHead>
              <TableHead className="text-right">{t("settings.usage.column.calls")}</TableHead>
              <TableHead className="text-right">{t("settings.usage.column.input_tokens")}</TableHead>
              <TableHead className="text-right">{t("settings.usage.column.output_tokens")}</TableHead>
              <TableHead className="text-right">{t("settings.usage.column.cached_tokens")}</TableHead>
              <TableHead className="text-right">{t("settings.usage.column.estimated_spend")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.key ?? ""} data-usage-key={row.key ?? ""}>
                <TableCell slot="title" className="font-medium">
                  <GroupName group={group} usageKey={row.key} />
                </TableCell>
                <TableCell label={t("settings.usage.column.calls")} className="text-right tabular-nums">{numbers.format(row.calls)}</TableCell>
                <TableCell label={t("settings.usage.column.input_tokens")} className="text-right tabular-nums">{numbers.format(row.input_tokens)}</TableCell>
                <TableCell label={t("settings.usage.column.output_tokens")} className="text-right tabular-nums">{numbers.format(row.output_tokens)}</TableCell>
                <TableCell label={t("settings.usage.column.cached_tokens")} className="text-right tabular-nums">{numbers.format(row.cached_tokens)}</TableCell>
                <TableCell label={t("settings.usage.column.estimated_spend")} className="text-right tabular-nums">
                  {formatUsd(row.estimated_spend, i18n.language)}
                  {row.unknown_usage_calls > 0 && (
                    <span className="block text-xs text-fg-muted">{t("settings.usage.unpriced", { count: row.unknown_usage_calls })}</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow data-usage-total="">
              <TableCell slot="title">{t("settings.usage.total")}</TableCell>
              <TableCell label={t("settings.usage.column.calls")} className="text-right tabular-nums">{numbers.format(totals.calls)}</TableCell>
              <TableCell label={t("settings.usage.column.input_tokens")} className="text-right tabular-nums">{numbers.format(totals.input_tokens)}</TableCell>
              <TableCell label={t("settings.usage.column.output_tokens")} className="text-right tabular-nums">{numbers.format(totals.output_tokens)}</TableCell>
              <TableCell label={t("settings.usage.column.cached_tokens")} className="text-right tabular-nums">{numbers.format(totals.cached_tokens)}</TableCell>
              <TableCell label={t("settings.usage.column.estimated_spend")} className="text-right tabular-nums">{formatUsd(totals.estimated_spend, i18n.language)}</TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      )}
      {totals.unknown_usage_calls > 0 && <p className="text-sm text-fg-muted">{t("settings.usage.unpriced_note", { count: totals.unknown_usage_calls })}</p>}
    </div>
  );
}

function GroupName({ group, usageKey }: { group: Group; usageKey: string | null }) {
  if (group === "day") return <DayName day={usageKey} />;
  if (group === "agent") return <AgentName usageKey={usageKey} />;
  return <ProviderName providerId={usageKey} />;
}

function DayName({ day }: { day: string | null }) {
  const t = useT();
  const { i18n } = useTranslation();
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return <span className="font-mono text-xs">{day ?? t("settings.usage.unknown")}</span>;
  // The day is a UTC calendar day (M4 groups `at AT TIME ZONE 'UTC'`), so it is drawn in UTC: in
  // the reader's own zone midnight UTC can fall on the day before.
  const label = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
  return <time dateTime={day}>{label}</time>;
}

/**
 * The providers list, read once and shared with the connections screen's cache. A provider removed
 * since its calls were made is no longer in it, so the id stands in for its name.
 */
function useProviderNames() {
  const client = useApi();
  return useQuery({
    queryKey: PROVIDERS_KEY,
    retry: false,
    queryFn: () =>
      walkPages<Provider>(async (cursor) => {
        const { data, error } = await client.GET("/v1/providers", { params: { query: { limit: 100, cursor } } });
        if (!data) throw error;
        return data;
      }),
  });
}

function ProviderName({ providerId }: { providerId: string | null }) {
  const t = useT();
  const providers = useProviderNames();
  if (!providerId) return <span className="text-fg-muted">{t("settings.usage.unknown")}</span>;
  const name = providers.data?.find((p) => p.id === providerId)?.name;
  return (
    <span className="grid">
      {name && <span>{name}</span>}
      <span className={name ? "font-mono text-xs break-all text-fg-muted" : "font-mono text-xs break-all"}>{providerId}</span>
    </span>
  );
}

function AgentName({ usageKey }: { usageKey: string | null }) {
  const t = useT();
  const ref = parseAgentRef(usageKey);
  const agent = useAgent(ref?.agentId ?? null);
  if (!ref) return <span className="font-mono text-xs break-all">{usageKey ?? t("settings.usage.unknown")}</span>;
  const version = /^\d+$/.test(ref.version) ? t("settings.usage.version", { version: ref.version }) : t("settings.usage.test_snapshot", { snapshot: ref.version });
  // The agent's avatar leads its name (TOKENS.md "Agent avatars"). An agent that cannot be read (deleted since,
  // or `agent.not_found`) keeps its row, since the usage is still real and still this workspace's: the robot
  // from its seed (the robot lookup) and "An agent you can't see", never the raw id, and no link to a page that would refuse.
  return (
    <span className="flex items-start gap-inline-sm">
      <AgentRobotAvatar agentId={ref.agentId} robotSeed={agent.data?.avatar_seed} pictureFileId={agent.data?.avatar_file_id} pending={agent.isPending} size={20} />
      <span className="grid min-w-0">
        {agent.data ? (
          <Link href={`/agents/${encodeURIComponent(ref.agentId)}`} className="w-fit text-accent underline-offset-4 hover:underline">
            {agent.data.name}
          </Link>
        ) : (
          <span className="text-fg-muted" data-testid="usage-agent-unnamed">
            {agent.isPending ? "" : t("runs.trace.agent_unnamed")}
          </span>
        )}
        <span className="text-xs text-fg-muted">{version}</span>
      </span>
    </span>
  );
}
