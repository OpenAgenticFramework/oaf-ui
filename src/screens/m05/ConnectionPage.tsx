// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * One connection's page, `/connections/services/<id>` (oaf-ui#103; Phase 3 Task 2g before it, in a
 * modal): what is known about it, **Test**, a new key or a new sign-in, where its key may be sent, what
 * it may be used for, who may use it, whether its password is given to the agent's code, and removing it.
 *
 * **A page, not a modal** (proposal decision 20, one place for each thing): these are settings read and
 * changed at leisure, often beside a link that led here (an error naming the secret, a run). A modal is
 * kept only for what needs immediate attention and nothing else in view: typing a new key or signing in
 * again (`ConnectionSetup`), and confirming the removal.
 *
 * - **Where its key may be sent** (`secret_hosts`, R29) is offered to the creator and to an admin,
 *   which is who `updateConnection` lets change it (`connection.hosts_admin_only` otherwise).
 * - **What it may be used for** (`limits`, OpenAgenticFramework#671) is offered to the same people, for
 *   the kinds whose route is those limits; `http_basic` has no route, and says so.
 * - **Enters the box** (6.3 way 3) is offered only to an admin and only for a kind that can, with
 *   the design's plain warning beside it: the key is handed to the agent's code itself, which is the one
 *   delivery where the secret is inside the run's reach.
 * - **Who may use this** (OpenAgenticFramework#671 slice 1c) is shown to everyone who may see the
 *   connection; Add and Remove to who may assign it (`ConnectionUsers`).
 * - **What uses it** (oaf-ui#138) is shown to everyone who may see the connection: the agents and
 *   workflows `used_by` names, each a link, and how many more the person cannot see. Removing asks
 *   with that impact, read again as the confirm opens (`ConnectionUsedBy`).
 * - No secret is on this page. `getConnection` carries none; the key is only ever typed, in
 *   `ConnectionSetup`.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, KeyRound, Plus, RefreshCw, TestTube, Trash2, TriangleAlert, X } from "lucide-react";
import { Suspense, useState, type ReactNode } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { useToast } from "../../ds/components/toast";
import { ApiErrorBanner } from "../../ds/patterns/ApiErrorMessage";
import { Loading, RouteFallback } from "../../ds/patterns/Loading";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import pageWords from "../../i18n/lazy/connectionPage.json";
import connectionsScreenWords from "../../i18n/lazy/connectionsScreen.json";
import { BlockedState, CopyLinkButton } from "../../shell/Blocked";
import { Link, redirect } from "../../shell/router";
import { ConnectionSetup } from "./ConnectionSetup";
import { ConnectionStatus, ENTERS_BOX, ResultLine, When, useMayManage, type ResultTone } from "./parts";
import { ConnectionError, KEY_NOT_CHECKED } from "./ConnectionError";
import { ConnectionLimits } from "./ConnectionLimits";
import { ConnectionUsers } from "./ConnectionUsers";
import { UsedByImpact, UsedByList } from "./ConnectionUsedBy";
import { cannotBeTested, hasNoRoute, takesLimits, type ConnectionLimit } from "./requestRules";
import { CONNECTIONS_KEY, useConnectionKinds, type Connection } from "./data";

// This page's own words load with it (it is its own chunk), not with the first page.
addCatalogue(pageWords);
addCatalogue(connectionsScreenWords);

/** Where the page leads back to: the list of service connections it was opened from. */
export const SERVICES_PATH = "/connections/services";

/** The frame of each block on the page: a card with its own `h2`. */
export const SECTION_CLASS = "grid content-start gap-3 rounded-lg border border-border bg-surface p-4";

export default function ConnectionPage({ connectionId }: { connectionId: string | null }) {
  const t = useT();
  const client = useApi();
  // Once it is removed, its own read must not run again (it would answer "not found" on the way out).
  const [gone, setGone] = useState(false);
  const loaded = useQuery({
    queryKey: [...CONNECTIONS_KEY, connectionId],
    enabled: connectionId !== null && !gone,
    retry: false,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/connections/{connection_id}", { params: { path: { connection_id: connectionId! } } });
      if (!data) throw error;
      return data;
    },
  });

  const back = (
    <Link href={SERVICES_PATH} className="inline-flex w-fit items-center gap-inline-xs text-sm text-fg-muted underline-offset-4 hover:text-fg hover:underline">
      <ArrowLeft aria-hidden className="size-icon-sm" />
      {t("connection_page.back")}
    </Link>
  );
  // An address that names no connection, or one this person cannot read: the blocked look (feedback
  // states, blocked B) with the way back. Any other failed read keeps its banner and Try again.
  if (connectionId === null || (loaded.isError && asErrorBody(loaded.error).error.code === "connection.not_found")) {
    return (
      <Page width="content">
        <BlockedState
          data-testid="connection-not-found"
          word={t("blocked.cant_open")}
          title={t("connection_page.not_found_title")}
          hint={t("connection_page.not_found_body")}
          actions={
            <>
              <Button asChild size="sm">
                <Link href={SERVICES_PATH}>
                  <ArrowLeft aria-hidden />
                  {t("connection_page.back")}
                </Link>
              </Button>
              <CopyLinkButton />
            </>
          }
        />
      </Page>
    );
  }
  if (loaded.isError) {
    return (
      <Page width="content">
        <div className="grid gap-stack-xs">
          {back}
          <PageHeader title={t("connection_page.not_found_title")} />
        </div>
        <ApiErrorBanner error={asErrorBody(loaded.error)} onRetry={() => void loaded.refetch()} />
      </Page>
    );
  }
  if (!loaded.data) {
    return (
      <Page width="content">
        {back}
        <Loading />
      </Page>
    );
  }
  return (
    <Suspense fallback={<RouteFallback />}>
      <Loaded connection={loaded.data} back={back} onGone={() => setGone(true)} />
    </Suspense>
  );
}

function Loaded({ connection, back, onGone }: { connection: Connection; back: ReactNode; onGone(): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const toast = useToast();
  const actions = useMyActions();
  const mayManage = useMayManage();
  const connectionId = connection.id;
  const key = [...CONNECTIONS_KEY, connectionId];
  const kind = useConnectionKinds().find((k) => k.kind === connection.kind);
  const [renew, setRenew] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: ResultTone }>({ text: "", tone: "success" });
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [busy, setBusy] = useState(false);
  /** Which action is under way, so only its own button shows busy. */
  const [doing, setDoing] = useState<"test" | "hosts" | "limits" | "enters_box" | "remove" | null>(null);
  // What a Save or a Test answered is said beside the control that asked: the requests block is far
  // down the page from the Test button.
  const [saidAt, setSaidAt] = useState<"top" | "limits" | "remove">("top");
  const [entersBox, setEntersBox] = useState<boolean | null>(null);

  const refresh = async (next?: Connection) => {
    if (next) queryClient.setQueryData(key, next);
    await queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY });
  };

  const run = async (work: () => Promise<void>, at: "top" | "limits" | "remove" = "top", what: NonNullable<typeof doing> = "test") => {
    setBusy(true);
    setDoing(what);
    setSaidAt(at);
    setError(null);
    setNotice({ text: "", tone: "success" });
    try {
      await work();
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
      setDoing(null);
    }
  };

  const test = () =>
    run(async () => {
      const { data, error: refused } = await client.POST("/v1/connections/{connection_id}/test", { params: { path: { connection_id: connectionId } } });
      if (!data) throw refused;
      await refresh();
      const unchecked = takesLimits(connection.kind) ? "connection_test.key_not_checked.notice" : "connection_test.key_not_checked.notice_basic";
      // Answered without a key check is a warning; a key it did not accept is a failure (F-059).
      const notChecked = !data.ok && data.reason_code === KEY_NOT_CHECKED;
      const said = data.ok ? "connections.detail.tested_ok" : notChecked ? unchecked : "connections.detail.tested_failed";
      setNotice({ text: t(said, { name: connection.name }), tone: data.ok ? "success" : notChecked ? "warning" : "danger" });
    });

  const patch = async (
    body: { secret_hosts?: string[]; enters_box?: boolean; limits?: ConnectionLimit[] },
    done: string,
    at: "top" | "limits" = "top",
    what: "hosts" | "limits" | "enters_box" = "hosts",
  ) => {
    let answered: Connection | null = null;
    await run(async () => {
      const { data, error: refused } = await client.PATCH("/v1/connections/{connection_id}", { params: { path: { connection_id: connectionId } }, body });
      if (!data) throw refused;
      answered = data;
      await refresh(data);
      setNotice({ text: t(done, { name: data.name }), tone: "success" });
    }, at, what);
    return answered as Connection | null;
  };

  const remove = () =>
    run(async () => {
      const { response, error: refused } = await client.DELETE("/v1/connections/{connection_id}", { params: { path: { connection_id: connectionId } } });
      if (!response.ok) throw refused;
      onGone();
      toast({ title: t("connections.detail.removed", { name: connection.name }), tone: "success" });
      // Replaced, not pushed: Back must not lead to a page that no longer exists.
      redirect(SERVICES_PATH);
      queryClient.removeQueries({ queryKey: key, exact: true });
      await queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY, exact: true });
    }, "remove", "remove");

  /**
   * Removing asks with its impact (oaf-ui#138, mockup V4): what uses the connection is read again as
   * the confirm opens, so it names what uses it now and not when the page was opened. Its own read,
   * not the page's: a refusal here must not replace the page with an error.
   */
  const [impact, setImpact] = useState<{ usage: Connection["used_by"]; checking: boolean }>({ usage: null, checking: false });
  const askRemove = () => {
    setRemoving(true);
    setImpact({ usage: connection.used_by, checking: true });
    void client.GET("/v1/connections/{connection_id}", { params: { path: { connection_id: connectionId } } }).then(
      ({ data }) => {
        // A read that failed is said as such in the confirm ("could not be read"), never as unused.
        setImpact({ usage: data ? data.used_by : null, checking: false });
        if (data) queryClient.setQueryData(key, data);
      },
      () => setImpact({ usage: null, checking: false }),
    );
  };

  const oauth = kind?.auth_method === "oauth";
  const manage = mayManage(connection);
  const kindLabel = t(`connections.kind.${connection.kind}`, { defaultValue: connection.kind });
  const renewLabel = t(oauth ? "connections.detail.reconnect" : "connections.detail.replace_key");
  return (
    <Page width="content">
      {/* The page's head is one group: the way back, the name and its kind (the meta line, as on the
          connections list), so the shell keeps it beside its menu button on a phone. */}
      <div className="grid gap-stack-xs">
        {back}
        <PageHeader
          title={connection.name}
          action={
            manage && (
              <div className="flex flex-wrap gap-2">
                {!oauth && !cannotBeTested(connection.kind) && (
                  <Button variant="secondary" disabled={busy && doing !== "test"} busy={doing === "test"} busyLabel={t("ds.busy.testing")} onClick={() => void test()}>
                    <TestTube aria-hidden />
                    {t("connections.detail.test")}
                  </Button>
                )}
                {/* The one primary action only when the connection needs it: then a new key or sign-in is what to do next. */}
                <Button variant={connection.status === "needs_attention" ? "primary" : "secondary"} onClick={() => setRenew(true)}>
                  {oauth ? <RefreshCw aria-hidden /> : <KeyRound aria-hidden />}
                  {renewLabel}
                </Button>
              </div>
            )
          }
        >
          <ConnectionStatus status={connection.status} />
        </PageHeader>
        <p className="text-sm text-fg-muted">{kindLabel}</p>
      </div>

      <section aria-labelledby="connection-about" className={SECTION_CLASS}>
        <h2 id="connection-about" className="text-base font-semibold text-fg">
          {t("connection_page.about")}
        </h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-fg-muted">{t("connections.services.column_tested")}</dt>
          <dd>
            <When at={connection.last_tested_at} />
          </dd>
          <dt className="text-fg-muted">{t("connections.detail.last_used")}</dt>
          <dd>
            <When at={connection.last_used_at} />
          </dd>
          {kind && (
            <>
              <dt className="text-fg-muted">{t("connections.detail.delivery")}</dt>
              <dd>{t(`connections.detail.delivery_${connection.enters_box ? "injected" : kind.delivery}`)}</dd>
            </>
          )}
        </dl>
        <ResultLine tone={notice.tone} text={saidAt === "top" ? notice.text : ""} />
        {saidAt === "top" && error && <ConnectionError error={error} />}
        {cannotBeTested(connection.kind) && <p className="text-sm text-fg-muted">{t("connection_form.saved_body")}</p>}
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-2">
        {/* What uses it (oaf-ui#138): everyone who may read the connection sees it, as Remove asks with it. */}
        <Block id="connection-used-by" title={t("connection_page.used_by_title")}>
          <UsedByList usage={connection.used_by} />
        </Block>
        {manage && <SecretHosts hosts={connection.secret_hosts} busy={busy} saving={doing === "hosts"} onSave={async (hosts) => (await patch({ secret_hosts: hosts }, "connections.detail.hosts_saved"))?.secret_hosts ?? null} />}
        <ConnectionUsers connection={connection} headingLevel={2} className={SECTION_CLASS} />
        {manage && takesLimits(connection.kind) && connection.limits && (
          <Block id="connection-limits" title={t("connection_limits.title")} className="xl:col-span-2">
            <ConnectionLimits limits={connection.limits} busy={busy} saving={doing === "limits"} onSave={async (limits) => (await patch({ limits }, "connection_limits.saved", "limits", "limits"))?.limits ?? null} />
            <ResultLine tone={notice.tone} text={saidAt === "limits" ? notice.text : ""} />
            {saidAt === "limits" && error && <ConnectionError error={error} />}
          </Block>
        )}
        {manage && hasNoRoute(connection.kind) && (
          <Block id="connection-limits" title={t("connection_limits.title")}>
            <p className="text-sm text-fg-muted">{t("connection_limits.no_route")}</p>
          </Block>
        )}
        {actions.has(ENTERS_BOX) && kind?.can_enter_box && (
          <Block id="connection-enters-box" title={t("connections.detail.enters_box")}>
            <label className="flex items-center gap-2 text-sm text-fg">
              <input
                type="checkbox"
                role="switch"
                className="size-4 accent-accent"
                checked={entersBox ?? connection.enters_box}
                disabled={busy}
                aria-describedby="enters-box-warning"
                onChange={(e) => {
                  // The switch moves at once and settles on what the service answers: a refusal puts it back.
                  const on = e.target.checked;
                  setEntersBox(on);
                  void patch({ enters_box: on }, on ? "connections.detail.enters_box_on" : "connections.detail.enters_box_off", "top", "enters_box").finally(() => setEntersBox(null));
                }}
              />
              {t("connections.detail.enters_box_label")}
            </label>
            <p id="enters-box-warning" className="flex items-start gap-2 text-sm text-fg-muted">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
              {t("connections.detail.enters_box_warning")}
            </p>
          </Block>
        )}
        {manage && (
          <Block id="connection-remove" title={t("connection_page.remove_section")}>
            <p className="text-sm text-fg-muted">{t("connections.detail.remove_body")}</p>
            <div>
              {/* A standalone destructive button keeps the destructive role; the confirm it opens is the normal primary (COMPONENTS.md, Button). */}
              <Button variant="danger" onClick={askRemove}>
                <Trash2 aria-hidden />
                {t("connections.detail.remove")}
              </Button>
            </div>
          </Block>
        )}
      </div>

      {/* A new key or a new sign-in: a short form that needs nothing else in view (decision 20). */}
      {renew && (
        <Dialog open onOpenChange={(o) => !o && setRenew(false)}>
          <DialogContent>
            <DialogTitle className="sr-only">{t("connection_page.renew_title", { action: renewLabel, name: connection.name })}</DialogTitle>
            <Suspense fallback={<RouteFallback />}>
              <ConnectionSetup
                kind={connection.kind}
                connection={connection}
                onDone={(next) => {
                  setRenew(false);
                  void refresh(next);
                }}
                onCancel={() => setRenew(false)}
              />
            </Suspense>
          </DialogContent>
        </Dialog>
      )}
      {removing && (
        <Dialog open onOpenChange={(o) => !o && !busy && setRemoving(false)}>
          <DialogContent>
            <DialogTitle>{t("connections.detail.remove_title", { name: connection.name })}</DialogTitle>
            <DialogDescription>{t("connections.detail.remove_body")}</DialogDescription>
            <UsedByImpact usage={impact.usage} loading={impact.checking} />
            {saidAt === "remove" && error && <ConnectionError error={error} />}
            {/* The dialog's footer, so it opens on the dialog itself, not on Cancel (oaf-ui#437). */}
            <DialogFooter>
              <Button variant="secondary" onClick={() => setRemoving(false)}>
                {t("ds.cancel")}
              </Button>
              <Button busy={doing === "remove"} busyLabel={t("ds.busy.deleting")} onClick={() => void remove()}>
                {t("connections.detail.remove_submit")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </Page>
  );
}

function Block({ id, title, className, children }: { id: string; title: string; className?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={className ? `${SECTION_CLASS} ${className}` : SECTION_CLASS}>
      <h2 id={id} className="text-base font-semibold text-fg">
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * Where the key may be sent: the kind's own hosts and any the creator or an admin adds (R29). While a
 * save is under way nothing here can be changed: what is on screen is what was sent, and then what the
 * service answered it kept. `onSave` answers that list, or `null` when it refused.
 */
function SecretHosts({ hosts: saved, busy, saving, onSave }: { hosts: string[]; busy: boolean; saving: boolean; onSave(hosts: string[]): Promise<string[] | null> }) {
  const t = useT();
  const [hosts, setHosts] = useState(saved);
  const [draft, setDraft] = useState("");
  const changed = hosts.join(" ") !== saved.join(" ");
  const add = () => {
    const host = draft.trim().toLowerCase();
    if (host && !hosts.includes(host)) setHosts([...hosts, host]);
    setDraft("");
  };
  const save = async () => {
    const kept = await onSave(hosts);
    if (kept) setHosts(kept);
  };
  return (
    <Block id="connection-hosts" title={t("connections.detail.hosts")}>
      <p className="text-sm text-fg-muted">{t("connections.detail.hosts_body")}</p>
      <ul className="grid gap-1">
        {hosts.map((h) => (
          <li key={h} className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1 font-mono text-xs">
            <span className="break-all">{h}</span>
            <Button variant="ghost" size="icon" disabled={busy} aria-label={t("connections.detail.hosts_remove", { host: h })} onClick={() => setHosts(hosts.filter((x) => x !== h))}>
              <X aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
      <Form
        className="grid-cols-[1fr_auto] items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) add();
        }}
      >
        <Field label={t("connections.detail.hosts_add_label")}>
          {(p) => <Input {...p} disabled={busy} value={draft} onChange={(e) => setDraft(e.target.value)} inputMode="url" autoComplete="off" spellCheck={false} />}
        </Field>
        <Button type="submit" variant="secondary" disabled={busy || draft.trim() === ""}>
          <Plus aria-hidden />
          {t("connections.detail.hosts_add")}
        </Button>
      </Form>
      <div className="flex justify-end">
        <Button disabled={!saving && (busy || !changed)} busy={saving} busyLabel={t("ds.busy.saving")} onClick={() => void save()}>
          {t("connections.detail.hosts_save")}
        </Button>
      </div>
    </Block>
  );
}
