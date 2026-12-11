// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A workflow's own settings as the panel edits them** (oaf-ui#59): `WorkflowSettings`, which
 * `updateWorkflowDraft` takes whole under `settings`, read into text fields and written back.
 *
 * - `allowed_hosts` — one host per line. A line with a scheme, a path or a space is an **address**,
 *   not a host name, and is refused here rather than saved and refused later.
 * - `error_workflow_id` — another workflow to run when this one fails, or none.
 * - `max_run_time_s` — a whole number of seconds inside the contract's bounds, or no limit.
 * - `summary_only` — keep each run's summary only, not its data (P4S-14).
 * - `vars` — one JSON object of values the workflow's expressions read.
 *
 * **An emptied field clears that setting**: no hosts is `[]`, no time limit is `null`, no variables
 * is `{}`. Nothing is saved as `""`.
 *
 * `runner_labels` is **not** edited here (it waits for oaf-ui#25) and `settings` replaces the field
 * whole, so whatever is there is carried through every save rather than being dropped.
 *
 * Nothing here checks what only the service can: an `error_workflow_id` that names no workflow, or a
 * host the installation does not allow, come back as the save's refusal.
 */
import type { components } from "../../api/schema";

export type WorkflowSettings = components["schemas"]["WorkflowSettings"];

/** `max_run_time_s`' bounds, as the contract states them. */
export const MAX_RUN_TIME = { minimum: 1, maximum: 604_800 } as const;

/** The panel's fields. Every one is text or a check box, so what is on screen is always showable. */
export interface SettingsDraft {
  /** One host per line. */
  allowed_hosts: string;
  /** A workflow id, or `""` for none. */
  error_workflow_id: string;
  /** Seconds, or `""` for no limit. */
  max_run_time_s: string;
  summary_only: boolean;
  /** A JSON object, or `""` for none. */
  vars: string;
}

export type SettingsField = "allowed_hosts" | "max_run_time_s" | "vars";

/** Why a field cannot be saved as it stands. `host` names the line that is not a host name. */
export interface SettingsProblem {
  field: SettingsField;
  reason: "host_invalid" | "max_invalid" | "vars_invalid";
  host?: string;
}

/** A host name, a wildcard for its subdomains, or either with a port — never an address. */
const HOST = /^[A-Za-z0-9*]([A-Za-z0-9*._-]*)?(:\d{1,5})?$/;

/** The settings as fields. */
export function draftOf(settings: WorkflowSettings): SettingsDraft {
  const vars = settings.vars ?? {};
  return {
    allowed_hosts: (settings.allowed_hosts ?? []).join("\n"),
    error_workflow_id: settings.error_workflow_id ?? "",
    max_run_time_s: settings.max_run_time_s == null ? "" : String(settings.max_run_time_s),
    summary_only: settings.summary_only ?? false,
    vars: Object.keys(vars).length === 0 ? "" : JSON.stringify(vars, null, 2),
  };
}

/** The hosts `text` names: one per line, trimmed; a blank line is not a host. */
export function hostLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

/** The seconds `text` means: `undefined` for no limit, `null` when it is not a number in bounds. */
function runTimeOf(text: string): number | undefined | null {
  const trimmed = text.trim();
  if (trimmed === "") return undefined;
  if (!/^\d+$/.test(trimmed)) return null;
  const seconds = Number(trimmed);
  return seconds >= MAX_RUN_TIME.minimum && seconds <= MAX_RUN_TIME.maximum ? seconds : null;
}

/** The variables `text` means: `undefined` for none, `null` when it is not one JSON object. */
function varsOf(text: string): Record<string, unknown> | undefined | null {
  if (text.trim() === "") return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  return parsed as Record<string, unknown>;
}

/** What stops `draft` from being saved; empty when it can be. */
export function checkSettingsDraft(draft: SettingsDraft): SettingsProblem[] {
  const problems: SettingsProblem[] = [];
  for (const host of hostLines(draft.allowed_hosts)) {
    if (!HOST.test(host)) problems.push({ field: "allowed_hosts", reason: "host_invalid", host });
  }
  if (runTimeOf(draft.max_run_time_s) === null) problems.push({ field: "max_run_time_s", reason: "max_invalid" });
  if (varsOf(draft.vars) === null) problems.push({ field: "vars", reason: "vars_invalid" });
  return problems;
}

/**
 * `current` with what `draft` says, as `updateWorkflowDraft` takes it. Call it only on a draft
 * `checkSettingsDraft` passed: a field that does not parse is written as cleared, which is not what
 * the person typed.
 */
export function settingsFrom(current: WorkflowSettings, draft: SettingsDraft): WorkflowSettings {
  return {
    ...current,
    allowed_hosts: hostLines(draft.allowed_hosts),
    error_workflow_id: draft.error_workflow_id === "" ? null : draft.error_workflow_id,
    max_run_time_s: runTimeOf(draft.max_run_time_s) ?? null,
    summary_only: draft.summary_only,
    vars: varsOf(draft.vars) ?? {},
  };
}

/**
 * `settings` as one comparable string, its fields in a fixed order: whether two answers are the same
 * settings is a question about the values, and a service is free to order the keys as it likes.
 */
export function settingsKey(settings: WorkflowSettings): string {
  return JSON.stringify(Object.entries(settings as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/**
 * Whether saving `draft` would change anything. Both sides go through `settingsFrom`, so a field the
 * service leaves out and one it sends as `null` are the same thing and neither reads as a change.
 */
export function changedSettings(current: WorkflowSettings, draft: SettingsDraft): boolean {
  return settingsKey(settingsFrom(current, draft)) !== settingsKey(settingsFrom(current, draftOf(current)));
}
