// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agent page's ⋯ menu** (slice C3a; COMPONENTS.md "Identity/panel head"): every action that is
 * not the one primary, in the panel head beside the badges. Export, Unpublish, Copy and Delete, each
 * under the same role hint as before (`listRoles`; the service decides every call), and each asked in
 * its own dialog (`AgentActions`), opened once the menu has closed so focus goes back to ⋯ after it.
 */
import { CircleStop, Copy, Download, Ellipsis, Trash2, Share2 } from "lucide-react";
import { useState } from "react";
import { isNeverPublished } from "../../api/liveVersion";
import { Button } from "../../ds/components/button";
import { ShareDialog } from "../shared/ShareAccess";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "../../ds/components/menu";
import { useT } from "../../i18n";
import { navigate } from "../../shell/router";
import { exportOneAgentPath } from "../portability/paths";
import { CopyAgent, DeleteAgent, StopAgent } from "./AgentActions";
import type { Agent } from "./agents";

export interface AgentMenuAllows {
  /** Who sees it (oaf-api#154): its creator, an admin or the owner. */
  share: boolean;
  export: boolean;
  stop: boolean;
  copy: boolean;
  delete: boolean;
}

export function AgentMenu({ agent, allows, onStopped }: { agent: Agent; allows: AgentMenuAllows; onStopped(): Promise<void> }) {
  const t = useT();
  const [action, setAction] = useState<"share" | "stop" | "copy" | "delete" | null>(null);
  if (!allows.share && !allows.export && !allows.stop && !allows.copy && !allows.delete) return null;
  const closed = (open: boolean) => !open && setAction(null);
  return (
    <>
      <Menu modal={false}>
        <MenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={t("agent_page.more")}>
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
          {allows.export && (
            <MenuItem onSelect={() => navigate(exportOneAgentPath(agent.id))}>
              <Download aria-hidden />
              {t("agent_page.export")}
            </MenuItem>
          )}
          {allows.copy && (
            <MenuItem onSelect={() => setAction("copy")}>
              <Copy aria-hidden />
              {t("agents.profile.copy")}
            </MenuItem>
          )}
          {allows.stop && (
            <MenuItem onSelect={() => setAction("stop")}>
              <CircleStop aria-hidden />
              {t("agents.profile.stop")}
            </MenuItem>
          )}
          {allows.delete && (
            <>
              {(allows.share || allows.export || allows.copy || allows.stop) && <MenuSeparator />}
              <MenuItem onSelect={() => setAction("delete")} className="text-danger">
                <Trash2 aria-hidden />
                {t(isNeverPublished(agent) ? "agents.profile.discard_draft" : "agents.profile.delete")}
              </MenuItem>
            </>
          )}
        </MenuContent>
      </Menu>
      {action === "share" && <ShareDialog kind="agent" id={agent.id} name={agent.name} createdBy={agent.created_by} onClose={() => setAction(null)} />}
      {action === "copy" && <CopyAgent agent={agent} open onOpenChange={closed} />}
      {action === "stop" && <StopAgent agent={agent} onStopped={onStopped} open onOpenChange={closed} />}
      {action === "delete" && <DeleteAgent agent={agent} open onOpenChange={closed} />}
    </>
  );
}
