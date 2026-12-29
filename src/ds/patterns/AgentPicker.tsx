// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **AgentPicker**: choose one agent from a list instead of typing its id (LAYOUT.md, "AgentPicker").
 *
 * A pop-up button shows the chosen agent (its avatar, its name, "Published vN"). Opening it shows a
 * search field over the list in place: the published agents, which can be chosen, then the drafts,
 * shown greyed under "Drafts: publish them to use them here" and never chosen. "4 of 9 agents" and
 * Show more close it. On a desktop the list floats under the button; on a phone it opens right
 * under it, in the page's flow.
 *
 * Keyboard, as `WhatRanPicker.tsx`: the search field is a combobox over the listbox (↑ ↓ Home End move
 * over the agents that can be chosen, Enter picks); Esc closes and focus goes back to the button.
 *
 * Every agent shows its own avatar (`AgentRobotAvatar`: the uploaded picture, else its robot), the one
 * the agent cards show, on the button and on every row, drafts included (greyed).
 *
 * The value stays the agent's id. A saved id the list does not hold is kept and shown as "Agent not
 * found" with the id and the robot that id draws, so nothing changes until a new agent is chosen. Only
 * with no agent chosen is the avatar slot an empty dashed tile. `agents` undefined means the
 * list is still being read; the caller decides what a failed read shows.
 */
import { Check, ChevronDown, CircleAlert, Search } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { AgentRobotAvatar } from "../avatar/AgentRobotAvatar";
import { FieldError, Label } from "../components/form";
import { cn } from "../cn";
import { useT } from "../../i18n";
import "./agentPicker.css";

/** One agent the picker can show: a published one can be chosen, a draft is shown greyed. */
export interface AgentChoice {
  id: string;
  name: string;
  robotSeed?: string | null;
  pictureFileId?: string | null;
  published: boolean;
  /** The version that runs; `null` for a draft. */
  version: number | null;
}

/** Rows shown before Show more, and how many more each press shows. */
export const AGENT_PICKER_PAGE = 8;

export interface AgentPickerProps {
  /** The field's label ("Agent"). */
  label: string;
  /** The chosen agent's id; `undefined` or `""` is none yet. */
  value: string | undefined;
  /** Every agent the person may read; `undefined` while the list is read. */
  agents: readonly AgentChoice[] | undefined;
  onChange(id: string): void;
  disabled?: boolean;
  pageSize?: number;
  className?: string;
}

/** By name, so the hidden rows are predictable (HIG `pickers.md › Best practices`). */
const byName = (a: AgentChoice, b: AgentChoice) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id);

export function AgentPicker({ label, value, agents, onChange, disabled = false, pageSize = AGENT_PICKER_PAGE, className }: AgentPickerProps) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const chosenId = value === "" ? undefined : value;
  const chosen = chosenId && agents ? agents.find((a) => a.id === chosenId) : undefined;
  const state: "loading" | "empty" | "chosen" | "draft" | "missing" =
    chosenId === undefined ? "empty" : agents === undefined ? "loading" : !chosen ? "missing" : chosen.published ? "chosen" : "draft";

  // A press or a tap outside closes the list; focus leaving the picker does too.
  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  const descId = `${id}-desc`;
  const noteId = `${id}-note`;
  const valueId = `${id}-value`;
  const describedBy = state === "missing" || state === "draft" || state === "empty" ? noteId : descId;
  // Everything the button shows is in its name (WCAG 2.5.3): the label, the agent, and its second line.
  const hasSub = state === "chosen" || state === "draft" || state === "missing";

  return (
    <div
      ref={rootRef}
      className={cn("oaf-agent-picker grid gap-stack-sm", className)}
      data-testid="agent-picker"
      data-state={state}
      onBlur={(event) => {
        if (open && !rootRef.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <Label id={`${id}-label`} htmlFor={`${id}-button`}>
        {label}
      </Label>
      <div className="relative">
        <button
          ref={buttonRef}
          id={`${id}-button`}
          type="button"
          className="oaf-agent-picker__button min-h-target"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? `${id}-pop` : undefined}
          aria-labelledby={hasSub ? `${id}-label ${valueId} ${valueId}-sub` : `${id}-label ${valueId}`}
          aria-describedby={describedBy}
          aria-invalid={state === "empty" ? true : undefined}
          disabled={disabled}
          data-open={open ? "" : undefined}
          onClick={() => setOpen((o) => !o)}
          onKeyDown={(event) => {
            if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
              event.preventDefault();
              setOpen(true);
            }
          }}
        >
          {state === "chosen" || state === "draft" ? (
            <AgentRobotAvatar agentId={chosen!.id} robotSeed={chosen!.robotSeed} pictureFileId={chosen!.pictureFileId} size={32} />
          ) : state === "loading" || state === "missing" ? (
            // Not read yet: the empty tile. Not in the list: its robot from the lookup, as the step's canvas tile shows it.
            <AgentRobotAvatar agentId={chosenId!} pending={state === "loading"} size={32} />
          ) : (
            // No agent yet: an empty dashed slot, never a stand-in glyph where an agent's avatar goes.
            <span aria-hidden className="oaf-agent-picker__blank" />
          )}
          <span className="grid min-w-0 flex-1 text-start">
            <span id={valueId} className={cn("truncate text-sm", state === "empty" ? "text-fg-muted" : "text-fg")}>
              {state === "empty"
                ? t("ds.agent_picker.choose")
                : state === "loading"
                  ? t("ds.busy.loading")
                  : state === "missing"
                    ? t("ds.agent_picker.missing")
                    : chosen!.name}
            </span>
            {/* A space between the two lines, so the button's text reads as its name does. */}
            {hasSub && " "}
            {hasSub && (
              <span id={`${valueId}-sub`} className={cn("truncate text-caption text-fg-muted", state === "missing" && "font-mono")}>
                {state === "missing" ? chosenId : state === "draft" ? t("ds.agent_picker.draft") : t("ds.agent_picker.published_version", { version: chosen!.version })}
              </span>
            )}
          </span>
          <ChevronDown aria-hidden className="oaf-agent-picker__chevron" />
        </button>
        {open && agents && (
          <AgentList
            id={`${id}-pop`}
            label={label}
            agents={agents}
            value={chosenId}
            pageSize={pageSize}
            onPick={(pick) => {
              onChange(pick);
              close();
            }}
            onEscape={close}
          />
        )}
      </div>
      {state === "empty" ? (
        <FieldError id={noteId}>{t("ds.agent_picker.required_empty")}</FieldError>
      ) : state === "missing" || state === "draft" ? (
        <p id={noteId} className="oaf-agent-picker__note">
          <CircleAlert aria-hidden />
          <span>{t(state === "missing" ? "ds.agent_picker.missing_note" : "ds.agent_picker.draft_note")}</span>
        </p>
      ) : (
        <p id={descId} className="text-sm text-fg-muted">
          {t("ds.agent_picker.required")}
        </p>
      )}
    </div>
  );
}

function AgentList({
  id,
  label,
  agents,
  value,
  pageSize,
  onPick,
  onEscape,
}: {
  id: string;
  label: string;
  agents: readonly AgentChoice[];
  value: string | undefined;
  pageSize: number;
  onPick(id: string): void;
  onEscape(): void;
}) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  // The list opens to be searched: the field takes focus at once, as WhatRanPicker's does.
  useEffect(() => inputRef.current?.focus(), []);
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const q = search.trim().toLowerCase();
  const matching = agents.filter((a) => q === "" || a.name.toLowerCase().includes(q));
  const ordered = [...matching.filter((a) => a.published).sort(byName), ...matching.filter((a) => !a.published).sort(byName)];
  const shown = ordered.slice(0, limit);
  const published = shown.filter((a) => a.published);
  const drafts = shown.filter((a) => !a.published);
  const startAt = Math.max(0, published.findIndex((a) => a.id === value));
  const [active, setActive] = useState(startAt);
  const current = Math.min(active, published.length - 1);
  const optionId = (agentId: string) => `${id}-opt-${agentId}`;

  const move = (to: number) => {
    const next = Math.max(0, Math.min(published.length - 1, to));
    setActive(next);
    const agent = published[next];
    if (agent) document.getElementById(optionId(agent.id))?.scrollIntoView({ block: "nearest" });
  };

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const moves: Record<string, number> = { ArrowDown: current + 1, ArrowUp: current - 1, Home: 0, End: published.length - 1 };
    if (event.key in moves) {
      event.preventDefault();
      move(moves[event.key]);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const agent = published[current];
      if (agent) onPick(agent.id);
    }
  }

  // Escape closes the list wherever focus is inside it (the search field or Show more), never only in the field.
  function onPopKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    onEscape();
  }

  const row = (agent: AgentChoice, index: number | null) => {
    const selected = agent.id === value;
    const choosable = index !== null;
    return (
      <div
        key={agent.id}
        id={optionId(agent.id)}
        role="option"
        aria-selected={selected}
        aria-disabled={choosable ? undefined : true}
        data-active={choosable && index === current ? "" : undefined}
        className="oaf-agent-picker__option"
        onMouseMove={choosable ? () => setActive(index) : undefined}
        onClick={choosable ? () => onPick(agent.id) : undefined}
      >
        <AgentRobotAvatar agentId={agent.id} robotSeed={agent.robotSeed} pictureFileId={agent.pictureFileId} size={28} />
        <span className="grid min-w-0 flex-1">
          <span className="truncate text-sm">{agent.name}</span>{" "}
          <span className="truncate text-caption text-fg-muted">
            {agent.published ? t("ds.agent_picker.published_version", { version: agent.version }) : t("ds.agent_picker.draft")}
          </span>
        </span>
        {selected && <Check aria-hidden className="text-accent" />}
      </div>
    );
  };

  const status =
    agents.length === 0
      ? t("ds.agent_picker.no_agents")
      : ordered.length === 0
        ? t("ds.agent_picker.none", { q: search.trim() })
        : t("ds.agent_picker.count", { shown: shown.length, total: ordered.length });

  return (
    <div
      id={id}
      className="oaf-agent-picker__pop"
      data-testid="agent-picker-list"
      onKeyDown={onPopKeyDown}
      // A press anywhere inside (a row, the search icon, the count, Show more) keeps focus in the search field, so the
      // list stays open: a popover closes on a press outside it or on a choice (HIG popovers.md).
      onMouseDown={(event) => {
        if (event.target !== inputRef.current) event.preventDefault();
      }}
    >
      <div className="oaf-agent-picker__search">
        <Search aria-hidden />
        <input
          type="search"
          role="combobox"
          aria-expanded="true"
          aria-controls={`${id}-list`}
          aria-activedescendant={published[current] ? optionId(published[current].id) : undefined}
          aria-autocomplete="list"
          aria-label={t("ds.agent_picker.search")}
          placeholder={t("ds.agent_picker.search")}
          autoComplete="off"
          ref={inputRef}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <div
        id={`${id}-list`}
        role="listbox"
        aria-label={label}
        className="oaf-agent-picker__list"
      >
        {published.length > 0 && (
          <div role="group" aria-labelledby={`${id}-published`}>
            <p id={`${id}-published`} className="oaf-agent-picker__group">
              {t("ds.agent_picker.published_group")}
            </p>
            {published.map((agent, index) => row(agent, index))}
          </div>
        )}
        {drafts.length > 0 && (
          <div role="group" aria-labelledby={`${id}-drafts`}>
            <p id={`${id}-drafts`} className="oaf-agent-picker__group">
              {t("ds.agent_picker.drafts_group")}
            </p>
            {drafts.map((agent) => row(agent, null))}
          </div>
        )}
      </div>
      <div className="oaf-agent-picker__foot">
        <span className="text-caption text-fg-muted" aria-live="polite">
          {status}
        </span>
        {shown.length < ordered.length && (
          <button
            type="button"
            className="oaf-agent-picker__more min-h-target"
            onClick={() => {
              setLimit((n) => n + pageSize);
              // The button goes once the last page shows: focus goes back to the search field, never to the page.
              inputRef.current?.focus();
            }}
          >
            {t("ds.agent_picker.more")}
          </button>
        )}
      </div>
    </div>
  );
}
