// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Settings → API keys** (oaf-ui#23, the part the API serves today): the workspace's keys, a new key
 * with a role and an expiry, its value shown once, Replace and Revoke. A section of the settings page
 * (`Settings.tsx`), offered to admins and owners only, as M01 allows these operations to nobody else.
 *
 * What the service allows decides the screen (oaf-api `m01_identity/routes_api_keys.py`):
 *
 * - **`createApiKey` needs a session, a role up to the caller's, and an expiry within a year.** The role
 *   list offers only those roles and starts at the lowest (Viewer); the expiry is a choice (30 days, 90 days,
 *   a year, a date) rather than a field to type. The service answers `auth.role_too_high`,
 *   `auth.expiry_required` or `request.validation` all the same, shown by their key.
 * - **The value is in `createApiKey`'s answer and nowhere else.** It is shown once with `SecretOnce` and is
 *   gone when closed; no read returns it.
 * - **A session cannot rotate a key**: `rotateCurrentApiKey` is the key's own operation. So **Replace** makes a
 *   new key with the old one's name and role (and as long a life, up to a year), shows it once, and leaves the
 *   old key working until the person revokes it from that same notice: nothing breaks halfway through a
 *   change (the user's answer to the mockup's question, 2026-12-31).
 * - **Revoke cannot be undone**, so it asks first (HIG `alerts.md`: an alert for "an uncommon destructive
 *   action that they can't undo"), with Cancel as the safe way out. When the dialog closes the focus goes back to
 *   the button that opened it; when that button is gone (the key is revoked) it goes to the section's heading, and
 *   after "Revoke the old one" to the notice's "I've saved it" (review-424 P2-1).
 * - **Replace is offered only on a key whose role the person may give** (`grantableRoles`): on any other the
 *   service can only answer `auth.role_too_high` (review-424 P2-2). Revoke stays, as the service allows it.
 * - **A value shown once is brought into view and takes the focus** as it appears, so on a phone it is not
 *   above the screen while the finger is on a row far below (review-424 P2-3).
 *
 * The key's state is a word and an icon, never colour alone: Active, Expires in N days (14 or fewer), Expired,
 * Revoked. Keys that still work come first.
 *
 * Loaded with its section, with its own words (`lazy/apiKeys.json`).
 */
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Ban, Clock, Plus, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMe } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { SecretOnce } from "../../ds/patterns/SecretOnce";
import { returnFocusIfLost } from "../../ds/returnFocus";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/apiKeys.json";

addCatalogue(words);

export type ApiKey = components["schemas"]["ApiKeyView"];
type Role = ApiKey["role"];

export const API_KEYS_KEY = ["api-keys"] as const;
/** Highest first, as M01 orders them. */
const ROLES: readonly Role[] = ["owner", "admin", "builder", "operator", "viewer"];
const DAY_MS = 24 * 60 * 60_000;
/** A key closer than this to its end says how many days it has left. */
const SOON_DAYS = 14;
const LIFETIMES = ["30", "90", "365", "date"] as const;
type Lifetime = (typeof LIFETIMES)[number];

/** The roles a person may give a key: their own and the ones below it. */
export function grantableRoles(own: string): Role[] {
  const at = ROLES.indexOf(own as Role);
  return at < 0 ? [] : ROLES.slice(at);
}

type KeyState = { kind: "active" | "expired" | "revoked" | "today" } | { kind: "soon"; days: number };

function stateOf(key: ApiKey, now: number): KeyState {
  if (key.revoked) return { kind: "revoked" };
  const left = Date.parse(key.expires_at) - now;
  if (left <= 0) return { kind: "expired" };
  const days = Math.floor(left / DAY_MS);
  if (days === 0) return { kind: "today" };
  if (days <= SOON_DAYS) return { kind: "soon", days };
  return { kind: "active" };
}

const isLive = (key: ApiKey, now: number) => !key.revoked && Date.parse(key.expires_at) > now;

function useDate() {
  const { i18n } = useTranslation();
  return useMemo(() => {
    const format = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" });
    return (iso: string) => format.format(new Date(iso));
  }, [i18n.language]);
}

/** A date input's value (local `YYYY-MM-DD`) `days` from now. */
function dayFromNow(days: number): string {
  const d = new Date(Date.now() + days * DAY_MS);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Kept off the one-year ceiling: the service measures it on its database's clock, so a browser clock a little ahead
 * would make "1 year" a refusal (review-424 P3-2).
 */
const CEILING_MARGIN_MS = 60 * 60_000;
/** The longest life a key may be given from here: a year, less the margin. */
const MAX_LIFE_MS = 365 * DAY_MS - CEILING_MARGIN_MS;

/** The expiry a lifetime gives, or null when the chosen date is outside tomorrow to a year from today. */
function expiryFor(lifetime: Lifetime, date: string): Date | null {
  if (lifetime !== "date") return new Date(Date.now() + Math.min(Number(lifetime) * DAY_MS, MAX_LIFE_MS));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < dayFromNow(1) || date > dayFromNow(365)) return null;
  // The start of that day where the person is: never past the service's one-year ceiling.
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
}

type Shown = { value: string; replaced: ApiKey | null; oldRevoked: boolean };

export default function ApiKeys() {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const query = useSuspenseQuery({
    queryKey: API_KEYS_KEY,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/api-keys");
      if (!data) throw error;
      return data.items;
    },
  });
  // When the section opened: what Active, Expires in N days and Expired are measured against.
  const [now] = useState(() => Date.now());
  // Keys that still work first, newest first within each group.
  const keys = [...query.data].sort((a, b) => Number(isLive(b, now)) - Number(isLive(a, now)) || b.created_at.localeCompare(a.created_at));
  const [creating, setCreating] = useState(false);
  const [shown, setShown] = useState<Shown | null>(null);
  const [revoking, setRevoking] = useState<ApiKey | null>(null);
  // What had the focus when Revoke was pressed: it gets it back when the dialog closes, if it is still there.
  const revokeOpener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const openRevoke = (key: ApiKey) => {
    revokeOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setRevoking(key);
  };
  /** Where the focus goes once a dialog or the notice has closed and what had it may be gone. */
  const restFocus = (from: HTMLElement | null) =>
    returnFocusIfLost(() => {
      if (from?.isConnected && !from.matches(":disabled")) return from;
      return document.querySelector<HTMLElement>("[data-secret-close]") ?? heading.current;
    });
  const [replacing, setReplacing] = useState<string | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: API_KEYS_KEY });

  /** Replace: a new key with the old one's name and role, as long a life (up to a year); the old one stays. */
  const replace = async (old: ApiKey) => {
    if (replacing) return;
    setReplacing(old.api_key_id);
    setError(null);
    try {
      const life = Math.min(MAX_LIFE_MS, Math.max(DAY_MS, Date.parse(old.expires_at) - Date.parse(old.created_at)));
      const { data, error: refused } = await client.POST("/v1/api-keys", {
        body: { name: old.name, role: old.role, expires_at: new Date(Date.now() + life).toISOString() },
      });
      if (!data) throw refused;
      setCreating(false);
      setShown({ value: data.value, replaced: old, oldRevoked: false });
      await refresh();
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setReplacing(null);
    }
  };

  return (
    <section className="grid gap-4" aria-labelledby="api-keys-title">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="api-keys-title" ref={heading} tabIndex={-1} className="mr-auto text-base font-semibold text-fg focus:outline-none focus-visible:outline-2">
          {t("apiKeys.title")}
        </h2>
        {!creating && keys.length > 0 && (
          <Button onClick={() => setCreating(true)} className="max-sm:w-full">
            <Plus aria-hidden />
            {t("apiKeys.new")}
          </Button>
        )}
      </div>
      <p className="max-w-prose text-sm text-fg-muted">{t("apiKeys.intro")}</p>
      {error && <ApiErrorMessage error={error} />}
      {query.isRefetchError && (
        <>
          <ApiErrorBanner error={asErrorBody(query.error)} onRetry={() => void query.refetch()} />
          <p className="text-sm text-fg-muted">{t("apiKeys.stale")}</p>
        </>
      )}
      {shown && (
        <ShownOnce
          shown={shown}
          onClose={() => {
            setShown(null);
            restFocus(null);
          }}
          onRevokeOld={() => shown.replaced && openRevoke(shown.replaced)}
        />
      )}
      {creating && (
        <CreateKey
          onCancel={() => setCreating(false)}
          onCreated={(value) => {
            setCreating(false);
            setShown({ value, replaced: null, oldRevoked: false });
          }}
        />
      )}
      {keys.length === 0 && !creating ? (
        <div className="grid justify-items-start gap-2 rounded-lg border border-border bg-surface p-6">
          <h3 className="text-base font-semibold text-fg">{t("apiKeys.empty_title")}</h3>
          <p className="max-w-prose text-sm text-fg-muted">{t("apiKeys.empty_body")}</p>
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden />
            {t("apiKeys.new")}
          </Button>
        </div>
      ) : (
        keys.length > 0 && <KeyTable keys={keys} now={now} replacing={replacing} onReplace={(k) => void replace(k)} onRevoke={openRevoke} />
      )}
      {keys.length > 0 && <p className="text-sm text-fg-muted">{t("apiKeys.footnote")}</p>}
      {revoking && (
        <RevokeKey
          apiKey={revoking}
          onClose={() => {
            setRevoking(null);
            restFocus(revokeOpener.current);
          }}
          onRevoked={() => {
            if (shown?.replaced?.api_key_id === revoking.api_key_id) setShown({ ...shown, oldRevoked: true });
          }}
        />
      )}
    </section>
  );
}

function KeyTable({
  keys,
  now,
  replacing,
  onReplace,
  onRevoke,
}: {
  keys: ApiKey[];
  now: number;
  replacing: string | null;
  onReplace(key: ApiKey): void;
  onRevoke(key: ApiKey): void;
}) {
  const t = useT();
  const date = useDate();
  const mayGive = new Set(grantableRoles(useMe().role));
  return (
    <Table stack>
      <TableCaption className="sr-only">{t("apiKeys.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{t("apiKeys.column.name")}</TableHead>
          <TableHead>{t("apiKeys.column.role")}</TableHead>
          <TableHead>{t("apiKeys.column.expires")}</TableHead>
          <TableHead>{t("apiKeys.column.last_used")}</TableHead>
          <TableHead>{t("apiKeys.column.state")}</TableHead>
          <TableHead className="sr-only">{t("apiKeys.column.actions")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {keys.map((key) => {
          const live = isLive(key, now);
          return (
            <TableRow key={key.api_key_id} data-key-id={key.api_key_id} className={live ? undefined : "text-fg-muted"}>
              <TableCell slot="title" className="font-medium wrap-anywhere">
                {key.name}
              </TableCell>
              <TableCell label={t("apiKeys.column.role")}>{t(`apiKeys.role.${key.role}`)}</TableCell>
              <TableCell label={t("apiKeys.column.expires")} className="whitespace-nowrap">
                {date(key.expires_at)}
              </TableCell>
              <TableCell label={t("apiKeys.column.last_used")} className="whitespace-nowrap">
                {key.last_used_at ? date(key.last_used_at) : t("apiKeys.never")}
              </TableCell>
              <TableCell slot="status">
                <KeyBadge state={stateOf(key, now)} />
              </TableCell>
              <TableCell slot="actions" className="text-right whitespace-nowrap">
                {live && (
                  <span className="inline-flex flex-wrap gap-2">
                    {mayGive.has(key.role) && (
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={t("apiKeys.replace_named", { name: key.name })}
                        busy={replacing === key.api_key_id}
                        busyLabel={t("ds.busy.creating")}
                        disabled={replacing !== null && replacing !== key.api_key_id}
                        onClick={() => onReplace(key)}
                      >
                        <RefreshCw aria-hidden />
                        {t("apiKeys.replace")}
                      </Button>
                    )}
                    <Button variant="secondary" size="sm" aria-label={t("apiKeys.revoke_named", { name: key.name })} onClick={() => onRevoke(key)}>
                      {t("apiKeys.revoke")}
                    </Button>
                  </span>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function KeyBadge({ state }: { state: KeyState }) {
  const t = useT();
  switch (state.kind) {
    case "active":
      return <Badge tone="ok">{t("apiKeys.state.active")}</Badge>;
    case "today":
      return <Badge tone="warning">{t("apiKeys.state.expires_today")}</Badge>;
    case "soon":
      return <Badge tone="warning">{t("apiKeys.state.expires_soon", { count: state.days })}</Badge>;
    case "expired":
      return (
        <Badge tone="neutral" icon={Clock}>
          {t("apiKeys.state.expired")}
        </Badge>
      );
    case "revoked":
      return (
        <Badge tone="neutral" icon={Ban}>
          {t("apiKeys.state.revoked")}
        </Badge>
      );
  }
}

function ShownOnce({ shown, onClose, onRevokeOld }: { shown: Shown; onClose(): void; onRevokeOld(): void }) {
  const t = useT();
  const replacing = shown.replaced && !shown.oldRevoked;
  const box = useRef<HTMLDivElement>(null);
  // A new value comes into view and takes the focus (its field, which selects it for copying): on a phone the
  // notice is above the list, far from the row whose Replace was pressed. Moved without animation under reduced motion.
  useEffect(() => {
    const at = box.current;
    if (!at) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? true;
    at.scrollIntoView?.({ block: "center", behavior: still ? "auto" : "smooth" });
    at.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
  }, [shown.value]);
  return (
    <div ref={box} className="max-w-content scroll-my-stack-lg">
      <SecretOnce
        secret={shown.value}
        onClose={onClose}
        testId="api-key-value"
        words={{ once: t("apiKeys.once.title"), label: t("apiKeys.once.label"), copy: t("apiKeys.once.copy"), saved: t("apiKeys.once.saved") }}
        note={
          <>
            {shown.replaced && <p>{shown.oldRevoked ? t("apiKeys.once.old_revoked") : t("apiKeys.once.replaced", { name: shown.replaced.name })}</p>}
            <p>
              {t("apiKeys.once.use")} <code className="font-mono text-xs">{t("apiKeys.once.header")}</code>
            </p>
          </>
        }
        actions={
          replacing ? (
            <>
              <Button size="sm" variant="secondary" onClick={onRevokeOld}>
                {t("apiKeys.once.revoke_old")}
              </Button>
              <Button size="sm" variant="ghost" onClick={onClose}>
                {t("apiKeys.once.keep_both")}
              </Button>
            </>
          ) : undefined
        }
      />
    </div>
  );
}

function CreateKey({ onCancel, onCreated }: { onCancel(): void; onCreated(value: string): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const me = useMe();
  const date = useDate();
  const roles = grantableRoles(me.role);
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>(roles[roles.length - 1] ?? "viewer");
  const [lifetime, setLifetime] = useState<Lifetime>("90");
  const [day, setDay] = useState(dayFromNow(30));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  // A missing name is said beside the field when Create key is pressed, not by a button that does nothing.
  const [nameMissing, setNameMissing] = useState(false);
  const expiry = expiryFor(lifetime, day);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim() === "") return setNameMissing(true);
    if (busy || !expiry) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/api-keys", { body: { name: name.trim(), role, expires_at: expiry.toISOString() } });
      if (!data) throw refused;
      await queryClient.invalidateQueries({ queryKey: API_KEYS_KEY });
      onCreated(data.value);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="grid max-w-content gap-4 rounded-lg border border-border bg-surface p-4" aria-labelledby="api-key-new">
      <h3 id="api-key-new" className="text-base font-semibold text-fg">
        {t("apiKeys.form.title")}
      </h3>
      <Form onSubmit={(e) => void submit(e)}>
        <Field label={t("apiKeys.form.name")} description={t("apiKeys.form.name_help")} error={nameMissing ? t("apiKeys.form.name_needed") : undefined} announceError>
          {(p) => (
            <Input
              {...p}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (e.target.value.trim() !== "") setNameMissing(false);
              }}
              maxLength={200}
              autoComplete="off"
            />
          )}
        </Field>
        <div className="grid gap-stack-sm">
          <span id="api-key-role" className="text-sm font-medium text-fg">
            {t("apiKeys.form.role")}
          </span>
          <Select value={role} onValueChange={(v) => setRole(v as Role)}>
            <SelectTrigger aria-labelledby="api-key-role" aria-describedby="api-key-role-help" className="w-full sm:w-80">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {roles.map((r) => (
                <SelectItem key={r} value={r}>
                  {t(`apiKeys.role.${r}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p id="api-key-role-help" className="text-sm text-fg-muted">
            {t("apiKeys.form.role_help", { role: t(`apiKeys.role.${me.role}`) })}
          </p>
        </div>
        <div className="grid gap-stack-sm">
          <span id="api-key-expires" className="text-sm font-medium text-fg">
            {t("apiKeys.form.expires")}
          </span>
          <Select value={lifetime} onValueChange={(v) => setLifetime(v as Lifetime)}>
            <SelectTrigger aria-labelledby="api-key-expires" aria-describedby="api-key-expires-help" className="w-full sm:w-80">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LIFETIMES.map((l) => (
                <SelectItem key={l} value={l}>
                  {t(l === "date" ? "apiKeys.form.on_date" : `apiKeys.form.in_${l}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {lifetime === "date" && (
            <Field label={t("apiKeys.form.date")} error={expiry ? undefined : t("apiKeys.form.date_needed")}>
              {(p) => <Input {...p} type="date" value={day} min={dayFromNow(1)} max={dayFromNow(365)} onChange={(e) => setDay(e.target.value)} className="w-full sm:w-80" />}
            </Field>
          )}
          {expiry && (
            <p id="api-key-expires-help" className="text-sm text-fg-muted">
              {t("apiKeys.form.expires_on", { date: date(expiry.toISOString()) })}
            </p>
          )}
        </div>
        {error && <ApiErrorMessage error={error} />}
        <div className="flex flex-wrap gap-2 max-sm:flex-col-reverse max-sm:[&>button]:w-full">
          <Button type="submit" busy={busy} busyLabel={t("ds.busy.creating")} disabled={!expiry}>
            {t("apiKeys.form.create")}
          </Button>
          <Button variant="secondary" onClick={onCancel}>
            {t("ds.cancel")}
          </Button>
        </div>
      </Form>
    </section>
  );
}

function RevokeKey({ apiKey, onClose, onRevoked }: { apiKey: ApiKey; onClose(): void; onRevoked(): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const revoke = async () => {
    setBusy(true);
    setError(null);
    try {
      const { error: refused, response } = await client.POST("/v1/api-keys/{api_key_id}/revocation", { params: { path: { api_key_id: apiKey.api_key_id } } });
      if (!response.ok) throw refused;
      await queryClient.invalidateQueries({ queryKey: API_KEYS_KEY });
      onRevoked();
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
        <DialogTitle>{t("apiKeys.revoke_dialog.title", { name: apiKey.name })}</DialogTitle>
        <DialogDescription>{t("apiKeys.revoke_dialog.body")}</DialogDescription>
        {error && <ApiErrorMessage error={error} />}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {t("ds.cancel")}
          </Button>
          <Button variant="danger" busy={busy} busyLabel={t("apiKeys.revoke_dialog.busy")} onClick={() => void revoke()}>
            {t("apiKeys.revoke_dialog.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
