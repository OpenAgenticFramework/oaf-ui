// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Operator console → Run limits** (oaf-ui#10, Gaps ruling G37; M09 `setDefaultRunCap`,
 * `setWorkspaceRunCap`): how many runs each workspace may have going at once — the installation
 * default, and one workspace's own limit or its return to the default (`{cap: null}`).
 *
 * **Nothing here reads the limits in force.** The published document has no read for either cap,
 * so the page cannot show the current values and says so, rather than showing a number it made up.
 * What it shows is what the service confirmed for each change made while it is open.
 *
 * **Every change is confirmed first and the range is the service's.** 1 to 1,000 is refused as
 * `run_settings.cap_out_of_range` (an unknown workspace as `tenant.not_found`), shown by its key
 * inside the dialog, which stays open until closed. Only text that is not a whole number is held
 * back here: there is nothing to send.
 *
 * The workspaces to choose from are `listWorkspacesForOperator`, every page, deleted ones left out
 * (they run nothing).
 */
import { CircleCheck } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { walkPages } from "../../api/paging";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form, Label } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { OperatorFrame } from "./OperatorFrame";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import operatorScreenWords from "../../i18n/lazy/operatorScreen.json";
import { wholeNumber } from "../settings/RunSettings";

addCatalogue(operatorScreenWords);

type WorkspaceSummary = components["schemas"]["WorkspaceSummary"];

/** `listWorkspacesForOperator` takes 1..200 a page. */
const WORKSPACES_PAGE = 200;

/** What a confirmed change is about to send, so the dialog says exactly that. */
type Change = { target: "default"; cap: number } | { target: "workspace"; workspace: WorkspaceSummary; cap: number | null };

export default function RunCap() {
  const t = useT();
  const [change, setChange] = useState<Change | null>(null);
  const [notice, setNotice] = useState<{ section: "default" | "workspace"; text: string } | null>(null);

  return (
    <OperatorFrame current="run_limits">
      <p className="text-sm text-fg-muted">{t("operator.run_cap.intro")}</p>
      <p className="text-sm text-fg-muted">{t("operator.run_cap.not_readable")}</p>
      <DefaultCap onChange={setChange} notice={notice?.section === "default" ? notice.text : null} />
      <WorkspaceCap onChange={setChange} notice={notice?.section === "workspace" ? notice.text : null} />
      {change && (
        <ConfirmChange
          change={change}
          onClose={() => setChange(null)}
          onDone={(text) => {
            setNotice({ section: change.target, text });
            setChange(null);
          }}
        />
      )}
    </OperatorFrame>
  );
}

function DefaultCap({ onChange, notice }: { onChange(change: Change): void; notice: string | null }) {
  const t = useT();
  const [typed, setTyped] = useState("");
  const cap = wholeNumber(typed);
  return (
    <section className="grid gap-3 rounded-lg border border-border bg-surface p-4" aria-labelledby="run-cap-default">
      <h2 id="run-cap-default" className="text-base font-semibold">
        {t("operator.run_cap.default_title")}
      </h2>
      <p className="text-sm text-fg-muted">{t("operator.run_cap.default_body")}</p>
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (cap !== null) onChange({ target: "default", cap });
        }}
      >
        <Field label={t("operator.run_cap.cap_label")} description={t("operator.run_cap.cap_help")}>
          {(p) => <Input {...p} className="w-32" inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value)} />}
        </Field>
        {notice && (
          <p role="status" className="inline-flex items-center gap-inline-xs text-sm text-success">
            <DrawIcon icon={CircleCheck} className="size-icon-sm shrink-0" />
            {notice}
          </p>
        )}
        <Button type="submit" className="w-fit" disabled={cap === null}>
          {t("operator.run_cap.save_default")}
        </Button>
      </Form>
    </section>
  );
}

function WorkspaceCap({ onChange, notice }: { onChange(change: Change): void; notice: string | null }) {
  const t = useT();
  const client = useApi();
  const workspaces = useQuery({
    queryKey: ["operator", "workspaces"],
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/operator/workspaces", { params: { query: { limit: WORKSPACES_PAGE, cursor } } });
        if (!data) throw error;
        return data;
      }),
  });
  // "" until one is chosen (Radix shows the placeholder for it): a select that starts uncontrolled
  // and turns controlled on the first choice is one React warns about.
  const [workspaceId, setWorkspaceId] = useState("");
  const [typed, setTyped] = useState("");
  const cap = wholeNumber(typed);
  const choices = (workspaces.data ?? []).filter((w) => w.state !== "deleted");
  const workspace = choices.find((w) => w.id === workspaceId);

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-surface p-4" aria-labelledby="run-cap-workspace">
      <h2 id="run-cap-workspace" className="text-base font-semibold">
        {t("operator.run_cap.workspace_title")}
      </h2>
      <p className="text-sm text-fg-muted">{t("operator.run_cap.workspace_body")}</p>
      {workspaces.isError && <ApiErrorMessage error={asErrorBody(workspaces.error)} />}
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (workspace && cap !== null) onChange({ target: "workspace", workspace, cap });
        }}
      >
        <div className="grid gap-stack-sm">
          <Label id="run-cap-workspace-label">{t("operator.run_cap.workspace_label")}</Label>
          <Select value={workspaceId} onValueChange={setWorkspaceId} disabled={!workspaces.data}>
            <SelectTrigger aria-labelledby="run-cap-workspace-label" className="w-full sm:w-80">
              <SelectValue placeholder={t("operator.run_cap.workspace_pick")} />
            </SelectTrigger>
            <SelectContent>
              {choices.map((w) => (
                <SelectItem key={w.id} value={w.id}>
                  {w.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Field label={t("operator.run_cap.cap_label")} description={t("operator.run_cap.cap_help")}>
          {(p) => <Input {...p} className="w-32" inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value)} />}
        </Field>
        {notice && (
          <p role="status" className="inline-flex items-center gap-inline-xs text-sm text-success">
            <DrawIcon icon={CircleCheck} className="size-icon-sm shrink-0" />
            {notice}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!workspace || cap === null}>
            {t("operator.run_cap.save_workspace")}
          </Button>
          <Button variant="secondary" disabled={!workspace} onClick={() => workspace && onChange({ target: "workspace", workspace, cap: null })}>
            {t("operator.run_cap.use_default")}
          </Button>
        </div>
      </Form>
    </section>
  );
}

function ConfirmChange({ change, onClose, onDone }: { change: Change; onClose(): void; onDone(text: string): void }) {
  const t = useT();
  const client = useApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const name = change.target === "workspace" ? change.workspace.name : "";
  const [title, body] =
    change.target === "default"
      ? [t("operator.run_cap.confirm_default_title"), t("operator.run_cap.confirm_default_body", { cap: change.cap })]
      : change.cap === null
        ? [t("operator.run_cap.confirm_reset_title", { name }), t("operator.run_cap.confirm_reset_body", { name })]
        : [t("operator.run_cap.confirm_workspace_title", { name }), t("operator.run_cap.confirm_workspace_body", { name, cap: change.cap })];

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      if (change.target === "default") {
        const { data, error: refused } = await client.PUT("/v1/operator/run-cap", { body: { cap: change.cap } });
        if (!data) throw refused;
        onDone(t("operator.run_cap.default_saved", { cap: data.cap }));
      } else {
        const { data, error: refused } = await client.PUT("/v1/operator/workspaces/{workspace_id}/run-cap", {
          params: { path: { workspace_id: change.workspace.id } },
          body: { cap: change.cap },
        });
        if (!data) throw refused;
        // What the service confirmed, not what was sent: `null` is the default again.
        onDone(data.cap === null ? t("operator.run_cap.workspace_reset", { name }) : t("operator.run_cap.workspace_saved", { name, cap: data.cap }));
      }
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && !busy && onClose()}>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{body}</DialogDescription>
        {error && <ApiErrorMessage error={error} />}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t("operator.run_cap.keep")}
          </Button>
          <Button onClick={() => void send()} busy={busy} busyLabel={t("ds.busy.saving")}>
            {t("operator.run_cap.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
