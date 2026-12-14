// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Workspace settings (M02 section 2): what this workspace is (Settings → General), and its deletion
 * (Settings → Delete workspace). The page and its other sections are `Settings.tsx`.
 *
 * **The name is shown and not editable.** The published document has no `updateCurrentTenant`, so
 * there is no operation a rename could call; a field with nothing behind it is worse than none, and
 * a line says why instead. It becomes editable in the task that lands that operation.
 *
 * **Deletion says what the grace does not undo.** The thirty days undo the deletion; they do not
 * bring back the connection keys or the stored files, which M3 destroys in the same transaction
 * (M02 open question 10). That sentence is on the screen before the button is reached and again in
 * the confirmation, because it is the part nobody expects.
 *
 * **The typed name is sent, not compared here.** A62 trims the surrounding whitespace and then
 * compares exactly, case included, and answers `tenant.confirmation_mismatch`. Deciding it in the
 * browser would be a second, drifting copy of that rule, and an empty box is the only thing this
 * screen refuses on its own — there is nothing to send.
 *
 * Undoing a deletion is not offered here: `restoreCurrentTenant` needs the restore session an owner
 * signs in through, which is the sign-in screen's path and not this one's.
 */
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { TENANT_KEY, useApi, useCurrentTenant, type CurrentTenant } from "../../api/react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form, Label } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";

/** M02's grace, named so the screen and the confirmation cannot drift apart. */
const GRACE_DAYS = 30;

/** Settings → General: what this workspace is. */
export function About() {
  const t = useT();
  const tenant = useCurrentTenant();
  return (
    <section className="grid gap-4 rounded-lg border border-border bg-surface p-4" aria-labelledby="workspace-about">
      <h2 id="workspace-about" className="text-base font-semibold text-fg">
        {t("settings.workspace.about")}
      </h2>
      <ReadOnly label={t("settings.workspace.name")} value={tenant.name} description={t("settings.workspace.name_fixed")} />
      <ReadOnly label={t("settings.workspace.id")} value={tenant.id} mono />
      <div className="grid gap-1.5">
        <Label>{t("settings.workspace.state")}</Label>
        <Badge tone={tenant.state === "active" ? "ok" : "neutral"}>{t(`settings.workspace.state_${tenant.state}`)}</Badge>
        {tenant.state === "suspended" && <p className="text-sm text-fg-muted">{t("settings.workspace.suspended_body")}</p>}
      </div>
      <ReadOnly label={t("settings.workspace.kind")} value={t(`settings.workspace.kind_${tenant.kind}`)} />
      {tenant.is_publisher && <p className="text-sm text-fg-muted">{t("settings.workspace.publisher")}</p>}
    </section>
  );
}

/**
 * Settings → Delete workspace, for whoever holds `tenancy.delete` (the section is not offered to
 * anybody else). Once deleted, the settings page shows `Deleted` instead, which closes the dialog.
 */
export function DangerZone() {
  const t = useT();
  const tenant = useCurrentTenant();
  const [confirming, setConfirming] = useState(false);
  return (
    <section className="grid gap-3 rounded-lg border border-danger bg-surface p-4" aria-labelledby="workspace-danger">
      <h2 id="workspace-danger" className="text-base font-semibold text-danger">
        {t("settings.workspace.danger_title")}
      </h2>
      <p className="text-sm text-fg-muted">{t("settings.workspace.danger_body", { days: GRACE_DAYS })}</p>
      <p className="text-sm text-fg">{t("settings.workspace.danger_permanent")}</p>
      <Button variant="danger" className="w-fit" onClick={() => setConfirming(true)}>
        {t("settings.workspace.delete")}
      </Button>
      {confirming && <ConfirmDeletion tenant={tenant} onClose={() => setConfirming(false)} />}
    </section>
  );
}

function ReadOnly({ label, value, description, mono }: { label: string; value: string; description?: string; mono?: boolean }) {
  return (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <p className={mono ? "font-mono text-sm break-all text-fg" : "text-sm text-fg"}>{value}</p>
      {description && <p className="text-sm text-fg-muted">{description}</p>}
    </div>
  );
}

export function Deleted({ tenant }: { tenant: CurrentTenant }) {
  const t = useT();
  const { i18n } = useTranslation();
  const purgeAfter = tenant.purge_after;
  const date = purgeAfter ? new Intl.DateTimeFormat(i18n.language, { dateStyle: "long" }).format(new Date(purgeAfter)) : "";
  return (
    <Page className="max-w-content">
      <PageHeader title={t("settings.workspace.deleted_title")} />
      <section className="grid gap-3 rounded-lg border border-danger bg-surface p-4">
        <p className="text-sm text-fg">{t("settings.workspace.deleted_body", { date })}</p>
        <p className="text-sm text-fg-muted">{t("settings.workspace.danger_permanent")}</p>
      </section>
    </Page>
  );
}

function ConfirmDeletion({ tenant, onClose }: { tenant: CurrentTenant; onClose(): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/tenant/deletion", { body: { confirm_name: typed } });
      if (!data) throw refused;
      // The answer is the workspace's new state: showing it is what closes this dialog.
      queryClient.setQueryData(TENANT_KEY, data);
      onClose();
    } catch (thrown) {
      // The dialog stays, with what was typed, so a near miss costs a correction.
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent>
        <DialogTitle>{t("settings.workspace.confirm_title", { name: tenant.name })}</DialogTitle>
        <DialogDescription>{t("settings.workspace.confirm_body", { days: GRACE_DAYS })}</DialogDescription>
        <p className="text-sm text-fg">{t("settings.workspace.danger_permanent")}</p>
        {error && <ApiErrorMessage error={error} />}
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            if (typed.trim() && !busy) void remove();
          }}
        >
          <Field label={t("settings.workspace.confirm_label")}>
            {(p) => <Input {...p} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoFocus />}
          </Field>
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {t("ds.cancel")}
            </Button>
            {/* Empty is the only thing refused here; whether the name matches is A62's to answer. */}
            <Button type="submit" variant="danger" disabled={busy || typed.trim() === ""}>
              {t("settings.workspace.confirm_submit")}
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
