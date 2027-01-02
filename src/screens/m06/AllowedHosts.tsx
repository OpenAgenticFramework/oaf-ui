// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The sites the agent may reach** (`allowed_hosts`, oaf-ui#11): the hosts its tools may fetch
 * from, added and removed one at a time and saved with the rest of the draft.
 *
 * - **Read from the draft, not from the published version.** The row used to be shown only off a
 *   frozen version, so a draft — the one thing a person can still change — showed nothing at all.
 * - **Empty is "none", not "any".** An agent built to fetch a web page and published with no host
 *   reaches nothing, and that is the state this editor exists to get a person out of, so the empty
 *   list says so in words rather than leaving a blank.
 * - **A host, never an address.** `https://api.example.com`, `api.example.com/v1`, a port and a
 *   wildcard are refused as they are typed (`hostValid`), as the service refuses them.
 * - **A stored entry this screen would not save is named and can be removed** rather than hidden
 *   (`storedHostProblem`, which names every reason the save gate holds a changed list):
 *   `updateAgentDraft` is not the only writer, and a host nobody can see is a host nobody can fix.
 *
 * A published version's own frozen list is shown by `RunSettingsSection`, read-only, as every
 * frozen field is.
 */
import { Plus, Trash2, TriangleAlert } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import { hostValid } from "../hosts";
import { MAX_ALLOWED_HOSTS, storedHostProblem } from "./draft";

addCatalogue(agentsScreenWords);

export function AllowedHosts({ hosts, editable, onChange }: { hosts: string[]; editable: boolean; onChange(hosts: string[]): void }) {
  const t = useT();
  const inputId = useId();
  const [adding, setAdding] = useState("");
  // Host names are case-insensitive, and the allowlist is matched in lower case: "API.example.com"
  // and "api.example.com" are one host, so a typed one is read as the list already holds it.
  const typed = adding.trim().toLowerCase();
  const full = hosts.length >= MAX_ALLOWED_HOSTS;
  // Said as it is typed, from the same function the save gate reads (`hostValid`): a control whose
  // message and whose gate disagree is how a refusal at publish became the person's first warning.
  const refused = typed === "" ? null : !hostValid(typed) ? "invalid" : hosts.includes(typed) ? "twice" : null;
  const stored = storedHostProblem(hosts);

  // Add is never greyed out (feedback states, 7a): with nothing typed it takes the person to the box,
  // and a refused host already says why under the box.
  const add = () => {
    if (typed === "") document.getElementById(inputId)?.focus();
    if (refused || typed === "" || full) return;
    onChange([...hosts, typed]);
    setAdding("");
  };

  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium">{t("agents.profile.allowed_hosts")}</p>
      <p className="text-sm text-fg-muted">{t("agents.profile.allowed_hosts_hint")}</p>
      {hosts.length === 0 ? (
        <p className="text-sm text-fg-muted" data-testid="allowed-hosts-none">
          {t("agents.profile.allowed_hosts_none")}
        </p>
      ) : (
        <ul className="grid gap-1" aria-label={t("agents.profile.allowed_hosts")}>
          {hosts.map((host, i) => (
            // Keyed by position as well: a host the API wrote twice is two rows, not one lost row.
            <li key={`${host}-${i}`} className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1 font-mono text-xs" data-testid="allowed-host">
              <span className="break-all">{host}</span>
              {editable && (
                <Button variant="ghost" size="icon" aria-label={t("agents.profile.allowed_hosts_remove", { host })} onClick={() => onChange(hosts.filter((_, at) => at !== i))}>
                  <Trash2 aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {stored !== null && (
        <p role="status" className="inline-flex items-start gap-inline-sm text-sm text-fg">
          {/* A warning (the save waits for a fix), so the warning icon in the warning tone, not danger. */}
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
          {t(stored.reason === "twice" ? "agents.profile.allowed_hosts_stored_twice" : "agents.profile.allowed_hosts_stored_invalid", { host: stored.host })}
        </p>
      )}
      {editable &&
        (full ? (
          <p className="text-sm text-fg-muted">{t("agents.profile.allowed_hosts_full", { max: MAX_ALLOWED_HOSTS })}</p>
        ) : (
          <Form
            className="grid-cols-[1fr_auto] items-end gap-2 sm:max-w-sm"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <Field
              id={inputId}
              label={t("agents.profile.allowed_hosts_add")}
              error={
                refused === "invalid"
                  ? t("agents.profile.allowed_hosts_invalid")
                  : refused === "twice"
                    ? t("agents.profile.allowed_hosts_twice", { host: typed })
                    : undefined
              }
            >
              {(p) => <Input {...p} value={adding} onChange={(e) => setAdding(e.target.value)} inputMode="url" autoComplete="off" spellCheck={false} />}
            </Field>
            <Button type="submit" variant="secondary">
              <Plus aria-hidden />
              {t("agents.profile.allowed_hosts_add_button")}
            </Button>
          </Form>
        ))}
    </div>
  );
}
