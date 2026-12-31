// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What ran** (mockup V1, `runs.html`): one picker for the agent or the workflow a run is of, in place
 * of the two filters before it. A run is of one agent or one workflow, so one choice covers both.
 *
 * The agents and the workflows are **searched on the server** (`q=`) and paged with their cursors
 * ("Show more" reads the next page of each), so one past the first page is as reachable as the first
 * one. The chosen one stays named on the button however the search changes.
 *
 * The workflows' read keeps the `["workflows", …]` key: a run's title names a workflow from what the
 * page has already read (`runTitle.tsx`), and this is that read. It starts with the page, as the
 * filter it replaces did, so the rows are named without the picker being opened.
 *
 * Keyboard: the search field is a combobox over the list (↑ ↓ Home End move, Enter picks); Esc closes
 * the popover and focus goes back to the button.
 */
import { useInfiniteQuery } from "@tanstack/react-query";
import { Bot, Check, ChevronDown, Workflow } from "lucide-react";
import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { readPage } from "../../api/paging";
import { useApi } from "../../api/react";
import { AgentRobotAvatar } from "../../ds/avatar";
import { Button } from "../../ds/components/button";
import { Input } from "../../ds/components/input";
import { Popover, PopoverContent, PopoverTrigger } from "../../ds/components/popover";
import { cn } from "../../ds/cn";
import { useT } from "../../i18n";
import { useSettled } from "../shared/useSettled";

/** One page of agents or workflows (`listAgents` and `listWorkflows` allow 1..200). */
export const WHAT_RAN_PAGE = 25;

/**
 * `robotSeed` and `pictureFileId`: an agent's robot seed and uploaded picture, as its list answered them (`avatar_seed`,
 * `avatar_file_id`). `robotPending`: that list is still being read, so the robot waits for it.
 */
export type WhatRan = { kind: "agent" | "workflow"; id: string; name: string; robotSeed?: string | null; pictureFileId?: string | null; robotPending?: boolean };

type Named = { id: string; name: string; avatar_seed?: string; avatar_file_id?: string | null };
type NamedPage = { items: Named[]; next_cursor?: string | null };

function useDefinitions(kind: "agent" | "workflow", q: string) {
  const client = useApi();
  return useInfiniteQuery({
    queryKey: [kind === "agent" ? "agents" : "workflows", { picker: true, q }],
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: NamedPage) => last.next_cursor ?? undefined,
    queryFn: (query) =>
      readPage(async (cursor, signal) => {
        const query = { limit: WHAT_RAN_PAGE, cursor, q: q === "" ? undefined : q };
        const { data, error } = kind === "agent" ? await client.GET("/v1/agents", { params: { query }, signal }) : await client.GET("/v1/workflows", { params: { query }, signal });
        if (!data) throw error;
        return data as NamedPage;
      }, query.pageParam, { query }),
  });
}

/**
 * The icon of what ran: a chosen agent's own avatar (TOKENS.md "Agent avatars": where an agent is named,
 * its avatar comes first), a workflow's icon, or, for "All agents and workflows", the generic agent glyph.
 */
export function WhatRanIcon({ what }: { what: Pick<WhatRan, "kind" | "id" | "robotSeed" | "pictureFileId" | "robotPending"> | null }) {
  if (what?.kind === "agent") return <AgentRobotAvatar agentId={what.id} robotSeed={what.robotSeed} pictureFileId={what.pictureFileId} pending={what.robotPending} size={16} />;
  return what?.kind === "workflow" ? <Workflow aria-hidden /> : <Bot aria-hidden />;
}

/**
 * The picker's button and its popover. `onChange(null)` is "All agents and workflows". `className`
 * goes on the button (full width in the phone's Filters menu).
 */
export function WhatRanPicker({ value, onChange, className }: { value: WhatRan | null; onChange(next: WhatRan | null): void; className?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="secondary"
          className={cn("max-w-full", className)}
          data-testid="what-ran"
          aria-label={t("runs.list_v1.what_ran_label", { value: value?.name ?? t("runs.list_v1.what_ran_all") })}
        >
          <WhatRanIcon what={value} />
          <span className="truncate">{value?.name ?? t("runs.list_v1.what_ran_all")}</span>
          <ChevronDown aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <WhatRanList
          value={value}
          onPick={(next) => {
            onChange(next);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** Starts the workflows' read with the page, so the rows' titles can name them (see above). */
export function usePrimeWorkflowNames(): void {
  useDefinitions("workflow", "");
}

type Option = { key: string; pick: WhatRan | null; label: string; group: "all" | "agent" | "workflow" };

function WhatRanList({ value, onPick }: { value: WhatRan | null; onPick(next: WhatRan | null): void }) {
  const t = useT();
  const id = useId();
  const [search, setSearch] = useState("");
  // Read once typing stops, not on each key (`useSettled`).
  const q = useSettled(search);
  const agents = useDefinitions("agent", q);
  const workflows = useDefinitions("workflow", q);
  const agentItems = agents.data?.pages.flatMap((page) => page.items) ?? [];
  const workflowItems = workflows.data?.pages.flatMap((page) => page.items) ?? [];
  const options: Option[] = [
    { key: "all", pick: null, label: t("runs.list_v1.what_ran_all"), group: "all" },
    ...agentItems.map((a): Option => ({ key: `agent:${a.id}`, pick: { kind: "agent", id: a.id, name: a.name, robotSeed: a.avatar_seed ?? null, pictureFileId: a.avatar_file_id ?? null }, label: a.name, group: "agent" })),
    ...workflowItems.map((w): Option => ({ key: `workflow:${w.id}`, pick: { kind: "workflow", id: w.id, name: w.name }, label: w.name, group: "workflow" })),
  ];
  const selectedKey = value ? `${value.kind}:${value.id}` : "all";
  const [active, setActive] = useState(0);
  const current = Math.min(active, options.length - 1);
  const optionId = (index: number) => `${id}-opt-${index}`;
  const loaded = !agents.isPending && !workflows.isPending;
  const hasMore = agents.hasNextPage || workflows.hasNextPage;

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const moves: Record<string, number> = { ArrowDown: current + 1, ArrowUp: current - 1, Home: 0, End: options.length - 1 };
    if (event.key in moves) {
      event.preventDefault();
      setActive(Math.max(0, Math.min(options.length - 1, moves[event.key])));
      document.getElementById(optionId(Math.max(0, Math.min(options.length - 1, moves[event.key]))))?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      const option = options[current];
      if (option) onPick(option.pick);
    }
  }

  const render = (option: Option, index: number): ReactNode => {
    const selected = option.key === selectedKey;
    return (
      <div
        key={option.key}
        id={optionId(index)}
        role="option"
        aria-selected={selected}
        data-active={index === current ? "" : undefined}
        onMouseMove={() => setActive(index)}
        onClick={() => onPick(option.pick)}
        className="flex min-h-target cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm data-[active]:bg-surface-hover [&_svg]:size-4 [&_svg]:shrink-0"
      >
        {option.pick && <WhatRanIcon what={option.pick} />}
        <span className="min-w-0 flex-1 truncate">{option.label}</span>
        {selected && <Check aria-hidden className="text-accent" />}
      </div>
    );
  };

  const groupHead = (key: "agents" | "workflows") => (
    <p id={`${id}-${key}`} className="px-2 pt-2 pb-1 text-caption text-fg-muted">
      {t(`runs.list_v1.group_${key}`)}
    </p>
  );

  return (
    <div className="grid">
      <div className="grid gap-1 border-b border-border p-2">
        <Input
          type="search"
          role="combobox"
          aria-expanded="true"
          aria-controls={`${id}-list`}
          aria-activedescendant={options[current] ? optionId(current) : undefined}
          aria-autocomplete="list"
          aria-label={t("runs.list_v1.what_ran_search")}
          placeholder={t("runs.list_v1.what_ran_search")}
          autoComplete="off"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
        <p className="text-caption text-fg-muted" aria-live="polite">
          {loaded && q !== "" && agentItems.length + workflowItems.length === 0 && !hasMore ? t("runs.list_v1.what_ran_none", { q }) : t("runs.list_v1.what_ran_hint")}
        </p>
      </div>
      <div id={`${id}-list`} role="listbox" aria-label={t("runs.list_v1.what_ran")} className="max-h-80 overflow-y-auto p-1">
        {render(options[0], 0)}
        {agentItems.length > 0 && (
          <div role="group" aria-labelledby={`${id}-agents`} className="border-t border-border">
            {groupHead("agents")}
            {options.map((o, i) => (o.group === "agent" ? render(o, i) : null))}
          </div>
        )}
        {workflowItems.length > 0 && (
          <div role="group" aria-labelledby={`${id}-workflows`} className="border-t border-border">
            {groupHead("workflows")}
            {options.map((o, i) => (o.group === "workflow" ? render(o, i) : null))}
          </div>
        )}
      </div>
      {hasMore && (
        <div className="border-t border-border p-1">
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start"
            busy={agents.isFetchingNextPage || workflows.isFetchingNextPage}
            busyLabel={t("ds.busy.loading")}
            onClick={() => {
              if (agents.hasNextPage) void agents.fetchNextPage();
              if (workflows.hasNextPage) void workflows.fetchNextPage();
            }}
          >
            <ChevronDown aria-hidden />
            {t("runs.list_v1.what_ran_more")}
          </Button>
        </div>
      )}
    </div>
  );
}
