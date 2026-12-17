// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **An agent, a workflow, a run or a request this person cannot open**, whether its id does not exist or they may
 * not see it: one screen for both, with the same heading, words and layout, so the page never tells
 * which of the two it is. The read's code is not shown either; a support request quotes the address.
 */
import { ArrowLeft } from "lucide-react";
import { isApiErrorBody } from "../../api/errors";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";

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

export function DefinitionUnavailable({ kind }: { kind: UnavailableKind }) {
  const t = useT();
  const list = LIST[kind];
  return (
    <Page width="content">
      <Link href={list.href} className="inline-flex w-fit items-center gap-inline-xs text-sm text-fg-muted underline-offset-4 hover:text-fg hover:underline">
        <ArrowLeft aria-hidden className="size-icon-sm" />
        {t(list.back)}
      </Link>
      <div data-testid="definition-unavailable" className="grid gap-stack-sm">
        <PageHeader title={t(`shell.unavailable.${kind}`)} />
        <p className="text-fg-muted">{t("shell.unavailable.hint")}</p>
      </div>
    </Page>
  );
}
