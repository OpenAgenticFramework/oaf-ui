// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **An agent run on its workbench** (runs step 2, mockup ph3 section 6), inside the run page:
 *
 * - **Main pane**: the answer, once, at the top (`answer`), then the trace (`AgentTrace`), each step a button.
 * - **Right panel** ("This run", `RunSidePanel`; wave 2 C4b): two tabs drawn as a segmented control. Summary
 *   (`summary`), or Step while a step is chosen: under the same head as a workflow step, its calls (model calls with
 *   their model and tokens, tool calls with their state), the outside content warning when it applies, and the same
 *   Input | Output box. Events (decision 4: an agent run's engine logs come later), each event naming its step where
 *   the step changes (run-9).
 * - The main pane is as tall as the answer and the trace, up to the workbench's height (run-9).
 *
 * The selection is the page's one (`?step=<trace step id>`), as on a workflow run.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { isRunOver, type Run, type RunEvent } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { StatusBadge, type RunNodeState } from "../../ds/patterns/StatusBadge";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import stepWords from "../../i18n/lazy/runStep.json";
import { useTools } from "../m06/catalogue";
import { AgentTrace, StepDetail } from "./AgentTrace";
import { IoBox, type IoContent } from "./IoBox";
import { LlmCallRow } from "./LlmCallRow";
import { RawTimeline } from "./RawTimeline";
import { downloadText, LogTools, PanelTitle, RunSidePanel } from "./RunSidePanel";
import { announce } from "./runAnnounce";
import { focusStepOrigin, ioFor, movedByHistory, useRunSelection, type IoTab } from "./runSelection";
import { milestoneDuration, milestonesOf, shortDuration, type Milestone } from "./runSteps";
import { ANSWER_HEADING, InHeader, isEmptyValue, oneLine, RunIoRows, TITLE_CHARS, type IoRow } from "./RunIoRows";
import { RunSummaryPanel } from "./RunSummaryPanel";
import { RunWorkbench } from "./RunWorkbench";
import { Fact, FACTS_CLASS, StepPanelHead } from "./StepPanelHead";
import type { StepReveal } from "./stepReveal";
import { ToolCallRow } from "./ToolCallRow";
import type { ToolCall } from "./trace";

addCatalogue(runsScreenWords);
addCatalogue(stepWords);

type Translate = ReturnType<typeof useT>;

/** A trace step's name in words: "Used files.list", "Thinking". */
export function milestoneName(step: Milestone, t: Translate, conversationIdle = false): string {
  if (step.kind === "tool" && step.toolId !== null) return t("run_page.steps.used", { tool: step.toolId });
  if (step.kind === "waiting" && conversationIdle) return t("runs.conversation.badge");
  return t(`run_page.steps.${step.kind}`);
}

/** Where a run's end step begins: its output, else the event that ended it. */
function endIndex(events: readonly RunEvent[]): number {
  const output = events.findIndex((e) => e.type === "run.output.produced");
  if (output >= 0) return output;
  return events.findIndex((e) => /^run\.run\.(succeeded|failed|cancelled|timed_out|waiting)$/.test(e.type));
}

/** The trace step each event belongs to: the last step that had begun by then. */
export function eventSteps(milestones: readonly Milestone[], events: readonly RunEvent[]): Map<string, string> {
  const startAt = new Map<string, number>();
  const index = new Map(events.map((e, i) => [e.id, i]));
  for (const m of milestones) {
    const at = m.id === "preparing" ? 0 : m.id === "end" ? endIndex(events) : (index.get(m.id) ?? -1);
    if (at >= 0) startAt.set(m.id, at);
  }
  const starts = milestones.filter((m) => startAt.has(m.id)).map((m) => ({ id: m.id, kind: m.kind, at: startAt.get(m.id)! }));
  starts.sort((a, b) => a.at - b.at);
  // A model call's step is named by its completed event; it starts at the call's `started` event just before, which
  // belongs to it, not to the step before (review #279).
  starts.forEach((s, k) => {
    if (s.kind !== "thinking") return;
    const floor = k > 0 ? starts[k - 1].at : -1;
    for (let j = s.at - 1; j > floor; j--) {
      if (events[j].type === "run.llm_call.started") {
        s.at = j;
        break;
      }
    }
  });
  const out = new Map<string, string>();
  let k = -1;
  events.forEach((e, i) => {
    while (k + 1 < starts.length && starts[k + 1].at <= i) k += 1;
    if (k >= 0) out.set(e.id, starts[k].id);
  });
  return out;
}

/** `stopped` (a run the person cancelled) is the skipped look, as the run's own Cancelled badge is, not the failure's red. */
const STATE: Record<Milestone["state"], RunNodeState> = { done: "done", current: "running", failed: "failed", timed_out: "failed", stopped: "skipped" };

/** The id of a chosen trace step's heading: where focus goes when the step is chosen. */
const headingOf = (id: string) => `step-${id.replace(/[^a-zA-Z0-9_-]/g, "_")}`;

/** A trace step's state and time, as the trace says them ("Done · 3 s"). */
function useStepLabel(step: Milestone): string {
  const t = useT();
  const { i18n } = useTranslation();
  const ms = milestoneDuration(step);
  const words = t(`runs.status.${step.state === "current" ? "running" : step.state === "done" ? "succeeded" : step.state === "stopped" ? "cancelled" : step.state}`);
  return ms !== null ? t("run_step.timing", { state: words, time: shortDuration(ms, i18n.language) }) : words;
}

/** The head of the right panel while a trace step is chosen (`StepPanelHead`), above the panel's tabs. */
function AgentStepHead({ step, index, total, conversationIdle, onBack, onMove }: { step: Milestone; index: number; total: number; conversationIdle: boolean; onBack(): void; onMove(by: -1 | 1): void }) {
  const t = useT();
  const label = useStepLabel(step);
  return (
    <StepPanelHead
      headingId={headingOf(step.id)}
      name={milestoneName(step, t, conversationIdle)}
      kind={t(`run_page.step.kind.${step.kind}`)}
      index={index}
      total={total}
      badge={<StatusBadge state={STATE[step.state]} label={label} />}
      onBack={onBack}
      onMove={onMove}
    />
  );
}

/** The chosen trace step's body, in the right panel's Step tab (its head is `AgentStepHead`, above the tabs). */
function AgentStepPanel({
  run,
  step,
  pollMs,
  io,
  onIo,
  eventCount,
  onShowEvents,
  onGoToAnswer,
}: {
  run: Run;
  step: Milestone;
  pollMs: number;
  io: IoTab | null;
  onIo(io: IoTab): void;
  eventCount: number;
  onShowEvents(): void;
  onGoToAnswer(): void;
}) {
  const t = useT();
  const { i18n } = useTranslation();
  const tools = useTools();
  const toolName = (toolId: string) => tools.data?.find((tool) => tool.tool_id === toolId)?.name;
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "medium" });
  const calls = step.steps.filter((s): s is ToolCall => s.kind === "tool");
  const [picked, setPicked] = useState(0);
  const call = calls[Math.min(picked, calls.length - 1)];
  const dataKept = run.data_kept && !run.summary_only;
  const notKept: IoContent = { empty: t("runs.workflow.panel.data_not_kept") };
  const answerPointer: IoContent = {
    empty: (
      <>
        <span>{t("run_page.io.answer_once")}</span>
        <Button variant="link" size="sm" className="h-auto px-0" onClick={onGoToAnswer} data-testid="io-go-answer">
          {t("run_page.io.go_answer")}
        </Button>
      </>
    ),
  };
  let input: IoContent = { empty: t("run_page.io.none_here") };
  let output: IoContent = { empty: t("run_page.io.none_here") };
  if (!dataKept) input = output = notKept;
  else if (call) {
    input = call.input !== undefined ? { value: call.input } : { empty: t("run_page.io.no_input") };
    output = call.output !== undefined ? { value: call.output } : { empty: t(call.state === "running" ? "run_page.io.still_working" : "run_page.io.no_output") };
  } else if (step.kind === "preparing") {
    input = run.input ? { value: run.input } : { empty: t("run_page.io.no_input") };
  } else if (step.kind === "thinking") {
    input = output = { empty: t("run_page.io.model_call") };
  } else if (step.kind === "answered") {
    output = answerPointer;
  }
  const working = step.state === "current";
  const tab = ioFor(io, { working, hasOutput: "value" in output });
  const headingId = headingOf(step.id);
  return (
    <div className="flex flex-1 flex-col gap-stack-md p-inset-md">
      {step.startedAt && (
        <dl className={FACTS_CLASS}>
          <Fact label={t("runs.workflow.panel.started")}>{time.format(new Date(step.startedAt))}</Fact>
          {step.count > 1 && <Fact label={t("run_page.step.calls")}>{step.count}</Fact>}
        </dl>
      )}
      {step.steps.some((s) => s.kind === "llm") && (
        <ul className="grid gap-1">
          {step.steps.map((s) => (s.kind === "llm" ? <li key={s.id} className="rounded-md border border-border p-inset-sm"><LlmCallRow call={s} /></li> : null))}
        </ul>
      )}
      {calls.length > 0 && (
        <fieldset className="grid gap-1">
          <legend className="sr-only">{t("run_page.step.calls")}</legend>
          {calls.map((c, n) => (
            <label key={c.id} className="flex cursor-pointer items-start gap-2 rounded-md border border-border p-inset-sm has-checked:border-border-strong has-checked:bg-selected">
              {calls.length > 1 && <input type="radio" name={`${headingId}-call`} checked={call === c} onChange={() => setPicked(n)} className="mt-1" />}
              <ToolCallRow call={c} toolName={toolName(c.toolId)} showData={false} />
            </label>
          ))}
        </fieldset>
      )}
      {step.steps
        .filter((s) => s.kind === "child" || s.kind === "approval" || s.kind === "untrusted")
        .map((s) => (
          <StepDetail key={s.id} step={s} pollMs={pollMs} toolName={toolName} />
        ))}
      {eventCount > 0 && (
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-fg-muted" data-testid="step-event-count">
          <span>{t("run_page.step.events", { count: eventCount })}</span>
          <Button variant="link" size="sm" className="h-auto px-0 text-caption" onClick={onShowEvents}>
            {t("run_page.step.show_only_events")}
          </Button>
        </p>
      )}
      <IoBox input={input} output={output} tab={tab} onTab={onIo} />
    </div>
  );
}

/** Moves focus to the answer's heading at the top of the main pane, scrolled into view. */
function focusAnswerHeading() {
  const heading = document.getElementById(ANSWER_HEADING);
  if (!heading) return;
  heading.scrollIntoView({ block: "start" });
  heading.focus();
}

/**
 * **The agent run's Input and Result rows** in the header (ph3b, user answer 4): the input's words with a link to the
 * step that received it (its Input tab); the result as a short line with a link that moves focus to the Answer
 * heading at the top of the main pane. The answer's text is never repeated here (user answer 5).
 */
function AgentIoRows({
  run,
  milestones,
  names,
  selected,
  answerShown,
  onFollow,
  onGoToAnswer,
}: {
  run: Run;
  /** The main pane shows an answer under its heading: the only case the row says "Answered" and links to it. */
  answerShown: boolean;
  milestones: readonly Milestone[];
  names: ReadonlyMap<string, string>;
  selected: string | null;
  onFollow(id: string, io: "input" | "output"): void;
  onGoToAnswer(): void;
}) {
  const t = useT();
  const first = milestones[0];
  const words = oneLine(run.input);
  const input: IoRow = {
    value: words ?? t(isEmptyValue(run.input) ? "run_page.io_rows.no_input" : "run_page.io_rows.no_words"),
    full: oneLine(run.input, TITLE_CHARS) ?? undefined,
    link: first
      ? {
          name: names.get(first.id) ?? first.id,
          label: t("run_page.io_rows.input_link", { step: names.get(first.id) ?? first.id }),
          href: `?step=${encodeURIComponent(first.id)}&io=input`,
          onFollow: () => onFollow(first.id, "input"),
          current: selected === first.id,
          testId: "run-io-input-link",
        }
      : undefined,
  };
  const answered = milestones.find((m) => m.kind === "answered" && m.state === "done");
  const kept = run.data_kept && !run.summary_only;
  let result: IoRow;
  if (answerShown) {
    const answer = t("run_page.io_rows.answer");
    result = {
      value: t("run_page.io_rows.answered"),
      link: { name: answer, label: t("run_page.io_rows.answer_link"), href: `#${ANSWER_HEADING}`, onFollow: onGoToAnswer, arrow: "down", testId: "run-io-result-link" },
    };
  } else if (answered && !kept) {
    result = { value: t("run_page.io_rows.answered_not_kept") };
  } else if (isRunOver(run)) {
    result = { wait: t("run_page.io_rows.no_answer") };
  } else {
    result = { wait: t("run_page.io_rows.appears_answer") };
  }
  return <RunIoRows input={input} result={result} />;
}

export function AgentRunView({
  run,
  events,
  pollMs,
  conversationIdle,
  answer,
  answered,
  summary,
  reveal,
  error,
}: {
  run: Run;
  events: readonly RunEvent[];
  pollMs: number;
  conversationIdle: boolean;
  /** The answer and what came with it, shown once at the top of the main pane. */
  answer: ReactNode;
  /** `answer` shows an answer under its heading (not only files or a "no answer" line). */
  answered: boolean;
  summary: ReactNode;
  reveal?: StepReveal | null;
  error: boolean;
}) {
  const t = useT();
  const milestones = useMemo(() => milestonesOf(run, events), [run, events]);
  const owners = useMemo(() => eventSteps(milestones, events), [milestones, events]);
  const names = useMemo(() => new Map(milestones.map((m) => [m.id, milestoneName(m, t, conversationIdle)])), [milestones, t, conversationIdle]);
  const selection = useRunSelection();
  const at = selection.step === null ? -1 : milestones.findIndex((m) => m.id === selection.step);
  const step = at >= 0 ? milestones[at] : null;
  const selected = step?.id ?? null;
  const [only, setOnly] = useState(false);
  const [wrap, setWrap] = useState(true);
  // The right panel's tab: a step chosen opens its Step tab (the first); "Show only these" opens Events.
  const [panelTab, setPanelTab] = useState("summary");
  // A failure's "Show in timeline" pressed here opens Events, where its rows are marked; a new request while
  // rendering. An address's `?step=` names a trace step to show: its Step tab.
  const revealN = reveal?.pressed ? `${reveal.step}:${reveal.n}` : null;
  const [revealSeen, setRevealSeen] = useState<string | null>(null);
  if (revealN !== revealSeen) {
    setRevealSeen(revealN);
    if (revealN !== null) setPanelTab("events");
  }

  // The tab a step was chosen from: Back goes back to it, where focus returns to what chose it.
  const fromTab = useRef("summary");
  const opener = useRef<HTMLElement | null>(null);
  const focusPanel = useRef(false);
  const focusBack = useRef(false);
  const focusAnswer = useRef(false);
  const choose = useCallback(
    (id: string) => {
      if (selection.step === null) {
        if (document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
        fromTab.current = panelTab;
      }
      focusPanel.current = true;
      setPanelTab("summary");
      selection.select(id);
    },
    [selection, panelTab],
  );
  const back = useCallback(() => {
    focusBack.current = true;
    selection.clear();
  }, [selection]);
  // What was shown before, to say the change and to find what opened it after the browser's Back.
  const shown = useRef(selected);
  useEffect(() => {
    const was = shown.current;
    shown.current = selected;
    if (selected === was) return;
    if (selected !== null) {
      announce(t("run_page.announce.step", { name: names.get(selected) ?? selected, n: at + 1, total: milestones.length }));
      if (focusPanel.current || movedByHistory()) document.getElementById(headingOf(selected))?.focus();
      focusPanel.current = false;
      return;
    }
    announce(t("run_page.announce.summary"));
    setPanelTab(fromTab.current);
    fromTab.current = "summary";
    if (focusAnswer.current) {
      // "Answer" from a step that hid the main pane: the step let go, the answer's heading takes focus.
      focusAnswer.current = false;
      focusAnswerHeading();
    } else if (focusBack.current || movedByHistory()) {
      if (was !== null) focusStepOrigin(was, opener.current);
      else opener.current?.focus();
      opener.current = null;
    }
    focusBack.current = false;
    // Only on a change of the chosen step; the words are read then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);
  // Under 960 px a chosen step is pushed in place of the main pane, which hides the answer: back to the run's
  // summary first (as the step's Back does), then the answer's heading takes focus.
  const goToAnswer = () => {
    const heading = document.getElementById(ANSWER_HEADING);
    if (!heading) return;
    if (selection.step !== null && heading.getClientRects().length === 0) {
      focusAnswer.current = true;
      selection.clear();
      return;
    }
    focusAnswerHeading();
  };

  const stepOf = useCallback(
    (event: RunEvent) => {
      const id = owners.get(event.id);
      return id === undefined ? null : { id, label: names.get(id) ?? id };
    },
    [owners, names],
  );
  const eventCount = selected === null ? 0 : events.filter((e) => owners.get(e.id) === selected).length;
  const title = t("run_page.log.events");

  const main = (
    <div className="oaf-bench-scroll grid content-start gap-stack-lg p-inset-md" data-pane-stop="" tabIndex={-1}>
      {answer}
      <AgentTrace run={run} events={events} pollMs={pollMs} conversationIdle={conversationIdle} selected={selected} onSelect={choose} />
    </div>
  );
  const panelHeading = step ? headingOf(step.id) : "run-panel-title";
  const side = (
    <RunSidePanel
      headingId={panelHeading}
      head={
        step ? (
          <AgentStepHead
            step={step}
            index={at}
            total={milestones.length}
            conversationIdle={conversationIdle}
            onBack={back}
            onMove={(by) => {
              const next = milestones[at + by];
              if (next) {
                focusPanel.current = true;
                selection.select(next.id);
              }
            }}
          />
        ) : (
          <PanelTitle id={panelHeading} />
        )
      }
      tab={panelTab}
      onTab={setPanelTab}
      testId={step ? "agent-step-panel" : undefined}
      node={step?.id}
      tabs={[
        step
          ? {
              id: "summary",
              label: t("run_page.panel.step"),
              content: (
                <AgentStepPanel
                  key={step.id}
                  run={run}
                  step={step}
                  pollMs={pollMs}
                  io={selection.io}
                  onIo={selection.setIo}
                  eventCount={eventCount}
                  onShowEvents={() => {
                    setOnly(true);
                    setPanelTab("events");
                    announce(t("run_page.announce.only_events", { count: eventCount, name: names.get(step.id) ?? step.id }));
                    requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-testid=run-events]")?.focus());
                  }}
                  onGoToAnswer={goToAnswer}
                />
              ),
            }
          : {
              id: "summary",
              label: t("run_page.panel.summary"),
              content: <RunSummaryPanel hint={t("run_page.summary.hint_agent")}>{summary}</RunSummaryPanel>,
            },
        {
          id: "events",
          label: title,
          count: events.length,
          tools: (
            <LogTools
              tab="events"
              only={only && selected !== null}
              onOnly={setOnly}
              canOnly={selected !== null}
              wrap={wrap}
              onWrap={setWrap}
              onDownload={() => downloadText("run-events.txt", events.map((e) => [e.time, e.type, names.get(owners.get(e.id) ?? "") ?? ""].filter(Boolean).join("  ")).join("\n"))}
            />
          ),
          content: <RawTimeline run={run} events={events} error={error} reveal={reveal} stepOf={stepOf} selected={selected} only={only} wrap={wrap} onSelect={choose} />,
        },
      ]}
    />
  );
  // A header link (ph3b): the step it names, on the tab that holds the value.
  const followFromHeader = (id: string, io: "input" | "output") => {
    selection.setIo(io);
    if (id === selected) {
      // The step already chosen: the page says it again and its heading takes focus (review #280 P3-2).
      announce(t("run_page.announce.step", { name: names.get(id) ?? id, n: at + 1, total: milestones.length }));
      setPanelTab("summary");
      document.getElementById(headingOf(id))?.focus();
      return;
    }
    choose(id);
  };
  return (
    <>
      <InHeader which="io">
        <AgentIoRows run={run} answerShown={answered} milestones={milestones} names={names} selected={selected} onFollow={followFromHeader} onGoToAnswer={goToAnswer} />
      </InHeader>
      <RunWorkbench main={main} side={side} pushed={step !== null} onEscape={back} fit />
    </>
  );
}
