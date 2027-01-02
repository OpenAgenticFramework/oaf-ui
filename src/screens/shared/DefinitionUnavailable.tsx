// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **An agent, a workflow, a run or a request this person cannot open**, whether its id does not exist or they may
 * not see it: one screen for both, with the same heading, words and layout, so the page never tells
 * which of the two it is. The read's code is not shown either; a support request quotes the address.
 */
import { ArrowLeft } from "lucide-react";
import { isApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Page } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";
import { BlockedState, CopyLinkButton } from "../../shell/Blocked";
import { Link } from "../../shell/router";
import { runsListHref } from "../m09/runsFilters";

addCatalogue(agentsScreenWords);
addCatalogue(runsScreenWords);
addCatalogue(workflowsScreenWords);

export type UnavailableKind = "agent" | "workflow" | "run" | "pending_action";

/** Whether a failed read of one agent, workflow, run or request means "not there, or not yours to open". */
export function isUnavailable(kind: UnavailableKind, error: unknown): boolean {
  if (!isApiErrorBody(error)) return false;
  const { code } = error.error;
  return code === `${kind}.not_found` || code === "request.not_found" || code === "auth.forbidden";
}

const LIST = {
  agent: { href: "/agents", back: "agents.page.back" },
  workflow: { href: "/workflows", back: "workflows.editor.back" },
  run: { href: "/runs", back: "runs.page.back" },
  pending_action: { href: "/runs/pending", back: "runs.pending.back" },
} as const;

/**
 * The blocked look (feedback states, blocked B): the `blocked` drawing (the steps reach a lock), the word "Can't open",
 * the same heading and hint as before, and two ways out: back to the list, and Copy link (for whoever
 * shared it). Still one text for both causes (PO decision 2026-12-21).
 */
export function DefinitionUnavailable({ kind }: { kind: UnavailableKind }) {
  const t = useT();
  const list = LIST[kind];
  return (
    <Page width="content">
      <BlockedState
        data-testid="definition-unavailable"
        word={t("blocked.cant_open")}
        title={t(`shell.unavailable.${kind}`)}
        hint={t("shell.unavailable.hint")}
        actions={
          <>
            <Button asChild size="sm">
              <Link href={kind === "run" ? runsListHref() : list.href}>
                <ArrowLeft aria-hidden />
                {t(list.back)}
              </Link>
            </Button>
            <CopyLinkButton />
          </>
        }
      />
    </Page>
  );
}
