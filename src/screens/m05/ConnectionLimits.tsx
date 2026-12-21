// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What a connection may be used for**: the requests its route admits, one by one (`requestRules.ts`).
 * Shown on a connection's page and at the end of its set-up, to the people who may change it.
 *
 * Save sends the whole list, and takes a request that is still in the form with it, so one typed and
 * not added is never lost. **While that save is under way nothing here can be changed**: what is on
 * screen is what was sent, and then what the service answered it kept. `onDirty` says whether anything here is not saved yet.
 */
import { Plus, TriangleAlert, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ErrorSummary } from "../../ds/patterns/ErrorSummary";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/connectionLimits.json";
import { limitKey, MAX_LIMITS, METHODS, pathProblem, queryKeysOf, queryKeysProblem, sameLimits, type ConnectionLimit } from "./requestRules";

addCatalogue(words);

interface Props {
  limits: readonly ConnectionLimit[];
  busy: boolean;
  /** The save is under way: Save shows busy (the rest only waits). */
  saving?: boolean;
  /** Answers the list the service now holds, or `null` when it refused. */
  onSave(limits: ConnectionLimit[]): Promise<readonly ConnectionLimit[] | null>;
  onDirty?(dirty: boolean): void;
}

export function ConnectionLimits({ limits: saved, busy, saving = false, onSave, onDirty }: Props) {
  const t = useT();
  const ids = useId();
  const pathId = `${ids}-path`;
  const queryId = `${ids}-query`;
  const summaryId = `${ids}-summary`;
  const [limits, setLimits] = useState<readonly ConnectionLimit[]>(saved);
  const [method, setMethod] = useState<string>(METHODS[0]);
  const [path, setPath] = useState("");
  const [query, setQuery] = useState("");
  /** Problems are said once the person asks to add or save, not while they type. */
  const [asked, setAsked] = useState(false);

  // Typing a path or a query key is an unsaved request; the method alone is not.
  const typed = path.trim() !== "" || query.trim() !== "";
  const dirty = typed || !sameLimits(limits, saved);
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);

  const entry: ConnectionLimit = { method, path: path.trim(), query_keys: queryKeysOf(query) };
  const pathSays =
    pathProblem(entry.path) ?? (limits.some((l) => limitKey(l) === limitKey(entry)) ? "already" : limits.length >= MAX_LIMITS ? "too_many" : null);
  const querySays = queryKeysProblem(entry.query_keys);
  const invalid = pathSays !== null || querySays !== null;
  const pathError = asked && pathSays ? t(`connection_limits.problem.${pathSays}`) : undefined;
  const queryError = asked && querySays ? t(`connection_limits.problem.${querySays}`) : undefined;
  // Both wrong: one summary says them (validation B, 2 or more); one wrong: its own message is the alert.
  const both = pathError !== undefined && queryError !== undefined;

  /** The list with the typed request in it, or `null` (and its problem shown) when it is not one. */
  const withTyped = (): readonly ConnectionLimit[] | null => {
    if (invalid) {
      setAsked(true);
      // Focus where the fix is: the summary for two problems, else the one field (after they are drawn).
      const target = pathSays !== null && querySays !== null ? summaryId : pathSays !== null ? pathId : queryId;
      setTimeout(() => document.getElementById(target)?.focus(), 0);
      return null;
    }
    setLimits([...limits, entry]);
    setPath("");
    setQuery("");
    setAsked(false);
    return [...limits, entry];
  };
  const save = async () => {
    const all = typed ? withTyped() : limits;
    if (!all) return;
    const kept = await onSave(all.map((l) => ({ method: l.method, path: l.path, query_keys: [...l.query_keys] })));
    if (kept) setLimits(kept);
  };

  return (
    <div className="grid gap-2" data-testid="connection-limits">
      <p className="text-sm text-fg-muted">{t("connection_limits.body")}</p>
      {limits.length === 0 ? (
        <NothingAllowed />
      ) : (
        <ul aria-label={t("connection_limits.list")} className="grid gap-1">
          {limits.map((l) => (
            <li key={limitKey(l)} className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1 text-xs">
              <span className="grid gap-stack-xs">
                <span className="font-mono break-all">{limitKey(l)}</span>
                {l.query_keys.length > 0 && <span className="break-all text-fg-muted">{t("connection_limits.with_query", { keys: l.query_keys.join(", ") })}</span>}
              </span>
              <Button variant="ghost" size="icon" disabled={busy} aria-label={t("connection_limits.remove", { request: limitKey(l) })} onClick={() => setLimits(limits.filter((x) => x !== l))}>
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ErrorSummary
        id={summaryId}
        open={both}
        errors={[
          { id: pathId, message: pathError },
          { id: queryId, message: queryError },
        ]}
      />
      <Form
        className="gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) withTyped();
        }}
      >
        <div className="grid items-start gap-3 sm:grid-cols-[8rem_1fr]">
          <Field label={t("connection_limits.method")}>
            {(p) => (
              <Select value={method} onValueChange={setMethod} disabled={busy}>
                <SelectTrigger id={p.id}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {METHODS.map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          <Field id={pathId} label={t("connection_limits.path")} description={t("connection_limits.path_hint")} error={pathError} announceError={!both}>
            {(p) => <Input {...p} disabled={busy} value={path} onChange={(e) => setPath(e.target.value)} autoComplete="off" spellCheck={false} />}
          </Field>
        </div>
        <Field id={queryId} label={t("connection_limits.query")} description={t("connection_limits.query_hint")} error={queryError} announceError={!both}>
          {(p) => <Input {...p} disabled={busy} value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" spellCheck={false} />}
        </Field>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {dirty && (
            <p role="status" className="mr-auto text-sm text-fg-muted">
              {t("connection_limits.unsaved")}
            </p>
          )}
          <Button type="submit" variant="secondary" disabled={busy || !typed}>
            <Plus aria-hidden />
            {t("connection_limits.add")}
          </Button>
          <Button type="button" disabled={!saving && (busy || !dirty)} busy={saving} busyLabel={t("ds.busy.saving")} onClick={() => void save()}>
            {t("connection_limits.save")}
          </Button>
        </div>
      </Form>
    </div>
  );
}

/** The empty state: no request is allowed, so nothing that asks through this connection gets out. */
function NothingAllowed() {
  const t = useT();
  return (
    <p role="note" className="flex items-start gap-2 rounded-md border border-border bg-surface-muted p-2 text-sm text-fg">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
      {t("connection_limits.empty")}
    </p>
  );
}
