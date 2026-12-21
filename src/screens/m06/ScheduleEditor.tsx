// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Schedules** (M11 `ScheduleSpec`): cron, a plain interval or a time of day, **always with a time
 * zone**, and what to do about a run missed while the platform was down. `ScheduleRow` reads one back
 * from its `spec_view` (the spec as created, never a secret); `ScheduleEditor` adds one.
 *
 * The service validates the cron and the zone (`trigger.schedule_invalid`, `trigger.time_zone_invalid`)
 * and its refusal is shown by key: this form does not run a second cron parser that could disagree.
 */
import { CalendarClock, Plus } from "lucide-react";
import { useId, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Field } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { useT } from "../../i18n";
import type { Agent } from "./agents";
import { DEFAULT_LIMITS, useStoreTrigger, type EntryPermissions, type ScheduleSpec, type Trigger } from "./entryPoints";
import { DeleteTrigger, TriggerSwitch } from "./WebhookCard";
import { addCatalogue } from "../../i18n/lazy";
import agentTriggersWords from "../../i18n/lazy/agentTriggers.json";

addCatalogue(agentTriggersWords);

type Mode = "every" | "daily" | "cron";

/** The zones this browser knows, the reader's own first; a browser that cannot list them offers its own and UTC. */
function timeZones(): string[] {
  const own = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const listed = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  return [own, ...["UTC", ...listed].filter((z) => z !== own)].filter((z, i, all) => all.indexOf(z) === i);
}

export function scheduleSummary(spec: Partial<ScheduleSpec>, t: ReturnType<typeof useT>): string {
  const zone = spec.time_zone ?? "";
  if (spec.every_minutes) return t("agents.entry.every_minutes", { count: spec.every_minutes, zone });
  if (spec.daily_at) return t("agents.entry.daily_at", { time: spec.daily_at, zone });
  if (spec.cron) return t("agents.entry.cron", { cron: spec.cron, zone });
  return t("agents.entry.kind.schedule");
}

export function ScheduleRow({ trigger, permissions }: { trigger: Trigger; permissions: EntryPermissions }) {
  const t = useT();
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const spec = trigger.spec_view as Partial<ScheduleSpec>;
  return (
    <li className="grid gap-2 rounded-md border border-border p-3" data-testid="schedule-row">
      <div className="flex flex-wrap items-center gap-2">
        <CalendarClock aria-hidden className="size-4 text-fg-muted" />
        <span className="font-medium">{scheduleSummary(spec, t)}</span>
        {!trigger.enabled && <Badge>{t("agents.entry.off")}</Badge>}
        <span className="ml-auto flex items-center gap-2">
          <TriggerSwitch trigger={trigger} permissions={permissions} onError={setError} />
          {permissions.edit && <DeleteTrigger trigger={trigger} />}
        </span>
      </div>
      {spec.missed && <p className="text-xs text-fg-muted">{t(`agents.entry.missed.${spec.missed}`)}</p>}
      {error && <ApiErrorMessage error={error} />}
    </li>
  );
}

export function ScheduleEditor({ agent, onDone }: { agent: Agent; onDone(): void }) {
  const t = useT();
  const id = useId();
  const client = useApi();
  const store = useStoreTrigger(agent.id);
  const [zones] = useState(timeZones);
  const [mode, setMode] = useState<Mode>("every");
  const [every, setEvery] = useState("60");
  const [daily, setDaily] = useState("09:00");
  const [cron, setCron] = useState("0 9 * * 1-5");
  const [zone, setZone] = useState(zones[0]);
  const [missed, setMissed] = useState<"run_once" | "skip">("run_once");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const everyValid = /^[1-9]\d{0,4}$/.test(every) && Number(every) <= 10080;
  const valid = zone.trim() !== "" && (mode === "every" ? everyValid : mode === "daily" ? /^\d{2}:\d{2}$/.test(daily) : cron.trim() !== "");

  const create = async () => {
    setBusy(true);
    setError(null);
    const schedule: ScheduleSpec = {
      time_zone: zone.trim(),
      missed,
      every_minutes: mode === "every" ? Number(every) : null,
      daily_at: mode === "daily" ? daily : null,
      cron: mode === "cron" ? cron.trim() : null,
    };
    const { data, error: refused } = await client.POST("/v1/triggers", {
      body: { target: { kind: "agent", id: agent.id, version: agent.current_version! }, schedule, ...DEFAULT_LIMITS },
    });
    setBusy(false);
    if (!data) {
      setError(asErrorBody(refused));
      return;
    }
    store(data.trigger);
    onDone();
  };

  return (
    <form
      className="grid gap-3 rounded-md border border-border p-3"
      aria-label={t("agents.entry.new_schedule")}
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !busy) void create();
      }}
    >
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">{t("agents.entry.schedule_how")}</legend>
        {(["every", "daily", "cron"] as Mode[]).map((m) => (
          <label key={m} className="flex items-center gap-2 text-sm">
            <input type="radio" name={`${id}-mode`} className="size-4 accent-accent" checked={mode === m} onChange={() => setMode(m)} />
            {t(`agents.entry.mode.${m}`)}
          </label>
        ))}
      </fieldset>
      {mode === "every" && (
        <Field label={t("agents.entry.every_label")} error={everyValid ? undefined : t("agents.entry.every_invalid")} className="sm:max-w-xs">
          {(p) => <Input {...p} inputMode="numeric" value={every} onChange={(e) => setEvery(e.target.value)} />}
        </Field>
      )}
      {mode === "daily" && (
        <Field label={t("agents.entry.daily_label")} className="sm:max-w-xs">
          {(p) => <Input {...p} type="time" value={daily} onChange={(e) => setDaily(e.target.value)} />}
        </Field>
      )}
      {mode === "cron" && (
        <Field label={t("agents.entry.cron_label")} description={t("agents.entry.cron_hint")} className="sm:max-w-sm">
          {(p) => <Input {...p} className="font-mono" value={cron} onChange={(e) => setCron(e.target.value)} />}
        </Field>
      )}
      {/* Typed with suggestions rather than picked from a list of four hundred: the reader's own zone
          is filled in, any zone can be typed, and the service refuses one it does not know
          (`trigger.time_zone_invalid`). */}
      <Field label={t("agents.entry.time_zone")} description={t("agents.entry.time_zone_hint")} className="sm:max-w-sm">
        {(p) => (
          <>
            <Input {...p} list={`${id}-zones`} value={zone} autoComplete="off" spellCheck={false} onChange={(e) => setZone(e.target.value)} />
            <datalist id={`${id}-zones`}>
              {zones.map((z) => (
                <option key={z} value={z} />
              ))}
            </datalist>
          </>
        )}
      </Field>
      <Field label={t("agents.entry.missed_label")} className="sm:max-w-sm">
        {(p) => (
          <Select value={missed} onValueChange={(v) => setMissed(v as "run_once" | "skip")}>
            <SelectTrigger id={p.id}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="run_once">{t("agents.entry.missed.run_once")}</SelectItem>
              <SelectItem value="skip">{t("agents.entry.missed.skip")}</SelectItem>
            </SelectContent>
          </Select>
        )}
      </Field>
      {error && <ApiErrorMessage error={error} />}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={busy} busyLabel={t("ds.busy.saving")} disabledReason={!valid ? t("ds.disabled.fix_errors") : undefined}>
          <Plus aria-hidden />
          {t("agents.entry.add_schedule")}
        </Button>
        <Button variant="secondary" onClick={onDone}>
          {t("ds.cancel")}
        </Button>
      </div>
    </form>
  );
}
