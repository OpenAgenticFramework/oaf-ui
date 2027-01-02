// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { List, Workflow } from "lucide-react";
import { Segmented } from "../../ds/components/segmented";
import { useT } from "../../i18n";

/**
 * Diagram | List on the workflow's canvas toolbar (M08 and the M15 builder), as on the agent page. A segmented control,
 * not a switch (oaf-ui#466): HIG `toggles.md` keeps switches out of toolbars, `segmented-controls.md` puts view
 * switching there. The list is the canvas's keyboard and screen-reader twin (oaf-ui#114).
 */
export function WorkflowViewAs({ listView, onListView }: { listView: boolean; onListView(list: boolean): void }) {
  const t = useT();
  return (
    <Segmented
      iconOnly
      label={t("workflowCanvas.show_as")}
      value={listView ? "list" : "diagram"}
      onValueChange={(next) => onListView(next === "list")}
      options={[
        { value: "diagram", label: t("workflowCanvas.show_diagram"), icon: Workflow },
        { value: "list", label: t("workflowCanvas.view_as_list"), icon: List },
      ]}
    />
  );
}
