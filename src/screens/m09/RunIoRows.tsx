// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The run header's Input and Result rows** (runs step 2b, ph3b answer 4): a labelled row for each, with a one-line
 * excerpt of the value and a link to the one place that holds it in full: the step whose box shows it, or the
 * answer at the top of the main pane. While the value does not exist yet the row says when it will, with no link.
 *
 * The user's decisions (2026-12-24, ph3b answers), all kept in this component:
 * - two rows below 960 px of viewport, ONE line from 960 px (wave 2 M1, the user's answer of 2026-12-28: it was
 *   1600 px; the run's first screen keeps the workbench higher);
 * - each link shows the step's name only, bordered, with an arrow; its accessible name is longer and starts with
 *   the row's label ("Input: open the step start");
 * - the links are compact for a fine pointer. HIG first (TOKENS.md "Sizes") replaced their 24 px: each is drawn
 *   `h-control-sm` (28; 44 under 600 px or with touch) and has the 44 px region (`hit-target`) at every pointer.
 *
 * The header places the rows (`RunHeaderSlots`); the workflow and agent views fill them.
 */
import { ArrowDown, ArrowRight, CircleDashed } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { createPortal } from "react-dom";
import { createContext, useContext } from "react";
import { cn } from "../../ds/cn";
import { useT } from "../../i18n";
import { masked } from "./payload";

/** The id of the answer's heading: one answer per page, so the header's "Answer" link can point at it. */
export const ANSWER_HEADING = "run-answer-heading";

/** Where a row's link goes: a step (a real address, so a new tab works) or the answer heading. */
export interface IoRowLink {
  /** The visible words: the step's name, or "Answer". */
  name: string;
  /** The accessible name; it starts with `name` (WCAG 2.5.3). */
  label: string;
  href: string;
  /** A plain click: select in place (the address changes through the selection). */
  onFollow(): void;
  /** The step it points at is the chosen one. */
  current?: boolean;
  /** "down" for the answer, which is on this page above. */
  arrow?: "right" | "down";
  testId: string;
}

export type IoRow = { value: string; full?: string; link?: IoRowLink } | { wait: string };

/** How long a row's excerpt may be before it is cut (the full text is in its tooltip). */
const ROW_CHARS = 160;
/** How long the tooltip's line may be: the whole line of any value a person reads, not a whole file. */
export const TITLE_CHARS = 2000;

/** A run's id as the service makes them, which a header line never shows (review #280 P2-4). */
const RUN_ID = /^run_[A-Za-z0-9]+$/;
/** Fields of an agent step's output item that hold no words: the files it kept and the run that answered. */
const HIDDEN_FIELDS: ReadonlySet<string> = new Set(["files", "run"]);

/** For the JSON fallback: no `files` or `run` field and no run id at any depth. */
function hideIds(key: string, value: unknown): unknown {
  return HIDDEN_FIELDS.has(key) || (typeof value === "string" && RUN_ID.test(value)) ? undefined : value;
}

/**
 * One line of a value, for a header row: a string as it is; an object by its message or its one string, the value
 * of its one field, else its plain fields as "name value" joined by " · ", else its JSON. Masked like every payload; never more than a line,
 * cut at `max` characters: `ROW_CHARS` for the row, `TITLE_CHARS` for the tooltip that holds the whole line.
 */
export function oneLine(value: unknown, max: number = ROW_CHARS): string | null {
  const safe = masked(value);
  let text: string | null = null;
  if (typeof safe === "string") text = RUN_ID.test(safe) ? null : safe;
  else if (typeof safe === "number" || typeof safe === "boolean") text = String(safe);
  else if (Array.isArray(safe)) text = safe.length === 0 ? null : safe.map((v) => oneLine(v, max)).filter(Boolean).join(" · ");
  else if (safe && typeof safe === "object") {
    const entries = Object.entries(safe as Record<string, unknown>);
    const strings = entries.filter(([, v]) => typeof v === "string");
    const answer = (safe as Record<string, unknown>).answer;
    if (typeof (safe as Record<string, unknown>).message === "string") text = (safe as Record<string, string>).message;
    // An agent step's output item (`{answer, data, files, run}`, M08): its answer is the line (review #280 P2-4).
    else if (typeof answer === "string" && answer.trim() !== "") text = answer;
    else if (entries.length === 1 && strings.length === 1 && !HIDDEN_FIELDS.has(entries[0][0])) text = oneLine(strings[0][1], max);
    // A wrapper (`{data: {...}}`, `{main: [...]}`): its one value. A lone number or yes/no keeps its name below.
    else if (entries.length === 1 && (entries[0][1] === null || typeof entries[0][1] === "object")) text = oneLine(entries[0][1], max);
    else {
      // Never a raw id: a run's id, or the files and run an agent step names, are not words for a person.
      const plain = entries.filter(([k, v]) => !HIDDEN_FIELDS.has(k) && (typeof v === "number" || typeof v === "boolean" || (typeof v === "string" && !RUN_ID.test(v))));
      const rest = entries.filter(([k, v]) => !HIDDEN_FIELDS.has(k) && !(typeof v === "string" && RUN_ID.test(v)));
      if (plain.length === 1 && typeof plain[0][1] === "string") text = plain[0][1];
      else text = plain.length > 0 ? plain.map(([k, v]) => `${k} ${String(v)}`).join(" · ") : rest.length > 0 ? JSON.stringify(Object.fromEntries(rest), hideIds) : null;
    }
  }
  const line = text?.replace(/\s+/g, " ").trim();
  if (!line) return null;
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

/** Whether a value holds nothing to say: nothing, an empty string, or objects and lists of nothing (`[{}]`). */
export function isEmptyValue(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.every(isEmptyValue);
  if (typeof value === "object") return Object.values(value as Record<string, unknown>).every(isEmptyValue);
  return false;
}

function RowLink({ link }: { link: IoRowLink }) {
  const Arrow = link.arrow === "down" ? ArrowDown : ArrowRight;
  const follow = (e: MouseEvent<HTMLAnchorElement>) => {
    // A new tab or window keeps the address; only a plain click selects in place.
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    link.onFollow();
  };
  return (
    <a
      href={link.href}
      onClick={follow}
      aria-label={link.label}
      title={link.label}
      aria-current={link.current ? "true" : undefined}
      data-testid={link.testId}
      className={cn(
        "inline-flex min-h-control-sm max-w-full min-w-0 items-center hit-target gap-1 rounded-sm border border-border-strong bg-surface px-inline-sm py-1 text-start text-caption font-semibold text-accent sm:shrink-0",
        "hover:border-border-strong hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        "aria-[current=true]:border-fg aria-[current=true]:bg-selected aria-[current=true]:shadow-[inset_0_0_0_1px_var(--oaf-color-fg)] forced-colors:border-[LinkText] forced-colors:text-[LinkText]",
      )}
    >
      <span className="min-w-0 wrap-anywhere underline underline-offset-2">{link.name}</span>
      <Arrow aria-hidden className="size-icon-sm flex-none" />
    </a>
  );
}

/** The two rows, as a description list named "Run input and result". */
export function RunIoRows({ input, result }: { input: IoRow; result: IoRow }) {
  const t = useT();
  const row = (label: string, r: IoRow, testId: string) => (
    // The label beside its value at every width (the wave 2 mockup's phone too), on the value's first line.
    <div className="grid min-w-0 grid-cols-[3.5rem_minmax(0,1fr)] items-baseline gap-x-2 gap-y-0.5 py-0.5 sm:min-h-control-sm sm:grid-cols-[3.5rem_minmax(0,auto)] sm:items-center sm:py-0 desktop:max-w-[50%]" data-testid={testId}>
      <dt className="text-caption font-semibold text-fg-muted">{label}</dt>
      <dd className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 sm:flex-nowrap">
        {"wait" in r ? (
          <span className="inline-flex min-w-0 items-center gap-1 text-sm text-fg-muted" data-testid={`${testId}-wait`}>
            <CircleDashed aria-hidden data-drop-icon="" className="size-icon-sm flex-none" />
            <span className="min-w-0 wrap-anywhere">{r.wait}</span>
          </span>
        ) : (
          <>
            <span title={r.full ?? r.value} className="line-clamp-2 max-w-[80ch] min-w-0 text-sm wrap-anywhere text-fg sm:line-clamp-none sm:truncate" data-testid={`${testId}-value`}>
              {r.value}
            </span>
            {r.link && <RowLink link={r.link} />}
          </>
        )}
      </dd>
    </div>
  );
  return (
    // Two rows; from 960 px of viewport both on one line (wave 2 M1), each at most half of it. The rows
    // sit `hit-gap-sm` apart, so the two links' 44 px regions meet without overlapping (TOKENS.md "Sizes").
    <dl aria-label={t("run_page.io_rows.label")} className="grid gap-y-hit-sm desktop:flex desktop:items-center desktop:gap-x-8" data-testid="run-io-rows">
      {row(t("run_page.io_rows.input"), input, "run-io-input")}
      {row(t("run_page.io_rows.result"), result, "run-io-result")}
    </dl>
  );
}

/**
 * The places in the run header the views fill: the Input / Result rows under the title, and the progress under the
 * actions (ph3b). The header owns where they are; a view owns what is in them, from data only it has (the
 * workflow's steps are read inside its lazily loaded view).
 */
export interface RunHeaderSlots {
  io: HTMLElement | null;
  progress: HTMLElement | null;
}

export const RunHeaderSlotsContext = createContext<RunHeaderSlots>({ io: null, progress: null });

/** Renders `children` in the header's slot `which`, once the header has drawn it. */
export function InHeader({ which, children }: { which: keyof RunHeaderSlots; children: ReactNode }) {
  const slot = useContext(RunHeaderSlotsContext)[which];
  return slot ? createPortal(children, slot) : null;
}
