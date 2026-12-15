// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The workflows list's ⋯ menu** (oaf-ui#121, decision 27): Export and Import, which sat beside New
 * workflow as two buttons (oaf-ui#73), so the header keeps one primary. Who is offered each is
 * `ListActions`' rule: Export needs `workflow.edit`, Import needs both `agent.edit` and
 * `workflow.edit` (a file may hold either kind). With neither, there is no menu.
 *
 * Loaded lazily from the list, with the portability words, as `ListActions` is.
 */
import { Download, Ellipsis, Upload } from "lucide-react";
import { useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "../../ds/components/menu";
import { useT } from "../../i18n";
import { navigate } from "../../shell/router";
import { AGENT_EDIT } from "../m06/profile";
import { exportPath, importPath } from "../portability/portability";
import { WORKFLOW_EDIT } from "./workflows";

export default function WorkflowListMenu() {
  const t = useT();
  const actions = useMyActions();
  const mayExport = actions.has(WORKFLOW_EDIT);
  const mayImport = actions.has(AGENT_EDIT) && actions.has(WORKFLOW_EDIT);
  if (!mayExport && !mayImport) return null;
  return (
    <Menu modal={false}>
      <MenuTrigger asChild>
        <Button variant="secondary" size="icon" aria-label={t("workflows.list_more.more")} data-testid="workflow-list-menu">
          <Ellipsis aria-hidden />
        </Button>
      </MenuTrigger>
      <MenuContent align="end">
        {mayExport && (
          <MenuItem onSelect={() => navigate(exportPath("workflows"))}>
            <Download aria-hidden />
            {t("portability.export")}
          </MenuItem>
        )}
        {mayImport && (
          <MenuItem onSelect={() => navigate(importPath("workflows"))}>
            <Upload aria-hidden />
            {t("portability.import")}
          </MenuItem>
        )}
      </MenuContent>
    </Menu>
  );
}
