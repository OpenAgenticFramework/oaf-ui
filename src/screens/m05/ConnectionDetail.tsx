// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * One connection's settings (Phase 3 Task 2g): what is known about it, **Test**, a new key or a new
 * sign-in, where its key may be sent, what it may be used for, whether it enters the box, and removing it.
 *
 * - **Where its key may be sent** (`secret_hosts`, R29) is offered to the creator and to an admin,
 *   which is who `updateConnection` lets change it (`connection.hosts_admin_only` otherwise).
 * - **What it may be used for** (`limits`, OpenAgenticFramework#671) is offered to the same people, for
 *   the kinds whose route is those limits; `http_basic` has no route, and says so.
 * - **Enters the box** (6.3 way 3) is offered only to an admin and only for a kind that can, with
 *   the design's plain warning beside it: the key is handed to the box itself, which is the one
 *   delivery where the secret is inside the run's reach.
 * - **Who may use this** (OpenAgenticFramework#671 slice 1c) is shown to everyone who may see the
 *   connection; Add and Remove to who may assign it (`ConnectionUsers`).
 * - No secret is on this screen. `getConnection` carries none; the key is only ever typed, in
 *   `ConnectionSetup`.
 */
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Plus, TestTube, Trash2, TriangleAlert, X } from "lucide-react";
import { Suspense, useState, type ReactNode } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { useT } from "../../i18n";
import { ConnectionSetup } from "./ConnectionSetup";
import { ConnectionStatus, ENTERS_BOX, When, useMayManage } from "./parts";
import { ConnectionError, KEY_NOT_CHECKED } from "./ConnectionError";
import { ConnectionLimits } from "./ConnectionLimits";
import { ConnectionUsers } from "./ConnectionUsers";
import { cannotBeTested, hasNoRoute, takesLimits, type ConnectionLimit } from "./requestRules";
import { CONNECTIONS_KEY, useConnectionKinds, type Connection } from "./data";

export function ConnectionDetail({ connectionId, onClose, onRemoved }: { connectionId: string; onClose(): void; onRemoved(name: string): void }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl">
        <Suspense fallback={null}>
          <Detail connectionId={connectionId} onRemoved={onRemoved} />
        </Suspense>
      </DialogContent>
    </Dialog>
  );
}

function Detail({ connectionId, onRemoved }: { connectionId: string; onRemoved(name: string): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const actions = useMyActions();
  const mayManage = useMayManage();
  const key = [...CONNECTIONS_KEY, connectionId];
  const connection = useSuspenseQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/connections/{connection_id}", { params: { path: { connection_id: connectionId } } });
      if (!data) throw error;
      return data;
    },
  }).data;
  const kind = useConnectionKinds().find((k) => k.kind === connection.kind);
  const [renew, setRenew] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [busy, setBusy] = useState(false);
  // The requests block is low in a dialog that scrolls: what its Save answered is said beside it.
  const [saidAt, setSaidAt] = useState<"top" | "limits">("top");
  const [entersBox, setEntersBox] = useState<boolean | null>(null);

  const refresh = async (next?: Connection) => {
    if (next) queryClient.setQueryData(key, next);
    await queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY });
  };

  const run = async (work: () => Promise<void>, at: "top" | "limits" = "top") => {
    setBusy(true);
    setSaidAt(at);
    setError(null);
    setNotice("");
    try {
      await work();
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  const test = () =>
    run(async () => {
      const { data, error: refused } = await client.POST("/v1/connections/{connection_id}/test", { params: { path: { connection_id: connectionId } } });
      if (!data) throw refused;
      await refresh();
      const unchecked = takesLimits(connection.kind) ? "connection_test.key_not_checked.notice" : "connection_test.key_not_checked.notice_basic";
      const said = data.ok ? "connections.detail.tested_ok" : data.reason_code === KEY_NOT_CHECKED ? unchecked : "connections.detail.tested_failed";
      setNotice(t(said, { name: connection.name }));
    });

  const patch = async (body: { secret_hosts?: string[]; enters_box?: boolean; limits?: ConnectionLimit[] }, done: string, at?: "top" | "limits") => {
    let answered: Connection | null = null;
    await run(async () => {
      const { data, error: refused } = await client.PATCH("/v1/connections/{connection_id}", { params: { path: { connection_id: connectionId } }, body });
      if (!data) throw refused;
      answered = data;
      await refresh(data);
      setNotice(t(done, { name: data.name }));
    }, at);
    return answered as Connection | null;
  };

  const remove = () =>
    run(async () => {
      const { response, error: refused } = await client.DELETE("/v1/connections/{connection_id}", { params: { path: { connection_id: connectionId } } });
      if (!response.ok) throw refused;
      queryClient.removeQueries({ queryKey: key });
      await queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY });
      onRemoved(connection.name);
    });

  if (renew) {
    return (
      <>
        <DialogTitle className="sr-only">{connection.name}</DialogTitle>
        <ConnectionSetup
          kind={connection.kind}
          connection={connection}
          onDone={(next) => {
            setRenew(false);
            void refresh(next);
          }}
          onCancel={() => setRenew(false)}
        />
      </>
    );
  }

  const oauth = kind?.auth_method === "oauth";
  const manage = mayManage(connection);
  return (
    <>
      <DialogTitle>{connection.name}</DialogTitle>
      <DialogDescription>{t(`connections.kind.${connection.kind}`, { defaultValue: connection.kind })}</DialogDescription>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-fg-muted">{t("connections.services.column_status")}</dt>
        <dd>
          <ConnectionStatus status={connection.status} />
        </dd>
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
      <p role="status" className="text-sm text-fg-muted empty:hidden">
        {saidAt === "top" ? notice : ""}
      </p>
      {saidAt === "top" && error && <ConnectionError error={error} />}
      {manage && (
        <div className="flex flex-wrap gap-2">
          {!oauth && !cannotBeTested(connection.kind) && (
            <Button variant="secondary" disabled={busy} onClick={() => void test()}>
              <TestTube aria-hidden />
              {t("connections.detail.test")}
            </Button>
          )}
          <Button variant="secondary" onClick={() => setRenew(true)}>
            {t(oauth ? "connections.detail.reconnect" : "connections.detail.replace_key")}
          </Button>
        </div>
      )}
      {cannotBeTested(connection.kind) && <p className="text-sm text-fg-muted">{t("connection_form.saved_body")}</p>}
      {manage && <SecretHosts hosts={connection.secret_hosts} busy={busy} onSave={async (hosts) => (await patch({ secret_hosts: hosts }, "connections.detail.hosts_saved"))?.secret_hosts ?? null} />}
      {manage && takesLimits(connection.kind) && connection.limits && (
        <Block title={t("connection_limits.title")}>
          <ConnectionLimits limits={connection.limits} busy={busy} onSave={async (limits) => (await patch({ limits }, "connection_limits.saved", "limits"))?.limits ?? null} />
          <p role="status" className="text-sm text-fg-muted empty:hidden">
            {saidAt === "limits" ? notice : ""}
          </p>
          {saidAt === "limits" && error && <ConnectionError error={error} />}
        </Block>
      )}
      {manage && hasNoRoute(connection.kind) && (
        <Block title={t("connection_limits.title")}>
          <p className="text-sm text-fg-muted">{t("connection_limits.no_route")}</p>
        </Block>
      )}
      <ConnectionUsers connection={connection} />
      {actions.has(ENTERS_BOX) && kind?.can_enter_box && (
        <Block title={t("connections.detail.enters_box")}>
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
                void patch({ enters_box: on }, on ? "connections.detail.enters_box_on" : "connections.detail.enters_box_off").finally(() => setEntersBox(null));
              }}
            />
            {t("connections.detail.enters_box_label")}
          </label>
          <p id="enters-box-warning" className="flex items-start gap-2 text-sm text-fg-muted">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t("connections.detail.enters_box_warning")}
          </p>
        </Block>
      )}
      {manage &&
        (removing ? (
          <Block title={t("connections.detail.remove_title", { name: connection.name })}>
            <p className="text-sm text-fg-muted">{t("connections.detail.remove_body")}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => setRemoving(false)}>
                {t("ds.cancel")}
              </Button>
              <Button variant="danger" disabled={busy} onClick={() => void remove()}>
                {t("connections.detail.remove_submit")}
              </Button>
            </div>
          </Block>
        ) : (
          <div>
            <Button variant="ghost" onClick={() => setRemoving(true)}>
              <Trash2 aria-hidden />
              {t("connections.detail.remove")}
            </Button>
          </div>
        ))}
    </>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-2 border-t border-border pt-3">
      <h3 className="text-sm font-semibold text-fg">{title}</h3>
      {children}
    </section>
  );
}

/**
 * Where the key may be sent: the kind's own hosts and any the creator or an admin adds (R29). While a
 * save is under way nothing here can be changed: what is on screen is what was sent, and then what the
 * service answered it kept. `onSave` answers that list, or `null` when it refused.
 */
function SecretHosts({ hosts: saved, busy, onSave }: { hosts: string[]; busy: boolean; onSave(hosts: string[]): Promise<string[] | null> }) {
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
    <Block title={t("connections.detail.hosts")}>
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
        <Button disabled={busy || !changed} onClick={() => void save()}>
          {t("connections.detail.hosts_save")}
        </Button>
      </div>
    </Block>
  );
}
