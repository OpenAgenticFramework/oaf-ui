// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `<ConnectionSetup kind onDone>`: setting one connection up, from nothing to tested (Phase 3 Task
 * 2g). The connections screen opens it in a dialog; the agent builder's split view shows it inline
 * in its right pane when the assistant asks for a connection (Task 8c).
 *
 * Two ways in, decided by the kind's `auth_method`:
 *
 * - **A key kind**: the kind's settings and a write-only key field, then **Test**. The key is sent
 *   once, by `createConnection` (or `replaceConnectionSecret` when reconnecting), and is cleared
 *   from this component's state the moment the call answers. Nothing ever fills it from the server:
 *   no read carries a secret, so there is nothing to fill it with. A kind with an optional IMAP server
 *   (an email account) can be set up to **only send**, with no IMAP server asked for; it cannot be
 *   tested, so it ends by saying that it is saved.
 * - **An OAuth kind**: the connection is created, `startConnectionOAuth` answers the provider's
 *   sign-in address, and that address opens in a popup. The callback stores the tokens server side
 *   and sends the popup to `OAUTH_DONE_PATH`, which closes it. This side reads the connection every
 *   two seconds until it is `ok`, and stops when the popup is closed or after five minutes, so a
 *   person who walked away does not leave a poll running.
 *
 * **A key that works is not a connection that can be used** (OpenAgenticFramework#671): an HTTP kind's
 * route admits only its `limits`, and a new connection has none. So the last step of such a kind says
 * so and asks for them there; one reconnected with its requests already listed is not asked again.
 *
 * Every step moves focus to its own heading, so a keyboard or screen reader user hears where they
 * are instead of being left on a button that no longer exists.
 */
import { useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, CircleHelp, ExternalLink, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { focusAtRest } from "../../ds/returnFocus";
import { Badge } from "../../ds/patterns/Badge";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import connectionWords from "../../i18n/lazy/connectionForm.json";
import connectionsScreenWords from "../../i18n/lazy/connectionsScreen.json";
import { ConnectionError, KEY_NOT_CHECKED } from "./ConnectionError";
import { ConnectionLimits } from "./ConnectionLimits";
import { ConnectionUsers } from "./ConnectionUsers";
import { ResultLine } from "./parts";
import { admitsNothing, cannotBeTested, hasNoRoute, keyPage, takesLimits, type ConnectionLimit } from "./requestRules";
import { CONNECTIONS_KEY, OAUTH_DONE_PATH, httpsUrl, secretFieldsOf, settingFieldsOf, useConnectionKinds, type Connection, type SecretField, type SettingField } from "./data";

addCatalogue(connectionWords);
addCatalogue(connectionsScreenWords);

/** How often the popup's outcome is read, and for how long before giving up. */
export const OAUTH_POLL_MS = 2_000;
const OAUTH_POLL_LIMIT = 150;

type Step = { at: "form" } | { at: "saved" } | { at: "waiting"; url: string; blocked: boolean } | { at: "test" } | { at: "done"; ok: boolean; reason: string | null };

export interface ConnectionSetupProps {
  /** The connection kind to set up, as `listConnectionKinds` names it. */
  kind: string;
  /** An existing connection to reconnect (OAuth) or give a new key, instead of creating one. */
  connection?: Connection;
  /** Called with the connection once it is set up (tested, or signed in). */
  onDone(connection: Connection): void;
  onCancel?(): void;
  /** The heading level of the steps: 2 inside a dialog's title, 3 inline under a pane's heading. */
  headingLevel?: 2 | 3;
  /**
   * Whether the first field takes the focus when the form appears: yes where the person opened it,
   * no inside a request card, where it loads after the card and would pull the focus from wherever
   * the person is, or from a refusal that has just taken it. A focus left on nothing (its control
   * gone) is still picked up there, since that steals nothing.
   */
  takeFocus?: boolean;
}

export function ConnectionSetup({ kind: kindName, connection: existing, onDone, onCancel, headingLevel = 2, takeFocus = true }: ConnectionSetupProps) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const kind = useConnectionKinds().find((k) => k.kind === kindName);
  const [step, setStep] = useState<Step>({ at: "form" });
  const [connection, setConnection] = useState<Connection | undefined>(existing);
  const [name, setName] = useState(existing?.name ?? (kind ? t(`connections.kind.${kind.kind}`) : kindName));
  const [settings, setSettings] = useState<Partial<Record<SettingField, string>>>({});
  const [sendOnly, setSendOnly] = useState(false);
  const [secret, setSecret] = useState<Partial<Record<SecretField, string>>>({});
  /** What is being sent (the form, a test, the requests), so only its own button shows busy. */
  const [doing, setBusy] = useState<false | "submit" | "test" | "limits">(false);
  const busy = doing !== false;
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [limitsDirty, setLimitsDirty] = useState(false);
  const [limitsSaved, setLimitsSaved] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const popup = useRef<Window | null>(null);

  const box = useRef<HTMLDivElement>(null);
  const shown = useRef<Step["at"] | null>(null);
  // Whether the form is on screen. StrictMode's check unmounts and mounts it again at once, so this is true again
  // by the time the focus timer below runs; after a real unmount it stays false.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const before = shown.current;
    shown.current = step.at;
    if (before === null) {
      // Opened from a menu or a picker, focus may have been handed back to a control that is now
      // gone; the first field is where a keyboard user expects to be, so it is put there. Not
      // cleared on unmount: StrictMode's second run must not cancel the first run's only chance. It does nothing
      // once the form is gone (a test environment may be torn down by then, with no document left).
      // Where the form does not take the focus (a request card), only a focus at rest (dropped on the
      // body, or on the page's heading, where a route change puts it) is picked up: taking it from anywhere else would pull it from wherever the person
      // is, or from a refusal that has just taken it.
      window.setTimeout(() => {
        if (!mounted.current) return;
        const free = takeFocus ? !box.current?.contains(document.activeElement) : focusAtRest();
        if (box.current && free) box.current.querySelector("input")?.focus();
      }, 50);
    } else if (before !== step.at) heading.current?.focus();
  }, [step.at, takeFocus]);

  const waiting = step.at === "waiting" ? step : null;
  const connectionId = connection?.id;
  useEffect(() => {
    if (!waiting || !connectionId) return;
    let polls = 0;
    let stopped = false;
    const timer = window.setInterval(() => {
      void (async () => {
        polls += 1;
        const closed = popup.current?.closed ?? false;
        const { data } = await client.GET("/v1/connections/{connection_id}", { params: { path: { connection_id: connectionId } } });
        if (stopped) return;
        if (data && data.status === "ok") {
          stopped = true;
          window.clearInterval(timer);
          setConnection(data);
          void queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY });
          setStep({ at: "done", ok: true, reason: null });
        } else if ((closed && !waiting.blocked) || polls >= OAUTH_POLL_LIMIT) {
          stopped = true;
          window.clearInterval(timer);
          setStep({ at: "done", ok: false, reason: closed ? "connections.setup.oauth_closed" : "connections.setup.oauth_timeout" });
        }
      })();
    }, OAUTH_POLL_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [waiting, connectionId, client, queryClient]);

  if (!kind) return <p className="text-sm text-fg-muted">{t("connections.setup.kind_unavailable")}</p>;
  const oauth = kind.auth_method === "oauth";
  const secretFields = secretFieldsOf(kind);
  const optional = kind.optional_settings ?? [];
  const maySendOnly = !existing && optional.includes("imap_host");
  const settingFields = existing ? [] : settingFieldsOf(kind).filter((f) => !(sendOnly && f === "imap_host"));
  // A mailbox has an IMAP server unless the person says it only sends, and one that only sends needs
  // an address to send from: its own, or a user name that is one. The service checks the address.
  const given = (f: SettingField) => (settings[f] ?? "").trim() !== "";
  const maySkip = (f: SettingField) => (f === "imap_host" ? false : f === "sender" ? !sendOnly || (secret.username ?? "").includes("@") : f === "header_name" || optional.includes(f));
  const ready =
    (existing !== undefined || name.trim() !== "") &&
    settingFields.every((f) => given(f) || maySkip(f)) &&
    secretFields.every((f) => (secret[f] ?? "") !== "");

  const H = headingLevel === 2 ? "h2" : "h3";
  const title = (key: string, vars?: Record<string, string>) => (
    <H ref={heading} tabIndex={-1} className="text-base font-semibold text-fg outline-none">
      {t(key, vars)}
    </H>
  );

  const startOAuth = async (conn: Connection) => {
    const { data, error: refused } = await client.POST("/v1/connections/{connection_id}/oauth/start", {
      params: { path: { connection_id: conn.id } },
      body: { oauth_app: "tenant", redirect_after: `${window.location.origin}${OAUTH_DONE_PATH}` },
    });
    if (!data) throw refused;
    // Only an https address is opened or shown as a link (oaf-ui#188): the API builds it from a
    // fixed provider table today, and this keeps a `javascript:` or `data:` URL from ever reaching
    // `window.open` should that stop being true. Refused like any other failed step.
    const authorize = httpsUrl(data.authorize_url);
    if (authorize === null) throw new Error("the sign-in address is not an https URL");
    // Opened from the click's own task, so a popup blocker lets it through; a blocked one leaves a
    // link the person can follow themselves.
    popup.current = window.open(authorize, "oaf-connection-oauth", "popup,width=520,height=680");
    setStep({ at: "waiting", url: authorize, blocked: popup.current === null });
  };

  const submit = async () => {
    setBusy("submit");
    setError(null);
    try {
      let conn = connection;
      const typed = Object.fromEntries(secretFields.map((f) => [f, secret[f] ?? ""]));
      if (!conn) {
        const values = Object.fromEntries(settingFields.map((f) => [f, (settings[f] ?? "").trim() || null]));
        const { data, error: refused } = await client.POST("/v1/connections", {
          body: { name: name.trim(), kind: kind.kind, ...(oauth ? {} : { secret: typed }), ...(settingFields.length ? { settings: values } : {}) },
        });
        if (!data) throw refused;
        conn = data;
        // Held at once: a later step that is refused (no OAuth app yet, say) is retried against
        // this connection rather than creating a second one.
        setConnection(conn);
      } else if (!oauth) {
        const { data, error: refused } = await client.PUT("/v1/connections/{connection_id}/secret", {
          params: { path: { connection_id: conn.id } },
          body: { secret: typed },
        });
        if (!data) throw refused;
        conn = data;
      }
      // Sent; it is not kept here a moment longer than the call that carried it.
      setSecret({});
      setConnection(conn);
      await queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY });
      if (oauth) await startOAuth(conn);
      else setStep({ at: cannotBeTested(conn.kind) ? "saved" : "test" });
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    if (!connection) return;
    setBusy("test");
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/connections/{connection_id}/test", { params: { path: { connection_id: connection.id } } });
      if (!data) throw refused;
      // The connection as the test left it (status, last test), which is what `onDone` hands on.
      const { data: after } = await client.GET("/v1/connections/{connection_id}", { params: { path: { connection_id: connection.id } } });
      if (after) setConnection(after);
      await queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY });
      setStep({ at: "done", ok: data.ok, reason: data.reason_code });
    } catch (thrown) {
      setError(asErrorBody(thrown));
      // A test again from the last step that fails reads as the first test's failure does.
      if (step.at === "done") setStep({ at: "test" });
    } finally {
      setBusy(false);
    }
  };

  const saveLimits = async (limits: ConnectionLimit[]) => {
    if (!connection) return null;
    setBusy("limits");
    setError(null);
    setLimitsSaved(false);
    try {
      const { data, error: refused } = await client.PATCH("/v1/connections/{connection_id}", { params: { path: { connection_id: connection.id } }, body: { limits } });
      if (!data) throw refused;
      setConnection(data);
      setLimitsSaved(true);
      await queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY });
      return data.limits ?? null;
    } catch (thrown) {
      setError(asErrorBody(thrown));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const errorBox = error && <ConnectionError error={error} />;

  if (step.at === "waiting") {
    return (
      <Section>
        {title("connections.setup.waiting_title")}
        <p className="text-sm text-fg-muted">{t(step.blocked ? "connections.setup.popup_blocked" : "connections.setup.waiting_body")}</p>
        <a className="inline-flex w-fit items-center gap-1 text-sm text-accent underline-offset-4 hover:underline" href={step.url} target="_blank" rel="noopener noreferrer">
          <ExternalLink aria-hidden className="size-4" />
          {t("connections.setup.open_sign_in")}
        </a>
        {/* Waiting on the person's sign-in in the other window: the activity spinner and its words (F-037). */}
        <p role="status" data-waiting="" className="inline-flex items-center gap-inline-xs text-sm font-medium text-activity">
          <LoaderCircle aria-hidden className="fb-spin size-icon-sm shrink-0" />
          {t("connections.setup.waiting_status")}
        </p>
        {onCancel && (
          <Actions>
            <Button variant="secondary" onClick={onCancel}>
              {t("ds.cancel")}
            </Button>
          </Actions>
        )}
      </Section>
    );
  }

  if (step.at === "saved") {
    return (
      <Section>
        {title("connection_form.saved_title", { name: connection?.name ?? name })}
        <p role="status">
          <Badge tone="ok" icon={CircleCheck}>
            {t("ds.saved.done")}
          </Badge>
        </p>
        <p className="text-sm text-fg-muted">{t("connection_form.saved_body")}</p>
        <Actions>
          <Button onClick={() => connection && onDone(connection)}>{t("connections.setup.done")}</Button>
        </Actions>
      </Section>
    );
  }

  if (step.at === "test") {
    return (
      <Section>
        {title("connections.setup.test_title", { name: connection?.name ?? name })}
        <p className="text-sm text-fg-muted">{t("connections.setup.test_body")}</p>
        {errorBox}
        <Actions>
          <Button busy={doing === "test"} busyLabel={t("ds.busy.testing")} onClick={() => void test()}>
            {t("connections.setup.test")}
          </Button>
        </Actions>
      </Section>
    );
  }

  if (step.at === "done") {
    // Reached, but the address answered without the key too, so nothing says the key works
    // (OpenAgenticFramework#757): neither "Working" nor a failure.
    const unchecked = !step.ok && step.reason === KEY_NOT_CHECKED;
    // The requests are edited here only for a new connection or one that admits nothing yet.
    const editsLimits = !!connection?.limits && takesLimits(connection.kind) && (!existing || admitsNothing(existing));
    const doneTitle = step.ok ? "connections.setup.done_title" : unchecked ? "connection_test.key_not_checked.title" : "connections.setup.failed_title";
    return (
      <Section>
        {title(doneTitle, { name: connection?.name ?? name })}
        <p role="status">
          {step.ok ? (
            <Badge tone="ok" icon={CircleCheck}>
              {t("connections.status.ok")}
            </Badge>
          ) : unchecked ? (
            <Badge tone="warning" icon={CircleHelp}>
              {t("connection_test.key_not_checked.badge")}
            </Badge>
          ) : (
            <Badge tone="danger" icon={CircleAlert}>
              {t("connections.status.needs_attention")}
            </Badge>
          )}
        </p>
        {unchecked && <p className="text-sm text-fg-muted">{t(takesLimits(kindName) ? "connection_test.key_not_checked.body" : "connection_test.key_not_checked.body_basic")}</p>}
        {!step.ok && !unchecked && <p className="text-sm text-fg-muted">{step.reason && step.reason.startsWith("connections.") ? t(step.reason) : t("connections.setup.failed_body")}</p>}
        {editsLimits && connection?.limits && (
          <section className="grid gap-2 border-t border-border pt-3">
            <h3 className="text-sm font-semibold text-fg">{t("connection_limits.title")}</h3>
            <ConnectionLimits limits={connection.limits} busy={busy} saving={doing === "limits"} onSave={saveLimits} onDirty={setLimitsDirty} />
            <ResultLine text={limitsSaved && !limitsDirty ? t("connection_limits.saved", { name: connection.name }) : ""} />
            {errorBox}
          </section>
        )}
        {connection && hasNoRoute(connection.kind) && <p className="text-sm text-fg-muted">{t("connection_limits.no_route")}</p>}
        {/* A new restricted secret is usable by nothing until it is assigned (OpenAgenticFramework#671). */}
        {connection?.assignment_required && !existing && <ConnectionUsers connection={connection} />}
        <Actions>
          {unchecked && editsLimits && (
            <Button variant="secondary" disabled={(busy && doing !== "test") || limitsDirty} busy={doing === "test"} busyLabel={t("ds.busy.testing")} onClick={() => void test()}>
              {t("connection_test.key_not_checked.test_again")}
            </Button>
          )}
          {!step.ok && !unchecked && (
            <Button variant="secondary" disabled={busy} onClick={() => setStep({ at: "form" })}>
              {t(oauth ? "connections.setup.try_again" : "connections.setup.replace_key")}
            </Button>
          )}
          <Button disabled={busy || limitsDirty} onClick={() => connection && onDone(connection)}>{t("connections.setup.done")}</Button>
        </Actions>
      </Section>
    );
  }

  return (
    <Section box={box}>
      {title(existing ? (oauth ? "connections.setup.reconnect_title" : "connections.setup.replace_title") : "connections.setup.title", { name: existing?.name ?? t(`connections.kind.${kind.kind}`) })}
      <p className="text-sm text-fg-muted">{t(oauth ? "connections.setup.oauth_body" : "connections.setup.key_body")}</p>
      {keyPage(kind.kind) && (
        <a className="inline-flex w-fit items-center gap-1 text-sm text-accent underline underline-offset-4" href={keyPage(kind.kind)} target="_blank" rel="noopener noreferrer">
          <ExternalLink aria-hidden className="size-4" />
          {t("connections.setup.get_key", { service: t(`connections.kind.${kind.kind}`) })}
        </a>
      )}
      {!existing && kind.setup_needed && kind.setup_needed.length > 0 && (
        <div role="note" data-testid="connection-setup-needed" className="grid gap-1 rounded-md border border-border bg-surface-muted p-3 text-sm text-fg">
          <p className="font-semibold">{t("connection_form.setup_needed.title")}</p>
          <ul className="list-disc pl-5">
            {kind.setup_needed.map((need) => (
              <li key={need}>{t(`connection_form.setup_needed.${need}`)}</li>
            ))}
          </ul>
        </div>
      )}
      {errorBox}
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !busy) void submit();
        }}
      >
        {!existing && (
          <Field label={t("connections.setup.name")} description={t("connections.setup.name_hint")}>
            {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" autoFocus={takeFocus} />}
          </Field>
        )}
        {maySendOnly && (
          <div className="grid gap-1">
            <label className="flex w-fit items-center gap-2 text-sm text-fg">
              <input type="checkbox" role="switch" className="size-4 accent-accent" aria-describedby="connection-send-only-hint" checked={sendOnly} onChange={(e) => setSendOnly(e.target.checked)} />
              {t("connection_form.send_only")}
            </label>
            <p id="connection-send-only-hint" className="text-xs text-fg-muted">
              {t("connection_form.send_only_hint")}
            </p>
          </div>
        )}
        {settingFields.map((f) => (
          <Field key={f} label={t(`connections.setting.${f}`)} description={t(`connections.setting.${f}_hint`)}>
            {(p) => <Input {...p} value={settings[f] ?? ""} onChange={(e) => setSettings((s) => ({ ...s, [f]: e.target.value }))} autoComplete="off" spellCheck={false} />}
          </Field>
        ))}
        {secretFields.map((f, i) => (
          <Field key={f} label={t(`connections.secret.${f}`)} description={i === secretFields.length - 1 ? t("connections.setup.secret_hint") : undefined}>
            {(p) => (
              <Input
                {...p}
                type={f === "username" ? "text" : "password"}
                value={secret[f] ?? ""}
                onChange={(e) => setSecret((s) => ({ ...s, [f]: e.target.value }))}
                autoComplete="off"
                spellCheck={false}
                autoFocus={takeFocus && existing !== undefined && i === 0}
              />
            )}
          </Field>
        ))}
        <Actions>
          {onCancel && (
            <Button variant="secondary" onClick={onCancel}>
              {t("ds.cancel")}
            </Button>
          )}
          <Button type="submit" disabled={!busy && !ready} busy={doing === "submit"} busyLabel={t(oauth ? "ds.busy.connecting" : "ds.busy.saving")}>
            {t(oauth ? "connections.setup.sign_in" : existing ? "connections.setup.save_key" : "connections.setup.save")}
          </Button>
        </Actions>
      </Form>
    </Section>
  );
}

function Section({ children, box }: { children: ReactNode; box?: Ref<HTMLDivElement> }) {
  return (
    <div ref={box} className="grid gap-3">
      {children}
    </div>
  );
}

function Actions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap justify-end gap-2">{children}</div>;
}
