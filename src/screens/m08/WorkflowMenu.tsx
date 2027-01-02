// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The workflow page's ⋯ menu** (oaf-ui#114; proposal v1 section 4.8 "Cabecera"): every action that is not the
 * one primary, in the panel head beside the badges, as the agent page has it (`m06/AgentMenu`). Change with the
 * assistant, Export, Copy, **Pause triggers** ("Stays published": the difference from Unpublish, said once),
 * Unpublish, and Delete apart in the danger tone. Each under the role hint it had in the old action row
 * (`listRoles`; the service decides every call), and each confirmation asked in its own dialog
 * (`WorkflowActions`), opened once the menu has closed so focus goes back to ⋯ after it.
 */
import { Bot, CircleStop, Copy, Download, Ellipsis, Pause, Play, Trash2, Share2 } from "lucide-react";
import { useRef, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { ShareDialog } from "../shared/ShareAccess";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "../../ds/components/menu";
import { useT } from "../../i18n";
import { navigate } from "../../shell/router";
import { conversationPath } from "../m09/conversationRun";
import { exportOneWorkflowPath } from "../portability/paths";
import { CopyWorkflow, DeleteWorkflow, StopWorkflow } from "./WorkflowActions";
import type { Workflow } from "./workflows";

export interface WorkflowMenuAllows {
  /** Who sees it (oaf-api#154): its creator, an admin or the owner. */
  share: boolean;
  assistant: boolean;
  export: boolean;
  copy: boolean;
  /** Pause or start the live version's triggers: `"pause"`, `"start"`, or neither. */
  triggers: "pause" | "start" | null;
  unpublish: boolean;
  delete: boolean;
}

export function WorkflowMenu({
  workflow,
  allows,
  onStopped,
  onTriggers,
  onError,
}: {
  workflow: Workflow;
  allows: WorkflowMenuAllows;
  onStopped(): Promise<void>;
  /** Pause (false) or start (true) every trigger of the live version. */
  onTriggers?(on: boolean): void;
  onError(error: ApiErrorBody | null): void;
}) {
  const t = useT();
  const client = useApi();
  const [action, setAction] = useState<"share" | "stop" | "copy" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const any = allows.share || allows.assistant || allows.export || allows.copy || allows.triggers !== null || allows.unpublish || allows.delete;
  if (!any) return null;
  const closed = (open: boolean) => !open && setAction(null);

  const assistant = async () => {
    setBusy(true);
    onError(null);
    try {
      const { data, error } = await client.POST("/v1/assistant/conversations", { body: { mode: "change_workflow", target_id: workflow.id } });
      if (!data) throw error;
      const path = conversationPath(data);
      if (path) navigate(path);
    } catch (thrown) {
      onError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };
  const before = allows.share || allows.assistant || allows.export || allows.copy || allows.triggers !== null || allows.unpublish;

  return (
    <>
      <Menu modal={false}>
        <MenuTrigger asChild>
          <Button ref={trigger} variant="ghost" size="icon" aria-label={t("workflowCanvas.more")} data-testid="workflow-menu">
            <Ellipsis aria-hidden />
          </Button>
        </MenuTrigger>
        <MenuContent align="end">
          {allows.share && (
            <MenuItem onSelect={() => setAction("share")}>
              <Share2 aria-hidden />
              {t("share.button")}
            </MenuItem>
          )}
          {allows.assistant && (
            <MenuItem disabled={busy} onSelect={() => void assistant()}>
              <Bot aria-hidden />
              {t("workflowCanvas.menu.assistant")}
            </MenuItem>
          )}
          {allows.export && (
            <MenuItem onSelect={() => navigate(exportOneWorkflowPath(workflow.id))}>
              <Download aria-hidden />
              {t("workflowCanvas.menu.export")}
            </MenuItem>
          )}
          {allows.copy && (
            <MenuItem onSelect={() => setAction("copy")}>
              <Copy aria-hidden />
              {t("workflowCanvas.menu.copy")}
            </MenuItem>
          )}
          {allows.triggers === "pause" && (
            <MenuItem onSelect={() => onTriggers?.(false)}>
              <Pause aria-hidden />
              <span className="grid">
                {t("workflowCanvas.menu.pause")}
                <span className="text-xs text-fg-muted">{t("workflowCanvas.menu.pause_hint")}</span>
              </span>
            </MenuItem>
          )}
          {allows.triggers === "start" && (
            <MenuItem onSelect={() => onTriggers?.(true)}>
              <Play aria-hidden />
              {t("workflowCanvas.menu.start")}
            </MenuItem>
          )}
          {allows.unpublish && (
            <MenuItem onSelect={() => setAction("stop")}>
              <CircleStop aria-hidden />
              {t("workflowCanvas.menu.unpublish")}
            </MenuItem>
          )}
          {allows.delete && (
            <>
              {before && <MenuSeparator />}
              <MenuItem onSelect={() => setAction("delete")} className="text-danger">
                <Trash2 aria-hidden />
                {t("workflowCanvas.menu.delete")}
              </MenuItem>
            </>
          )}
        </MenuContent>
      </Menu>
      {action === "share" && (
        <ShareDialog kind="workflow" id={workflow.id} name={workflow.name} createdBy={workflow.created_by} opener={trigger} onClose={() => setAction(null)} />
      )}
      {action === "copy" && <CopyWorkflow workflow={workflow} open onOpenChange={closed} />}
      {action === "stop" && <StopWorkflow workflow={workflow} onStopped={onStopped} open onOpenChange={closed} />}
      {action === "delete" && <DeleteWorkflow workflow={workflow} open onOpenChange={closed} />}
    </>
  );
}
