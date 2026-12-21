// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * "Create workspace…" from the workspace switcher (`createMyWorkspace`): a new, empty workspace the
 * signed-in person owns, then a switch into it. Loaded when first opened, with its words.
 *
 * The new workspace is `setting_up` until its key exists, which the API usually makes before it
 * answers. If not, or if the switch fails, the person is told it will appear in the list shortly
 * and the list is read again a few times.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../api/errors";
import { MEMBERSHIPS_KEY, useApi, useSession } from "../api/react";
import { Button } from "../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../ds/components/dialog";
import { Field, Form } from "../ds/components/form";
import { Input } from "../ds/components/input";
import { useToast } from "../ds/components/toast";
import { ApiErrorMessage } from "../ds/patterns/ApiErrorMessage";
import { useT } from "../i18n";
import { addCatalogue } from "../i18n/lazy";
import words from "../i18n/lazy/workspaces.json";
import { redirect } from "./router";

addCatalogue(words);

/** How often, and how many times, the list is read again while a new workspace is set up. */
const POLL_MS = 3_000;
const POLLS = 5;

export default function CreateWorkspaceDialog({ onClose }: { onClose(): void }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const queryClient = useQueryClient();
  const { switchTenant } = useSession();
  const toast = useToast();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const settingUp = (workspace: string) => {
    // Created but not ready yet: an info toast that says it is still being set up (user decision Q12).
    toast({ title: t("workspaces.create.setting_up", { name: workspace }), tone: "info" });
    for (let i = 1; i <= POLLS; i++)
      setTimeout(() => void queryClient.invalidateQueries({ queryKey: MEMBERSHIPS_KEY }), i * POLL_MS);
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/me/workspaces", {
        body: { name: name.trim(), language: i18n.language === "es" ? "es" : "en" },
      });
      if (!data) throw refused;
      await queryClient.invalidateQueries({ queryKey: MEMBERSHIPS_KEY });
      onClose();
      if (data.state !== "active") return settingUp(data.workspace_name);
      try {
        await switchTenant(data.membership_id);
        redirect("/");
      } catch {
        settingUp(data.workspace_name);
      }
    } catch (thrown) {
      setError(asErrorBody(thrown));
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogTitle>{t("workspaces.create.title")}</DialogTitle>
        <DialogDescription>{t("workspaces.create.body")}</DialogDescription>
        {error && <ApiErrorMessage error={error} />}
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && name.trim()) void submit();
          }}
        >
          <Field label={t("workspaces.create.name")}>
            {(p) => <Input {...p} autoFocus maxLength={200} disabled={busy} value={name} onChange={(e) => setName(e.target.value)} />}
          </Field>
          <DialogFooter>
            {/* While the workspace is being made the dialog cannot be left: Cancel says why (7a). */}
            <Button type="button" variant="secondary" disabledReason={busy ? t("ds.disabled.busy") : undefined} onClick={onClose}>
              {t("workspaces.create.cancel")}
            </Button>
            <Button type="submit" busy={busy} busyLabel={t("ds.busy.creating")} disabled={!busy && !name.trim()}>
              {t("workspaces.create.submit")}
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
