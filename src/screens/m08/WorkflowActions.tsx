// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A workflow's lifecycle actions**, each asked in a dialog that shows a refusal by its key and stays
 * open until it succeeds or is closed:
 *
 * - **Unpublish** (`stopWorkflow`, OpenAgenticFramework#597, as agents have it): the workflow is a
 *   draft again and its triggers go off; running runs finish unless the person also asks to cancel
 *   them. Its versions are kept.
 * - **Copy** (`copyWorkflow`): a new draft of this person's, from the draft or the published version,
 *   opened at once; the original is untouched.
 * - **Delete** (`deleteWorkflow`): refused with `workflow.referenced` while published work pins one of
 *   its versions; the dialog then lists what does.
 *
 * Publish (with the failing-tests override) is the tests panel's.
 */
import { useQueryClient } from "@tanstack/react-query";
import { CircleStop, Copy, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/workflowChange.json";
import { navigate } from "../../shell/router";
import type { Workflow } from "./workflows";

// The words for changing a published workflow (#597) load with the editor, not the first page.
addCatalogue(words);

type Referrer = { kind: string; id: string; version: number };

function referrersOf(error: ApiErrorBody | null): Referrer[] {
  const list = error?.error.code === "workflow.referenced" ? error.error.details?.referrers : undefined;
  return Array.isArray(list) ? (list as Referrer[]) : [];
}

function ActionDialog(props: {
  trigger(open: () => void): ReactNode;
  title: string;
  description: string;
  confirm: string;
  danger?: boolean;
  disabled?: boolean;
  onConfirm(): Promise<ApiErrorBody | null>;
  onOpen?(): void;
  children?: ReactNode;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const referrers = referrersOf(error);
  return (
    <>
      {props.trigger(() => {
        setError(null);
        props.onOpen?.();
        setOpen(true);
      })}
      {open && (
        <Dialog open onOpenChange={(isOpen) => !isOpen && !busy && setOpen(false)}>
          <DialogContent>
            <DialogTitle>{props.title}</DialogTitle>
            <DialogDescription>{props.description}</DialogDescription>
            {props.children}
            {error && <ApiErrorMessage error={error} />}
            {referrers.length > 0 && (
              <ul aria-label={t("workflows.actions.referrers")} className="grid gap-1 text-sm">
                {referrers.map((r) => (
                  <li key={`${r.kind}:${r.id}:${r.version}`}>{t("workflows.actions.referrer", { kind: r.kind, id: r.id, version: r.version })}</li>
                ))}
              </ul>
            )}
            <DialogFooter>
              <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
                {t("ds.cancel")}
              </Button>
              <Button
                variant={props.danger ? "danger" : "primary"}
                disabled={busy || props.disabled}
                onClick={async () => {
                  setBusy(true);
                  setError(null);
                  const refused = await props.onConfirm();
                  setBusy(false);
                  if (refused) setError(refused);
                  else setOpen(false);
                }}
              >
                {props.confirm}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

export function StopWorkflow({ workflow, onStopped }: { workflow: Workflow; onStopped(): Promise<void> }) {
  const t = useT();
  const client = useApi();
  const [cancelRunning, setCancelRunning] = useState(false);
  return (
    <ActionDialog
      trigger={(open) => (
        <Button variant="secondary" onClick={open}>
          <CircleStop aria-hidden />
          {t("workflows.actions.stop")}
        </Button>
      )}
      onOpen={() => setCancelRunning(false)}
      title={t("workflows.actions.stop_title", { name: workflow.name })}
      description={t("workflows.actions.stop_body")}
      confirm={t("workflows.actions.stop")}
      onConfirm={async () => {
        const { data, error } = await client.POST("/v1/workflows/{workflow_id}/stop", {
          params: { path: { workflow_id: workflow.id } },
          body: { cancel_running: cancelRunning },
        });
        if (!data) return asErrorBody(error);
        await onStopped();
        return null;
      }}
    >
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4 accent-accent" checked={cancelRunning} onChange={(e) => setCancelRunning(e.target.checked)} />
        {t("workflows.actions.stop_cancel_running")}
      </label>
    </ActionDialog>
  );
}

export function CopyWorkflow({ workflow }: { workflow: Workflow }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  return (
    <ActionDialog
      trigger={(open) => (
        <Button variant="secondary" onClick={open}>
          <Copy aria-hidden />
          {t("workflows.actions.copy")}
        </Button>
      )}
      onOpen={() => setName(t("workflows.actions.copy_default_name", { name: workflow.name }))}
      title={t("workflows.actions.copy_title")}
      description={t("workflows.actions.copy_body")}
      confirm={t("workflows.actions.copy")}
      disabled={name.trim() === ""}
      onConfirm={async () => {
        const { data, error } = await client.POST("/v1/workflows/{workflow_id}/copy", {
          params: { path: { workflow_id: workflow.id } },
          body: { name: name.trim().slice(0, 120) },
        });
        if (!data) return asErrorBody(error);
        void queryClient.invalidateQueries({ queryKey: ["workflows"] });
        navigate(`/workflows/${encodeURIComponent(data.id)}`);
        return null;
      }}
    >
      <Field label={t("workflows.actions.copy_name")}>{(p) => <Input {...p} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />}</Field>
    </ActionDialog>
  );
}

export function DeleteWorkflow({ workflow }: { workflow: Workflow }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  return (
    <ActionDialog
      trigger={(open) => (
        <Button variant="ghost" onClick={open}>
          <Trash2 aria-hidden />
          {t("workflows.actions.delete")}
        </Button>
      )}
      danger
      title={t("workflows.actions.delete_title", { name: workflow.name })}
      description={t("workflows.actions.delete_body")}
      confirm={t("workflows.actions.delete")}
      onConfirm={async () => {
        const { response, error } = await client.DELETE("/v1/workflows/{workflow_id}", { params: { path: { workflow_id: workflow.id } } });
        if (response.status !== 204) return asErrorBody(error);
        void queryClient.invalidateQueries({ queryKey: ["workflows"] });
        navigate("/workflows");
        return null;
      }}
    />
  );
}
