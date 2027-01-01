// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Server › Keys: the installation's encryption keys (oaf-ui#61). The vault's health, the master keys with their
 * state, the two rotations and the destruction of a retired master key.
 *
 * **What asks first, and what does not** (the user's call for this batch):
 * - destroying a key and rotating the master key open a dialog: the first cannot be undone, the second leaves the
 *   backup the operator kept unable to open the new key;
 * - rotating the installation key is a plain button: it finishes before the server answers and changes no backup.
 *
 * **The rotation is read from its own route.** `VaultHealth.rotation` is always `null` in oaf-api today
 * (`vault_health`), so progress comes from `getMasterKeyRotation`, read again every few seconds while rows are left.
 * The bar is drawn only when the starting count is known (a rotation started on this page); after a reload the words
 * say how many are left and nothing pretends to know the total.
 *
 * **A refused destruction says what is missing in words.** `vault.destroy_condition_not_met` carries
 * `details.failing`; oaf-kernel has no text for those words, so this screen writes them (`operator.keys.failing`), and
 * a word it does not know is shown as the server sent it rather than dropped.
 *
 * **The backup is the same round trip as setup step 3**: a sealed download, then the file uploaded again and opened
 * with its passphrase (`sealedBackup.ts`). It is offered wherever the active key has no confirmed backup, and most of
 * all right after a master rotation, when the backup the operator kept no longer opens the active key.
 *
 * Every route here asks for a recent second factor; the session's prompt answers `auth.step_up_required` and the call
 * is sent again (`session.ts`).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, Download, KeyRound, LoaderCircle, RotateCw, TriangleAlert } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge, type BadgeTone } from "../../ds/patterns/Badge";
import { Banner } from "../../ds/patterns/Banner";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { Loading } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/vaultKeys.json";
import { backupBody, saveFile } from "../shared/sealedBackup";
import { OperatorFrame } from "./OperatorFrame";

addCatalogue(words);

type VaultStatus = components["schemas"]["VaultStatus"];
type MasterKey = components["schemas"]["MasterKeyInfo"];
type Rotation = components["schemas"]["RotationProgress"];

export const VAULT_KEY = ["operator", "vault"] as const;
export const ROTATION_KEY = ["operator", "vault", "rotation"] as const;
/** How often the master rotation's progress is read again while rows are left. */
export const ROTATION_POLL_MS = 3000;

/** The refusal words this screen has text for; any other is shown as the server sent it. */
const FAILING = ["zero_rows", "new_backup_confirmed", "retention_elapsed", "grace_elapsed", "new_key_usable"] as const;

const STATE_TONE: Record<MasterKey["state"], BadgeTone> = { active: "ok", retired: "neutral", destroyed: "neutral", pending: "warning" };

export default function VaultKeys() {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const vault = useQuery({
    queryKey: VAULT_KEY,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/operator/vault");
      if (!data) throw error;
      return data;
    },
  });
  const rotation = useQuery({
    queryKey: ROTATION_KEY,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/operator/vault/master-key-rotations/current");
      if (error) throw error;
      return data ?? null;
    },
    refetchInterval: (query) => (query.state.data ? ROTATION_POLL_MS : false),
  });
  /** The row count a rotation started on this page began with: the bar's total. */
  const [startRows, setStartRows] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ kind: "rotate" } | { kind: "destroy"; key: string } | null>(null);
  /** Where focus goes when a dialog closes: the button that opened it. */
  const opener = useRef<HTMLElement | null>(null);

  const running = rotation.data ?? null;
  // A rotation that has just finished: the vault is read again, so the retired key's row and the health say so.
  const isRunning = running !== null;
  const wasRunning = useRef(false);
  useEffect(() => {
    if (wasRunning.current && !isRunning) void queryClient.invalidateQueries({ queryKey: VAULT_KEY, exact: true });
    wasRunning.current = isRunning;
  }, [isRunning, queryClient]);

  const open = (next: NonNullable<typeof asking>) => {
    opener.current = document.activeElement as HTMLElement | null;
    setAsking(next);
  };
  const close = () => {
    setAsking(null);
    requestAnimationFrame(() => opener.current?.focus());
  };

  return (
    <OperatorFrame current="keys">
      <div className="oaf-plate grid gap-stack-sm">
        <h2 className="text-base font-semibold text-fg">{t("operator.keys.title")}</h2>
        <p className="text-sm text-fg-muted">{t("operator.keys.intro")}</p>
      </div>
      {vault.isError && <ApiErrorBanner error={asErrorBody(vault.error)} onRetry={() => void vault.refetch()} />}
      {!vault.isError && !vault.data && <Loading />}
      {vault.data && (
        <Keys
          status={vault.data}
          running={running}
          startRows={startRows}
          notice={notice}
          onNotice={setNotice}
          onRotate={() => open({ kind: "rotate" })}
          onDestroy={(key) => open({ kind: "destroy", key })}
        />
      )}
      {asking?.kind === "rotate" && vault.data && (
        <RotateMasterDialog
          active={vault.data.master_keys.find((k) => k.state === "active")?.key_id ?? ""}
          onClose={close}
          onDone={(progress, key) => {
            setStartRows(progress.rows_left);
            setNotice(t("operator.keys.rotated_master", { key }));
            queryClient.setQueryData(ROTATION_KEY, progress.rows_left > 0 ? progress : null);
            void queryClient.invalidateQueries({ queryKey: VAULT_KEY, exact: true });
            close();
          }}
        />
      )}
      {asking?.kind === "destroy" && vault.data && (
        <DestroyDialog
          keyId={asking.key}
          active={vault.data.master_keys.find((k) => k.state === "active")?.key_id ?? ""}
          onClose={close}
          onDone={() => {
            setNotice(t("operator.keys.destroyed", { key: asking.key }));
            void queryClient.invalidateQueries({ queryKey: VAULT_KEY, exact: true });
            setAsking(null);
            // The row's Destroy button is gone with the key: focus goes to the notice's section heading.
            requestAnimationFrame(() => document.getElementById("vault-master-keys")?.focus());
          }}
        />
      )}
    </OperatorFrame>
  );
}

function Keys({
  status,
  running,
  startRows,
  notice,
  onNotice,
  onRotate,
  onDestroy,
}: {
  status: VaultStatus;
  running: Rotation | null;
  startRows: number | null;
  notice: string | null;
  onNotice: (text: string | null) => void;
  onRotate: () => void;
  onDestroy: (key: string) => void;
}) {
  const t = useT();
  const { i18n } = useTranslation();
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" });
  const day = (iso: string) => date.format(new Date(iso));
  const number = new Intl.NumberFormat(i18n.language);
  const active = status.master_keys.find((k) => k.state === "active");
  const backupMissing = active !== undefined && active.backup_confirmed_at === null;
  // Newest first: the active key on top, then the retired ones, the destroyed at the end (the server lists oldest first).
  const keys = [...status.master_keys].reverse();
  const retiredOld = new Set(status.health.retired_backups_to_destroy);

  return (
    <>
      {notice && (
        <p role="status" data-testid="keys-notice" className="inline-flex items-start gap-inline-xs text-sm text-fg">
          <DrawIcon icon={CircleCheck} className="mt-0.5 size-icon-sm shrink-0 text-success" />
          {notice}
        </p>
      )}
      <section aria-labelledby="vault-health" className="grid gap-stack-sm rounded-lg border border-border bg-surface p-inset-md">
        <h3 id="vault-health" className="text-sm font-semibold text-fg">
          {t("operator.keys.health")}
        </h3>
        <dl className="grid gap-x-inline-lg gap-y-stack-xs text-sm tablet:grid-cols-[max-content_minmax(0,1fr)]">
          <dt className="text-fg-muted">{t("operator.keys.file")}</dt>
          <dd className="mb-stack-xs tablet:mb-0">
            {status.health.key_file_ok ? (
              <Fact icon={<CircleCheck aria-hidden className="size-icon-sm shrink-0 text-success" />}>{t("operator.keys.file_ok")}</Fact>
            ) : (
              <Fact icon={<TriangleAlert aria-hidden className="size-icon-sm shrink-0 text-danger" />}>
                {status.health.missing_key_id ? t("operator.keys.file_missing", { key: status.health.missing_key_id }) : t("operator.keys.file_none")}
              </Fact>
            )}
          </dd>
          <dt className="text-fg-muted">{t("operator.keys.backup")}</dt>
          <dd className="mb-stack-xs tablet:mb-0">
            {active?.backup_confirmed_at ? (
              <Fact icon={<CircleCheck aria-hidden className="size-icon-sm shrink-0 text-success" />}>{t("operator.keys.backup_ok", { date: day(active.backup_confirmed_at) })}</Fact>
            ) : (
              <Fact icon={<TriangleAlert aria-hidden className="size-icon-sm shrink-0 text-warning" />}>{t("operator.keys.backup_no")}</Fact>
            )}
          </dd>
          <dt className="text-fg-muted">{t("operator.keys.rotation")}</dt>
          <dd>
            {running ? (
              <Fact icon={<LoaderCircle aria-hidden className="size-icon-sm shrink-0 text-activity fb-spin" />}>{t("operator.keys.rotation_running", { count: running.rows_left, n: number.format(running.rows_left) })}</Fact>
            ) : (
              <Fact>{t("operator.keys.rotation_none")}</Fact>
            )}
          </dd>
        </dl>
      </section>

      {running && active && (
        <section aria-labelledby="vault-now" className="grid gap-stack-sm rounded-lg border border-border bg-surface p-inset-md">
          <h3 id="vault-now" className="text-sm font-semibold text-fg">
            {t("operator.keys.rotating_title", { key: active.key_id })}
          </h3>
          <p className="text-sm text-fg-muted">{t("operator.keys.rotating_body", { count: running.rows_left, n: number.format(running.rows_left) })}</p>
          {startRows !== null && startRows > 0 && <RowsBar left={running.rows_left} total={startRows} label={t("operator.keys.rotation")} />}
          {backupMissing && <Backup keyId={active.key_id} afterRotation onConfirmed={() => onNotice(t("operator.keys.backup_confirmed", { key: active.key_id }))} />}
        </section>
      )}
      {/* With no rotation running the backup stands alone: one banner, not a card around it. */}
      {!running && backupMissing && active && (
        <Backup keyId={active.key_id} afterRotation={status.master_keys.some((k) => k.state === "retired")} onConfirmed={() => onNotice(t("operator.keys.backup_confirmed", { key: active.key_id }))} />
      )}

      <div className="grid gap-stack-md tablet:grid-cols-2">
        <section aria-labelledby="rotate-master" className="grid content-start gap-stack-sm rounded-lg border border-border bg-surface p-inset-md">
          <h3 id="rotate-master" className="text-sm font-semibold text-fg">
            {t("operator.keys.rotate_master_title")}
          </h3>
          <p className="text-sm text-fg-muted">{t("operator.keys.rotate_master_body")}</p>
          <div>
            <Button variant="secondary" className={WRAP} onClick={onRotate} disabled={!active} disabledReason={running ? t("operator.keys.rotation_wait") : undefined}>
              <RotateCw aria-hidden />
              {t("operator.keys.rotate_master")}
            </Button>
          </div>
        </section>
        <RotateInstallation disabled={!active} onNotice={onNotice} />
      </div>
      <p className="text-xs text-fg-muted">{t("operator.keys.step_up_note")}</p>

      <section aria-labelledby="vault-master-keys" className="grid gap-stack-sm">
        <h3 id="vault-master-keys" tabIndex={-1} className="text-sm font-semibold text-fg outline-none">
          {t("operator.keys.master_keys")}
        </h3>
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
          {keys.map((k) => (
            <li key={k.key_id} data-testid={`master-key-${k.key_id}`} className="flex flex-wrap items-center gap-inline-md p-inset-md">
              <span aria-hidden className="inline-flex size-control-sm shrink-0 items-center justify-center rounded-md bg-surface-active text-fg-muted">
                <KeyRound className="size-icon-sm" />
              </span>
              {/* At least room for a whole key id; the state and Destroy go under it on a phone rather than split it. */}
              <div className="grid min-w-[min(100%,12rem)] flex-1 basis-48 gap-0.5">
                <span className="font-mono text-sm font-medium text-fg [overflow-wrap:anywhere]">{k.key_id}</span>
                <span className="text-xs text-fg-muted">{keyNote(k, retiredOld.has(k.key_id), day, t)}</span>
              </div>
              <span className="ms-auto flex items-center gap-inline-md">
                <Badge tone={STATE_TONE[k.state]}>{t(`operator.keys.state.${k.state}`)}</Badge>
                {k.state === "retired" && (
                  <Button variant="secondary" size="sm" aria-label={t("operator.keys.destroy_label", { key: k.key_id })} onClick={() => onDestroy(k.key_id)}>
                    {t("operator.keys.destroy")}
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

/** Long labels wrap inside the button rather than push the page wider at 200 % text. */
const WRAP = "h-auto min-h-control-md max-w-full whitespace-normal py-2 text-start";

function Fact({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-start gap-inline-xs text-fg [overflow-wrap:anywhere]">
      {icon && <span className="mt-0.5 inline-flex">{icon}</span>}
      <span>{children}</span>
    </span>
  );
}

function keyNote(k: MasterKey, pastRetention: boolean, day: (iso: string) => string, t: ReturnType<typeof useT>): string {
  switch (k.state) {
    case "active":
      return k.backup_confirmed_at ? t("operator.keys.backed_up", { date: day(k.backup_confirmed_at) }) : t("operator.keys.not_backed_up");
    case "retired":
      if (!k.retired_at) return t("operator.keys.state.retired");
      return pastRetention ? t("operator.keys.retired_old", { date: day(k.retired_at) }) : t("operator.keys.retired_on", { date: day(k.retired_at) });
    case "destroyed":
      return t("operator.keys.destroyed_note");
    case "pending":
      return t("operator.keys.pending_note");
  }
}

/** How much of the re-encryption is done, when its starting count is known. */
function RowsBar({ left, total, label }: { left: number; total: number; label: string }) {
  const done = Math.min(total, Math.max(0, total - left));
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} className="h-1.5 w-full overflow-hidden rounded-full bg-surface-active">
      <div className="h-full rounded-full bg-accent transition-[width] duration-base motion-reduce:transition-none" style={{ width: `${(done / total) * 100}%` }} />
    </div>
  );
}

/** Rotate the installation key: no dialog, it finishes before the server answers and changes no backup. */
function RotateInstallation({ disabled, onNotice }: { disabled: boolean; onNotice: (text: string | null) => void }) {
  const t = useT();
  const client = useApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const rotate = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    onNotice(null);
    try {
      const { data, error: refused } = await client.POST("/v1/operator/vault/installation-key-rotations");
      if (!data) throw refused;
      onNotice(t("operator.keys.rotated_installation"));
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-labelledby="rotate-installation" className="grid content-start gap-stack-sm rounded-lg border border-border bg-surface p-inset-md">
      <h3 id="rotate-installation" className="text-sm font-semibold text-fg">
        {t("operator.keys.rotate_installation_title")}
      </h3>
      <p className="text-sm text-fg-muted">{t("operator.keys.rotate_installation_body")}</p>
      {error && <ApiErrorMessage error={error} />}
      <div>
        <Button variant="secondary" className={WRAP} busy={busy} busyLabel={t("ds.busy.saving")} disabled={disabled} onClick={() => void rotate()}>
          <RotateCw aria-hidden />
          {t("operator.keys.rotate_installation")}
        </Button>
      </div>
    </section>
  );
}

/** The confirmation before a master rotation: it leaves the kept backup unable to open the new key. */
function RotateMasterDialog({ active, onClose, onDone }: { active: string; onClose: () => void; onDone: (progress: Rotation, newKey: string) => void }) {
  const t = useT();
  const client = useApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const rotate = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/operator/vault/master-key-rotations");
      if (!data) throw refused;
      // The answer carries no key id: the vault says which key is active now.
      const { data: after } = await client.GET("/v1/operator/vault");
      const now = after?.master_keys.find((k) => k.state === "active")?.key_id ?? "";
      onDone(data, now);
    } catch (thrown) {
      setError(asErrorBody(thrown));
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && !busy && onClose()}>
      <DialogContent closable={!busy}>
        <DialogTitle>{t("operator.keys.rotate_question")}</DialogTitle>
        <DialogDescription>{t("operator.keys.rotate_question_body", { key: active })}</DialogDescription>
        {error && <ApiErrorMessage error={error} />}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t("operator.keys.cancel")}
          </Button>
          <Button onClick={() => void rotate()} busy={busy} busyLabel={t("ds.busy.saving")}>
            {t("operator.keys.rotate_go")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The confirmation before destroying a retired key. A refusal stays in the same dialog and says what is missing;
 * the only way on from there is OK, since trying again cannot succeed until something else changes.
 */
function DestroyDialog({ keyId, active, onClose, onDone }: { keyId: string; active: string; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const client = useApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [failing, setFailing] = useState<string[] | null>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  const destroy = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/operator/vault/master-keys/{key_id}/destruction", { params: { path: { key_id: keyId } } });
      if (!data) throw refused;
      onDone();
    } catch (thrown) {
      const body = asErrorBody(thrown);
      const words = refusalWords(body);
      if (words) {
        setFailing(words);
        requestAnimationFrame(() => okRef.current?.focus());
      } else setError(body);
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && !busy && onClose()}>
      <DialogContent closable={!busy}>
        <DialogTitle>{t("operator.keys.destroy_question", { key: keyId })}</DialogTitle>
        <DialogDescription>{t("operator.keys.destroy_body")}</DialogDescription>
        {failing && (
          <div role="alert" data-tone="danger" data-testid="destroy-refused" className="oaf-notice grid gap-stack-xs rounded-lg border border-transparent bg-danger-bg p-inset-md text-sm text-fg">
            <p className="inline-flex items-start gap-inline-xs font-semibold">
              <TriangleAlert aria-hidden className="mt-0.5 size-icon-sm shrink-0 text-danger" />
              {t("operator.keys.refused_title")}
            </p>
            <p>{t("operator.keys.refused_list")}</p>
            <ul className="grid list-disc gap-stack-xs ps-inline-lg">
              {failing.map((w) => (
                <li key={w}>{(FAILING as readonly string[]).includes(w) ? t(`operator.keys.failing.${w}`, { key: active }) : w}</li>
              ))}
            </ul>
          </div>
        )}
        {error && <ApiErrorMessage error={error} />}
        <DialogFooter>
          {failing ? (
            <Button ref={okRef} onClick={onClose}>
              {t("operator.keys.refused_ok")}
            </Button>
          ) : (
            <>
              <Button variant="secondary" onClick={onClose} disabled={busy}>
                {t("operator.keys.cancel")}
              </Button>
              <Button variant="danger" onClick={() => void destroy()} busy={busy} busyLabel={t("ds.busy.deleting")}>
                {t("operator.keys.destroy_go")}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** `details.failing` of a `vault.destroy_condition_not_met`, or `null` for any other answer. */
export function refusalWords(body: ApiErrorBody): string[] | null {
  if (body.error.code !== "vault.destroy_condition_not_met") return null;
  const failing = (body.error.details as { failing?: unknown } | undefined)?.failing;
  if (!Array.isArray(failing)) return [];
  return failing.filter((w): w is string => typeof w === "string");
}

/**
 * The active key's backup, in place: a passphrase, the sealed download, then that file chosen again and opened by
 * the server. The passphrase lives only in this component's state and is cleared once the backup is confirmed.
 */
function Backup({ keyId, afterRotation, onConfirmed }: { keyId: string; afterRotation: boolean; onConfirmed: () => void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [downloaded, setDownloaded] = useState(false);
  const [acting, setActing] = useState<"download" | "confirm" | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const download = async () => {
    setActing("download");
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/operator/vault/master-keys/{key_id}/sealed-backup", {
        params: { path: { key_id: keyId } },
        body: { passphrase },
        parseAs: "blob",
      });
      if (!data) throw refused;
      saveFile(data, `${keyId}.sealed`);
      setDownloaded(true);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setActing(null);
    }
  };
  const confirm = async (file: File) => {
    setActing("confirm");
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/operator/vault/backup-confirmation", {
        body: { sealed: "", passphrase },
        bodySerializer: () => backupBody(file, passphrase),
      });
      if (!data) throw refused;
      // Opened: the passphrase has done its job. The page's notice says so, since this group leaves with the
      // missing backup once the vault is read again.
      setPassphrase("");
      onConfirmed();
      void queryClient.invalidateQueries({ queryKey: VAULT_KEY, exact: true });
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setActing(null);
    }
  };

  return (
    <Banner
      tone="warning"
      note
      title={afterRotation ? t("operator.keys.backup_now", { key: keyId }) : t("operator.keys.backup_first", { key: keyId })}
      data-testid="backup-needed"
      actions={
        !open && (
          <Button className={WRAP} onClick={() => setOpen(true)}>
            {afterRotation ? t("operator.keys.backup_new") : t("operator.keys.backup_open")}
          </Button>
        )
      }
    >
      {open && (
        <div className="grid gap-stack-sm">
          <Form
            onSubmit={(e) => {
              e.preventDefault();
              if (!acting && passphrase) void download();
            }}
          >
            <Field label={t("operator.keys.backup_passphrase")} description={t("operator.keys.backup_passphrase_hint")}>
              {(p) => <Input {...p} autoFocus type="password" autoComplete="new-password" spellCheck={false} value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />}
            </Field>
            <div className="flex flex-wrap gap-inline-sm">
              <Button type="submit" className={WRAP} busy={acting === "download"} busyLabel={t("ds.busy.exporting")} disabled={acting === "confirm" || !passphrase}>
                <Download aria-hidden />
                {t("operator.keys.backup_download")}
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={acting !== null}
                onClick={() => {
                  setOpen(false);
                  setPassphrase("");
                  setDownloaded(false);
                  setError(null);
                }}
              >
                {t("operator.keys.backup_cancel")}
              </Button>
            </div>
          </Form>
          {downloaded && <p className="text-sm text-fg">{t("operator.keys.backup_downloaded", { file: `${keyId}.sealed` })}</p>}
          <Field label={t("operator.keys.backup_upload")} description={t("operator.keys.backup_upload_hint")}>
            {(p) => (
              <Input
                {...p}
                type="file"
                disabled={acting !== null || !passphrase || !downloaded}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void confirm(file);
                }}
              />
            )}
          </Field>
          <p role="status" className="m-0 inline-flex items-center gap-inline-xs text-sm font-medium text-activity">
            {acting === "confirm" && (
              <>
                <LoaderCircle aria-hidden className="size-icon-sm shrink-0 fb-spin" />
                {t("operator.keys.backup_checking")}
              </>
            )}
          </p>
          {error && <ApiErrorMessage error={error} />}
        </div>
      )}
    </Banner>
  );
}
