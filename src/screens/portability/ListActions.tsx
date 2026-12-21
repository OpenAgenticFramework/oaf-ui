// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Export and Import on the agents list and the workflows list** (oaf-ui#73).
 *
 * Two links, which is the whole of this module — the screens behind them are their own chunks and
 * load with their address. **Even this is lazily loaded from the two lists** (`App.tsx` and
 * `WorkflowList`), because the agents list is in the first load and the first load measured 298.7 KB
 * gzip of a 300 KB budget on the commit this was built on: these two labels live in
 * `i18n/lazy/portability.json` rather than in `en.json` so that no part of this reaches the entry
 * script. A lazy component inside `<Suspense fallback={null}>` draws nothing until its chunk is
 * there, which for two buttons beside a page title is the right trade.
 *
 * **Who is offered them** (oaf-ui#73: "only to people who can create agents and workflows"):
 *
 * - **Export** needs the edit action of the list it sits on. An export is a read, but it carries
 *   every value a person typed into the thing — prompts, variables, tool arguments — which is more
 *   than a list of names, so it is offered to whoever may edit rather than to whoever may look.
 * - **Import** needs **both** `agent.edit` and `workflow.edit`. A file holds either kind and the
 *   import creates everything in it or nothing, so somebody holding one of the two would be refused
 *   by any file that happens to carry the other, after choosing it and filling in its blanks.
 *
 * The service decides either way; this only keeps a button out of the hands of somebody it could
 * only ever refuse.
 *
 * **Hidden, not shown disabled with a reason** (feedback states, F-091, decided 2026-12-21): the two
 * buttons sit beside every list's title for the many people who only run agents, and a locked pair
 * there on every visit would be noise about a feature they cannot use. A missing button has its
 * answer on Account → Your role (oaf-ui#112), which lists what this person may and may not do.
 */
import { Download, Upload } from "lucide-react";
import { useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { AGENT_EDIT } from "../m06/profile";
import { WORKFLOW_EDIT } from "../m08/workflows";
import { exportPath, importPath, type Area } from "./portability";

export default function ListActions({ area }: { area: Area }) {
  const t = useT();
  const actions = useMyActions();
  const mayExport = actions.has(area === "agents" ? AGENT_EDIT : WORKFLOW_EDIT);
  const mayImport = actions.has(AGENT_EDIT) && actions.has(WORKFLOW_EDIT);
  if (!mayExport && !mayImport) return null;
  return (
    <>
      {mayExport && (
        <Button variant="secondary" asChild>
          <Link href={exportPath(area)}>
            <Download aria-hidden />
            {t("portability.export")}
          </Link>
        </Button>
      )}
      {mayImport && (
        <Button variant="secondary" asChild>
          <Link href={importPath(area)}>
            <Upload aria-hidden />
            {t("portability.import")}
          </Link>
        </Button>
      )}
    </>
  );
}
