// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agent page's ⋯ menu** (slice C3a; COMPONENTS.md "Identity/panel head"): every action that is
 * not the one primary, in the panel head beside the badges. Export, Unpublish, Copy and Delete, each
 * under the same role hint as before (`listRoles`; the service decides every call), and each asked in
 * its own dialog (`AgentActions`), opened once the menu has closed so focus goes back to ⋯ after it.
 * On a phone the diagram's Legend is its first item (`AgentMenuLegendContext`).
 */
import { CircleStop, Copy, Download, Ellipsis, Shapes, Trash2, Share2 } from "lucide-react";
import { createContext, useContext, useRef, useState } from "react";
import { isNeverPublished } from "../../api/liveVersion";
import { Button } from "../../ds/components/button";
import { ShareDialog } from "../shared/ShareAccess";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "../../ds/components/menu";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import canvasScreenWords from "../../i18n/lazy/canvasScreen.json";
import { navigate } from "../../shell/router";
import { exportOneAgentPath } from "../portability/paths";
import { CopyAgent, DeleteAgent, StopAgent } from "./AgentActions";
import type { Agent } from "./agents";

addCatalogue(agentsScreenWords);
addCatalogue(canvasScreenWords);

export interface AgentMenuAllows {
  /** Who sees it (oaf-api#154): its creator, an admin or the owner. */
  share: boolean;
  export: boolean;
  stop: boolean;
  copy: boolean;
  delete: boolean;
}

/**
 * The agent page on a phone puts the diagram's Legend in this menu (agent-detail-2: no Legend button over or
 * beside the diagram there). The page provides what opens it, handed the ⋯ button (where focus goes back when the
 * Legend closes); elsewhere it is `null` and the menu has no Legend.
 */
export const AgentMenuLegendContext = createContext<((from: HTMLElement | null) => void) | null>(null);

export function AgentMenu({ agent, allows, onStopped }: { agent: Agent; allows: AgentMenuAllows; onStopped(): Promise<void> }) {
  const t = useT();
  const [action, setAction] = useState<"share" | "stop" | "copy" | "delete" | null>(null);
  const openLegend = useContext(AgentMenuLegendContext);
  const trigger = useRef<HTMLButtonElement>(null);
  // The Legend takes focus when it opens: the menu must not hand it back to its trigger as it closes.
  const legendChosen = useRef(false);
  const anyAction = allows.share || allows.export || allows.stop || allows.copy || allows.delete;
  if (!anyAction && !openLegend) return null;
  const closed = (open: boolean) => !open && setAction(null);
  return (
    <>
      <Menu modal={false}>
        <MenuTrigger asChild>
          <Button ref={trigger} variant="ghost" size="icon" aria-label={t("agent_page.more")}>
            <Ellipsis aria-hidden />
          </Button>
        </MenuTrigger>
        <MenuContent
          align="end"
          onCloseAutoFocus={(event) => {
            if (!legendChosen.current) return;
            legendChosen.current = false;
            event.preventDefault();
          }}
        >
          {openLegend && (
            <>
              <MenuItem
                onSelect={() => {
                  legendChosen.current = true;
                  openLegend(trigger.current);
                }}
              >
                <Shapes aria-hidden />
                {t("canvas.legend.button")}
              </MenuItem>
              {anyAction && <MenuSeparator />}
            </>
          )}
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
      {action === "share" && (
        <ShareDialog kind="agent" id={agent.id} name={agent.name} createdBy={agent.created_by} opener={trigger} onClose={() => setAction(null)} />
      )}
      {action === "copy" && <CopyAgent agent={agent} open onOpenChange={closed} />}
      {action === "stop" && <StopAgent agent={agent} onStopped={onStopped} open onOpenChange={closed} />}
      {action === "delete" && <DeleteAgent agent={agent} open onOpenChange={closed} />}
    </>
  );
}
