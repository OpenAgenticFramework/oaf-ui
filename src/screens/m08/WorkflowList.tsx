// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The workflows list** (`/workflows`, Task 6): every workflow this person can see, with its state
 * and when it last changed, a search on the name sent to the service (`listWorkflows`' `q`), and a
 * page at a time.
 *
 * No workflows at all gets the teaching empty state (with the assistant and the help page). "New
 * workflow" asks for a name and creates a draft (`createWorkflow`, whose caller holds the new draft's
 * edit lock), then opens it in the editor. It is offered to whoever `listRoles` gives
 * `workflow.edit`; the service decides either way.
 *
 * **"Build with the assistant"** sits beside it, as on the agents list (OpenAgenticFramework#606): it
 * opens the workflow builder (`/workflows/build`) on an empty request. It needs `workflow.edit` and
 * `assistant.converse`, the two things the builder's work is refused without. With no workflows yet
 * the header still carries both choices above the empty state, which keeps the general "Ask the
 * assistant" every empty area offers (amendment A5a, `e2e/empty-states.spec.ts`).
 */
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FilePen, Plus, Sparkles } from "lucide-react";
import { Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { helpUrl } from "../../shell/help";
import { Link, navigate } from "../../shell/router";
import { lazyRoute } from "../../lazyRoute";
import { PagerControls, usePager } from "../shared/Pager";

// Export and import (oaf-ui#73), as on the agents list.
const ListActions = lazyRoute(() => import("../portability/ListActions"));
import { ASSISTANT_CONVERSE, BUILD_WORKFLOW_PATH } from "../m15/assistant";
import { WORKFLOW_EDIT, type WorkflowSummary } from "./workflows";

export const WORKFLOWS_PAGE = 25;

export function WorkflowStateBadge({ state }: { state: WorkflowSummary["state"] }) {
  const t = useT();
  return state === "published" ? (
    <Badge tone="ok" icon={CheckCircle2}>
      {t("workflows.list.published")}
    </Badge>
  ) : (
    <Badge icon={FilePen}>{t("workflows.list.draft")}</Badge>
  );
}

export default function WorkflowList() {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const [search, setSearch] = useState("");
  const q = search.trim();
  const pager = usePager(q);
  const workflows = useQuery({
    queryKey: ["workflows", { q, cursor: pager.cursor }],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/workflows", {
        params: { query: { limit: WORKFLOWS_PAGE, cursor: pager.cursor, q: q === "" ? undefined : q } },
      });
      if (!data) throw error;
      return data;
    },
  });
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  const actions = useMyActions();
  const mayEdit = actions.has(WORKFLOW_EDIT);
  const mayBuild = mayEdit && actions.has(ASSISTANT_CONVERSE);
  const build = mayBuild ? (
    <Button variant="secondary" asChild>
      <Link href={BUILD_WORKFLOW_PATH}>
        <Sparkles aria-hidden />
        {t("workflows.list.build_with_assistant")}
      </Link>
    </Button>
  ) : null;
  const newWorkflow = mayEdit ? (
    <div className="flex flex-wrap gap-2">
      <Suspense fallback={null}>
        <ListActions area="workflows" />
      </Suspense>
      {build}
      <NewWorkflow />
    </div>
  ) : undefined;
  const items = workflows.data?.items;
  const header = <PageHeader title={t("workflows.list.title")} action={newWorkflow} />;

  if (items && items.length === 0 && q === "" && !pager.hasPrevious) {
    return (
      <Page width="list">
        {header}
        <EmptyState titleKey="pages.workflows.title" bodyKey="pages.workflows.body" offerAssistant helpHref={helpUrl("workflows")} />
      </Page>
    );
  }

  return (
    <Page width="list">
      {header}
      <Input
        type="search"
        aria-label={t("workflows.list.search")}
        placeholder={t("workflows.list.search")}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="max-w-sm"
      />
      {workflows.isError && <ApiErrorMessage error={asErrorBody(workflows.error)} />}
      {items && items.length === 0 ? (
        <div className="grid gap-1 rounded-lg border border-dashed border-border-strong bg-surface p-6 text-center">
          <h2 className="text-base font-semibold text-fg">{t("workflows.list.no_match_title")}</h2>
          <p className="text-sm text-fg-muted">{t("workflows.list.no_match_body")}</p>
        </div>
      ) : (
        items && (
          <Table stack aria-label={t("workflows.list.title")}>
            <TableHeader>
              <TableRow>
                <TableHead>{t("workflows.list.name")}</TableHead>
                <TableHead>{t("workflows.list.state")}</TableHead>
                <TableHead>{t("workflows.list.updated")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((workflow) => (
                <TableRow key={workflow.id}>
                  <TableCell slot="title">
                    <Link href={`/workflows/${encodeURIComponent(workflow.id)}`} className="font-medium text-accent underline-offset-4 hover:underline">
                      {workflow.name}
                    </Link>
                  </TableCell>
                  <TableCell slot="status">
                    <WorkflowStateBadge state={workflow.state} />
                  </TableCell>
                  <TableCell label={t("workflows.list.updated")}>
                    <time dateTime={workflow.updated_at} className="text-fg-muted">
                      {date.format(new Date(workflow.updated_at))}
                    </time>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )
      )}
      <PagerControls pager={pager} nextCursor={workflows.data?.next_cursor} busy={workflows.isFetching} />
    </Page>
  );
}

function NewWorkflow() {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/workflows", { body: { name: name.trim(), description: "" } });
      if (!data) throw refused;
      void queryClient.invalidateQueries({ queryKey: ["workflows"] });
      setOpen(false);
      navigate(`/workflows/${encodeURIComponent(data.id)}`);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button
        onClick={() => {
          setName("");
          setError(null);
          setOpen(true);
        }}
      >
        <Plus aria-hidden />
        {t("workflows.list.new")}
      </Button>
      {open && (
        <Dialog open onOpenChange={(isOpen) => !isOpen && !busy && setOpen(false)}>
          <DialogContent>
            <DialogTitle>{t("workflows.list.new_title")}</DialogTitle>
            <DialogDescription>{t("workflows.list.new_body")}</DialogDescription>
            <Form
              onSubmit={(e) => {
                e.preventDefault();
                if (name.trim() !== "" && !busy) void create();
              }}
            >
              <Field label={t("workflows.list.new_name")}>
                {(p) => <Input {...p} value={name} maxLength={120} autoFocus onChange={(e) => setName(e.target.value)} />}
              </Field>
              {error && <ApiErrorMessage error={error} />}
              <DialogFooter>
                <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
                  {t("ds.cancel")}
                </Button>
                <Button type="submit" disabled={busy || name.trim() === ""}>
                  {t("workflows.list.create")}
                </Button>
              </DialogFooter>
            </Form>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
