// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Step 3: the installation's master key, and a backup of it the operator has proved they can open.
 *
 * **The warning is the screen.** A lost master key and a lost backup mean every stored secret is
 * gone — every provider key, every connection, every stored file — and nothing in the platform can
 * bring any of it back. That is said in plain words before the download button, not after it and
 * not in a tooltip, because it is the one thing the person has to understand to do this step
 * properly (M17 step 3, design 6.3).
 *
 * **Confirming is a round trip, not a checkbox.** The step completes only when the sealed file has
 * been uploaded again and opened with its passphrase (`confirmMasterKeyBackup`), which is the only
 * evidence that the backup is one somebody can actually restore from. A file that cannot be opened
 * is not a backup, and a tick-box saying "I saved it" proves nothing about the file on disk.
 *
 * **The key is created at most once.** The vault is read first and `createMasterKey` is called only
 * when this install has none, so a reload in the middle of this step does not mint a second key —
 * and if one is created between the read and the call, `setup.master_key_exists` is shown rather
 * than hidden.
 *
 * **A confirmed backup records the step.** The server can hold a confirmed backup while step 3 is
 * still pending — a reload or a restart between the confirmation and `completeSetupStep(3)`, or that
 * call refused in this session. This screen is only drawn while step 3 is pending, so when the vault
 * says the backup is confirmed it records the step itself, and if that is refused it offers one
 * button that tries again. It never says "done": the wizard moves on when the server says so.
 *
 * **The passphrase is held longer than one request, deliberately.** The upload must be opened with
 * the passphrase the download was sealed with, so it stays in this component's state from the
 * download to the confirmation. It is cleared once the backup is confirmed and goes with the
 * component when the step is left; it is never seeded, stored or read back from the server.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { CircleCheck, Download, LoaderCircle, TriangleAlert } from "lucide-react";
import { useApi } from "../../api/react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Field, Form, Label } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Banner } from "../../ds/patterns/Banner";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { Loading } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { useCompleteStep } from "./setup";

export default function MasterKeyStep() {
  const t = useT();
  const client = useApi();
  const completeStep = useCompleteStep();
  const [keyId, setKeyId] = useState<string | null>(null);
  /** Whether the **server** holds a confirmed backup for this key — from the vault, or from a confirmation it just answered. */
  const [confirmed, setConfirmed] = useState(false);
  /** Never seeded and never read back from the server: only somebody typing puts a value here. */
  const [passphrase, setPassphrase] = useState("");
  const [downloaded, setDownloaded] = useState(false);
  /** The field was edited after the download, so the file on disk is sealed with something else. */
  const [changedSinceDownload, setChangedSinceDownload] = useState(false);
  /** Recording step 3 after a confirmed backup was refused; the button below tries again. */
  const [recordFailed, setRecordFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Which action `busy` belongs to: its own control says so, the others wait. */
  const [acting, setActing] = useState<"download" | "confirm" | "record" | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const prepared = useRef(false);

  useEffect(() => {
    if (prepared.current) return;
    prepared.current = true;
    void (async () => {
      try {
        const { data: vault, error: vaultRefused } = await client.GET("/v1/operator/vault");
        if (!vault) throw vaultRefused;
        const active = vault.master_keys.find((k) => k.state === "active" || k.state === "pending");
        if (active) {
          setKeyId(active.key_id);
          setConfirmed(active.backup_confirmed_at !== null);
          return;
        }
        const { data, error: refused } = await client.POST("/v1/setup/master-key");
        if (!data) throw refused;
        setKeyId(data.key_id);
        setConfirmed(data.backup_confirmed);
      } catch (thrown) {
        setError(asErrorBody(thrown));
      }
    })();
  }, [client]);

  const record = useCallback(async () => {
    setBusy(true);
    setActing("record");
    setError(null);
    setRecordFailed(false);
    try {
      await completeStep(3, "done");
    } catch (thrown) {
      setError(asErrorBody(thrown));
      setRecordFailed(true);
    } finally {
      setBusy(false);
    }
  }, [completeStep]);

  // A backup the server already holds as confirmed, met on arrival (the reload case): record the
  // step once rather than ask for a second upload nothing on the page would explain.
  const recordedOnArrival = useRef(false);
  useEffect(() => {
    if (!confirmed || recordedOnArrival.current) return;
    recordedOnArrival.current = true;
    void record();
  }, [confirmed, record]);

  const download = async () => {
    setBusy(true);
    setActing("download");
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/operator/vault/master-keys/{key_id}/sealed-backup", {
        params: { path: { key_id: keyId! } },
        body: { passphrase },
        // The sealed file is bytes, not JSON. Asking for a blob is also what keeps it out of any
        // code path that might log or stringify a response body.
        parseAs: "blob",
      });
      if (!data) throw refused;
      saveFile(data, `${keyId!}.sealed`);
      setDownloaded(true);
      setChangedSinceDownload(false);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (file: File) => {
    setBusy(true);
    setActing("confirm");
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/operator/vault/backup-confirmation", {
        body: { sealed: "", passphrase },
        bodySerializer: () => backupBody(file, passphrase),
      });
      if (!data) throw refused;
      // Opened, so the passphrase has done its job: it does not stay in a field any longer. The
      // step is recorded by the effect above, as it is for a backup confirmed before a reload.
      setPassphrase("");
      setConfirmed(true);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h2 className="text-lg font-semibold">{t("setup.master_key.title")}</h2>
      {keyId !== null && <p className="text-sm text-fg-muted">{t("setup.master_key.body")}</p>}
      {/* The part nobody expects, before the button that acts on it. */}
      {/* A warning, not a failure: the warning tone's stripe, triangle (tilts once) and tint, kept a
          note (read in place, not announced). */}
      <div role="note" data-tone="warning" className="oaf-notice flex items-start gap-inline-sm rounded-lg border border-warning-border bg-warning-bg p-inset-md text-ui text-fg">
        <TriangleAlert aria-hidden className="fb-tilt-once mt-0.5 size-icon-sm shrink-0 text-warning" />
        <p>{t("setup.master_key.warning")}</p>
      </div>
      {error && <ApiErrorMessage error={error} nextStep="setup" />}
      {keyId === null ? (
        !error && <Loading />
      ) : (
        <>
          <div className="grid gap-stack-sm">
            <Label>{t("setup.master_key.key_id")}</Label>
            <p className="font-mono text-sm text-fg">{keyId}</p>
          </div>
          <Form
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy && passphrase) void download();
            }}
          >
            <Field label={t("setup.master_key.passphrase")} description={t("setup.master_key.passphrase_hint")}>
              {(p) => (
                <Input
                  {...p}
                  type="password"
                  autoComplete="new-password"
                  spellCheck={false}
                  value={passphrase}
                  onChange={(e) => {
                    setPassphrase(e.target.value);
                    if (downloaded) setChangedSinceDownload(true);
                  }}
                />
              )}
            </Field>
            <Button type="submit" busy={busy && acting === "download"} busyLabel={t("ds.busy.exporting")} disabled={(busy && acting !== "download") || !passphrase}>
              <Download aria-hidden />
              {t("setup.master_key.download")}
            </Button>
          </Form>
          {downloaded && <p className="text-sm text-fg-muted">{t("setup.master_key.downloaded", { file: `${keyId}.sealed` })}</p>}
          {downloaded && changedSinceDownload && <Banner tone="warning" title={t("setup.master_key.passphrase_changed")} data-testid="passphrase-changed" />}
          <Field label={t("setup.master_key.upload")} description={t("setup.master_key.upload_hint")}>
            {(p) => (
              <Input
                {...p}
                type="file"
                disabled={busy || confirmed || !passphrase}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  // The input is cleared either way, so picking the same file again re-fires.
                  e.target.value = "";
                  if (file) void confirm(file);
                }}
              />
            )}
          </Field>
          {/* The server is opening the uploaded backup: the activity spinner and its word, a polite status. */}
          <p role="status" className="m-0 inline-flex items-center gap-inline-xs text-sm font-medium text-activity">
            {busy && acting === "confirm" && (
              <>
                <LoaderCircle aria-hidden className="size-icon-sm shrink-0 fb-spin" />
                {t("ds.busy.checking")}
              </>
            )}
          </p>
          {/* Opened: the success look, its check drawn once. */}
          {confirmed && (
            <p role="status" data-testid="backup-confirmed" className="inline-flex items-start gap-inline-xs text-sm text-fg">
              <DrawIcon icon={CircleCheck} className="mt-0.5 size-icon-sm shrink-0 text-success" />
              {t("setup.master_key.confirmed")}
            </p>
          )}
          {confirmed && recordFailed && (
            <Button className="w-fit" busy={busy && acting === "record"} busyLabel={t("ds.busy.saving")} onClick={() => void record()}>
              {t("setup.master_key.continue")}
            </Button>
          )}
        </>
      )}
    </>
  );
}

/**
 * `confirmMasterKeyBackup`'s body: the sealed file as a **file part**, and the passphrase beside it.
 *
 * Multipart, because the sealed backup is an upload. `openapi-fetch` passes a `FormData` through
 * untouched and leaves `Content-Type` unset, so the browser writes the boundary. The published
 * document describes this body as `application/x-www-form-urlencoded`, which cannot carry a file;
 * the service declares `sealed: UploadFile` under `Form()` and so parses multipart (oaf-api
 * `m03_vault/routes.py`). What goes on the wire is what the service accepts.
 *
 * Its own function so the shape can be asserted directly: a `Blob` or a `File` put into a
 * `FormData` **does not survive serialisation under jsdom** — every file part comes out empty, with
 * the filename replaced by `blob` — so the bytes reaching the server are a claim only a real
 * browser can settle (`e2e/setup.spec.ts`). The names and the file this builds are settled here.
 */
export function backupBody(file: File, passphrase: string): FormData {
  const form = new FormData();
  form.set("sealed", file, file.name);
  form.set("passphrase", passphrase);
  return form;
}

/**
 * Hands the sealed bytes to the browser as a download.
 *
 * An object URL rather than a data URL so the bytes are never put in the address bar. Revoked a
 * moment after the click rather than in the same tick, which some browsers have answered by
 * aborting the download; the page still does not hold the bytes alive for longer than that.
 */
function saveFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
