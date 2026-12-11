// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Templates** (`/templates`, oaf-ui#68): the ready-made workflows the platform ships, one card each.
 * "Use this" opens the template's own form. Making one creates a workflow and its agents, so it is
 * offered to whoever holds `workflow.edit` and `agent.edit`; the service decides either way.
 */
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { helpUrl } from "../../shell/help";
import { Link } from "../../shell/router";
import { AGENT_EDIT } from "../m06/profile";
import { WORKFLOW_EDIT } from "../m08/workflows";
import { local, startersQuery, TEMPLATES_PATH } from "./starters";
import { UseStarter } from "./UseStarter";

/** The page at `path`: the list, or the form of the template it names. */
export default function Templates({ path }: { path: string }) {
  const slug = path.slice(TEMPLATES_PATH.length + 1);
  return slug === "" ? <TemplateList /> : <UseStarter key={slug} slug={decodeURIComponent(slug)} />;
}

function TemplateList() {
  const t = useT();
  const { i18n } = useTranslation();
  const starters = useQuery(startersQuery(useApi()));
  const actions = useMyActions();
  const mayUse = actions.has(WORKFLOW_EDIT) && actions.has(AGENT_EDIT);
  return (
    <Page>
      <PageHeader title={t("nav.templates")} />
      {starters.isError && <ApiErrorMessage error={asErrorBody(starters.error)} />}
      {starters.data?.length === 0 && (
        <EmptyState titleKey="pages.templates.title" bodyKey="pages.templates.body" offerAssistant helpHref={helpUrl("templates")} />
      )}
      {starters.data && starters.data.length > 0 && (
        <>
          <p className="text-sm text-fg-muted">{t(mayUse ? "starters.intro" : "starters.read_only")}</p>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {starters.data.map((starter) => {
              const title = local(starter.title, i18n.language);
              return (
                <li key={starter.slug} className="flex flex-col items-start gap-2 rounded-lg border border-border bg-surface p-4">
                  <h2 className="text-base font-semibold text-fg">{title}</h2>
                  <p className="grow text-sm text-fg-muted">{local(starter.summary, i18n.language)}</p>
                  {mayUse && (
                    <Button variant="secondary" asChild>
                      <Link href={`${TEMPLATES_PATH}/${encodeURIComponent(starter.slug)}`} aria-label={t("starters.use_named", { name: title })}>
                        {t("starters.use")}
                      </Link>
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Page>
  );
}
