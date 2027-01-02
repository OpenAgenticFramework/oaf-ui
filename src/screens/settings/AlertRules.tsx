// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Settings → Alerts** (M13 `AlertRules`, P2-10c): the rules that email people in this workspace
 * when something needs them, and the alerts those rules raised.
 *
 * **Admins and up** (M1's `alert.read` and `alert_rule.manage`, both `min_role="admin"`). A section of
 * the settings page (`Settings.tsx`), offered only to somebody who holds `alert.read`; the write controls appear only with
 * `alert_rule.manage`. The service decides either way, and a refusal is shown by its key.
 *
 * **Email is the only channel phase 2 delivers on.** A rule naming another one is refused by the
 * service (`alert.channel_unavailable`) so no rule exists that would silently send nothing; the form
 * therefore offers no choice and says the alert goes by email. An email rule's target is a list of
 * roles — every member holding one gets one message in their own language.
 *
 * **The optional filter is an id**, of the kind the condition is about (a watcher's `trg_…` for
 * "a watcher stopped"). Empty means every one. Whether the id is well formed is the service's to
 * answer (`request.validation` on `filter`); the field says what it expects.
 *
 * **Alerts show ids and counts only**, as the service stores them: the condition, the subject's kind
 * and id, when, how many times, and whether the email went out.
 */
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { listIsEmpty, readPage, walkPages } from "../../api/paging";
import { useApi, useMyActions } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { Loading } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import settingsScreenWords from "../../i18n/lazy/settingsScreen.json";
import { NothingHereYet, PagerControls, usePager } from "../shared/Pager";

addCatalogue(settingsScreenWords);

export type AlertRule = components["schemas"]["AlertRule"];
export type Alert = components["schemas"]["Alert"];
type Condition = AlertRule["condition"];

export const ALERT_READ = "alert.read";
export const ALERT_RULE_MANAGE = "alert_rule.manage";
export const ALERT_RULES_KEY = ["alert-rules"] as const;
const ALERTS_KEY = ["alerts"] as const;

export const CONDITIONS: Condition[] = ["workflow_failed", "watcher_stopped", "connection_needs_attention", "soft_spend_limit_passed"];
/** Role order, highest first, as M1 lists it: the order the checkboxes are offered in. */
const ROLES = ["owner", "admin", "builder", "operator", "viewer"] as const;
const PAGE = 50;

export default function AlertRules() {
  const t = useT();
  const actions = useMyActions();
  return (
    <>
      <p className="text-sm text-fg-muted">{t("settings.alerts.intro")}</p>
      <Rules mayManage={actions.has(ALERT_RULE_MANAGE)} />
      <RecentAlerts />
    </>
  );
}

function Rules({ mayManage }: { mayManage: boolean }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  // `useSuspenseQuery` suspends only for the first read. A later refetch that fails keeps the last
  // list and reports the failure on `error`, so a rule just turned off could still read "On" with
  // nothing said. The refusal is shown, and the list is marked as possibly out of date, until a
  // read succeeds again.
  const rulesQuery = useSuspenseQuery({
    queryKey: ALERT_RULES_KEY,
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/alert-rules", { params: { query: { limit: PAGE, cursor } } });
        if (!data) throw error;
        return data;
      }),
  });
  const rules = rulesQuery.data;
  const stale = rulesQuery.isRefetchError;
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<AlertRule | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const toggle = async (rule: AlertRule) => {
    setError(null);
    try {
      const { data, error: refused } = await client.PATCH("/v1/alert-rules/{alert_rule_id}", {
        params: { path: { alert_rule_id: rule.id } },
        body: { enabled: !rule.enabled },
      });
      if (!data) throw refused;
      await queryClient.invalidateQueries({ queryKey: ALERT_RULES_KEY });
    } catch (thrown) {
      setError(asErrorBody(thrown));
    }
  };

  return (
    <section className="grid gap-3" aria-labelledby="alert-rules-title">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="alert-rules-title" className="mr-auto text-base font-semibold text-fg">
          {t("settings.alerts.rules_title")}
        </h2>
        {mayManage && !creating && (
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden />
            {t("settings.alerts.add")}
          </Button>
        )}
      </div>
      {error && <ApiErrorMessage error={error} />}
      {stale && (
        <>
          <ApiErrorBanner error={asErrorBody(rulesQuery.error)} onRetry={() => void rulesQuery.refetch()} />
          <p id="alert-rules-stale" className="text-sm text-fg-muted">
            {t("settings.alerts.stale")}
          </p>
        </>
      )}
      {creating && <CreateRule onDone={() => setCreating(false)} />}
      {rules.length === 0 ? (
        <div className="grid gap-1 rounded-lg border border-dashed border-border-strong bg-surface p-6 text-center">
          <h3 className="text-base font-semibold text-fg">{t("settings.alerts.empty_title")}</h3>
          <p className="text-sm text-fg-muted">{t("settings.alerts.empty_body")}</p>
        </div>
      ) : (
        <Table stack aria-describedby={stale ? "alert-rules-stale" : undefined} data-stale={stale || undefined}>
          <TableCaption>{t("settings.alerts.rules_caption")}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>{t("settings.alerts.column_condition")}</TableHead>
              <TableHead>{t("settings.alerts.column_filter")}</TableHead>
              <TableHead>{t("settings.alerts.column_sent_to")}</TableHead>
              <TableHead>{t("settings.alerts.column_state")}</TableHead>
              {mayManage && <TableHead className="sr-only">{t("settings.alerts.column_actions")}</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rules.map((rule) => (
              <TableRow key={rule.id}>
                <TableCell slot="title" className="font-medium">{t(`settings.alerts.condition.${rule.condition}`)}</TableCell>
                <TableCell label={t("settings.alerts.column_filter")} className="font-mono text-xs break-all">{rule.filter ?? <span className="font-sans text-sm text-fg-muted">{t("settings.alerts.any")}</span>}</TableCell>
                <TableCell label={t("settings.alerts.column_sent_to")}>
                  {t(`settings.alerts.channel.${rule.channel}`)}: {rule.target.map((role) => t(`settings.alerts.role.${role}`)).join(", ")}
                </TableCell>
                <TableCell slot="status">
                  <Badge tone={rule.enabled ? "ok" : "neutral"}>{rule.enabled ? t("settings.alerts.on") : t("settings.alerts.off")}</Badge>
                </TableCell>
                {mayManage && (
                  <TableCell slot="actions" className="text-right whitespace-nowrap">
                    <Button variant="secondary" size="sm" onClick={() => void toggle(rule)}>
                      {rule.enabled
                        ? t("settings.alerts.turn_off", { condition: t(`settings.alerts.condition.${rule.condition}`) })
                        : t("settings.alerts.turn_on", { condition: t(`settings.alerts.condition.${rule.condition}`) })}
                    </Button>{" "}
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={t("settings.alerts.remove_label", { condition: t(`settings.alerts.condition.${rule.condition}`) })}
                      onClick={() => setRemoving(rule)}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {removing && <RemoveRule rule={removing} onClose={() => setRemoving(null)} />}
    </section>
  );
}

function CreateRule({ onDone }: { onDone(): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [condition, setCondition] = useState<Condition>("watcher_stopped");
  const [filter, setFilter] = useState("");
  const [roles, setRoles] = useState<string[]>(["owner", "admin"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || roles.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/alert-rules", {
        body: {
          condition,
          channel: "email",
          // In role order whatever order they were ticked in, so the list reads the same everywhere.
          target: ROLES.filter((r) => roles.includes(r)),
          filter: filter.trim() === "" ? null : filter.trim(),
        },
      });
      if (!data) throw refused;
      await queryClient.invalidateQueries({ queryKey: ALERT_RULES_KEY });
      onDone();
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="grid gap-4 rounded-lg border border-border bg-surface p-4" aria-labelledby="alert-rule-new">
      <h3 id="alert-rule-new" className="text-base font-semibold text-fg">
        {t("settings.alerts.new_title")}
      </h3>
      <Form onSubmit={(e) => void submit(e)}>
        <div className="grid gap-stack-sm">
          <span id="alert-condition" className="text-sm font-medium text-fg">
            {t("settings.alerts.condition_label")}
          </span>
          <Select value={condition} onValueChange={(v) => setCondition(v as Condition)}>
            <SelectTrigger aria-labelledby="alert-condition" className="w-full sm:w-80">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CONDITIONS.map((c) => (
                <SelectItem key={c} value={c}>
                  {t(`settings.alerts.condition.${c}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Field label={t("settings.alerts.filter_label")} description={t(`settings.alerts.filter_help.${condition}`)}>
          {(p) => <Input {...p} value={filter} onChange={(e) => setFilter(e.target.value)} autoComplete="off" spellCheck={false} className="font-mono" />}
        </Field>
        <p className="text-sm text-fg">{t("settings.alerts.by_email")}</p>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium text-fg">{t("settings.alerts.roles_label")}</legend>
          {ROLES.map((role) => (
            <label key={role} className="flex items-center gap-2 text-sm text-fg">
              <input
                type="checkbox"
                className="size-4 accent-accent"
                checked={roles.includes(role)}
                onChange={(e) => setRoles((now) => (e.target.checked ? [...now, role] : now.filter((r) => r !== role)))}
              />
              {t(`settings.alerts.role.${role}`)}
            </label>
          ))}
          {roles.length === 0 && <p className="text-sm text-danger">{t("settings.alerts.roles_needed")}</p>}
        </fieldset>
        {error && <ApiErrorMessage error={error} />}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" busy={busy} busyLabel={t("ds.busy.creating")} disabled={roles.length === 0}>
            {t("settings.alerts.create")}
          </Button>
          <Button variant="secondary" onClick={onDone}>
            {t("ds.cancel")}
          </Button>
        </div>
      </Form>
    </section>
  );
}

function RemoveRule({ rule, onClose }: { rule: AlertRule; onClose(): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const condition = t(`settings.alerts.condition.${rule.condition}`);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      const { error: refused, response } = await client.DELETE("/v1/alert-rules/{alert_rule_id}", {
        params: { path: { alert_rule_id: rule.id } },
      });
      if (!response.ok) throw refused;
      await queryClient.invalidateQueries({ queryKey: ALERT_RULES_KEY });
      onClose();
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent>
        <DialogTitle>{t("settings.alerts.remove_title", { condition })}</DialogTitle>
        <DialogDescription>{t("settings.alerts.remove_body")}</DialogDescription>
        {error && <ApiErrorMessage error={error} />}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {t("ds.cancel")}
          </Button>
          <Button busy={busy} busyLabel={t("ds.busy.deleting")} onClick={() => void remove()}>
            {t("settings.alerts.remove_submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RecentAlerts() {
  const t = useT();
  const client = useApi();
  const { i18n } = useTranslation();
  const pager = usePager("all");
  const alerts = useQuery({
    queryKey: [...ALERTS_KEY, pager.cursor ?? null],
    queryFn: (query) =>
      readPage(async (cursor, signal) => {
        const { data, error } = await client.GET("/v1/alerts", { params: { query: { limit: PAGE, cursor } }, signal });
        if (!data) throw error;
        return data;
      }, pager.cursor, { query }),
  });
  const time = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  const numbers = new Intl.NumberFormat(i18n.language);

  return (
    <section className="grid gap-3" aria-labelledby="alerts-title">
      <h2 id="alerts-title" className="text-base font-semibold text-fg">
        {t("settings.alerts.recent_title")}
      </h2>
      {alerts.isPending && <Loading />}
      {alerts.isError && <ApiErrorMessage error={asErrorBody(alerts.error)} />}
      {alerts.data && listIsEmpty(alerts.data) && <p className="text-sm text-fg-muted">{t("settings.alerts.recent_empty")}</p>}
      {alerts.data && alerts.data.items.length === 0 && !listIsEmpty(alerts.data) && <NothingHereYet className="oaf-plate w-fit" />}
      {alerts.data && alerts.data.items.length > 0 && (
        <Table stack>
          <TableCaption>{t("settings.alerts.recent_caption")}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>{t("settings.alerts.column_condition")}</TableHead>
              <TableHead>{t("settings.alerts.column_subject")}</TableHead>
              <TableHead>{t("settings.alerts.column_last_raised")}</TableHead>
              <TableHead>{t("settings.alerts.column_times")}</TableHead>
              <TableHead>{t("settings.alerts.column_delivery")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {alerts.data.items.map((alert) => (
              <TableRow key={alert.id}>
                <TableCell slot="title">{t(`settings.alerts.condition.${alert.condition}`)}</TableCell>
                <TableCell label={t("settings.alerts.column_subject")} className="font-mono text-xs break-all">{alert.subject_id}</TableCell>
                <TableCell label={t("settings.alerts.column_last_raised")}>
                  <time dateTime={alert.last_raised_at}>{time.format(new Date(alert.last_raised_at))}</time>
                </TableCell>
                <TableCell label={t("settings.alerts.column_times")}>{numbers.format(alert.times_raised)}</TableCell>
                <TableCell label={t("settings.alerts.column_delivery")}>{t(`settings.alerts.delivery.${alert.delivery_state}`)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <PagerControls pager={pager} nextCursor={alerts.data?.next_cursor} busy={alerts.isFetching} />
    </section>
  );
}
