// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Explain** (Phase 3 Task 9a, M15 `explain` conversations; oaf-ui#102): on an agent's page and on a
 * failed run, a button that opens a conversation with the assistant about that agent or run. It is
 * **never a modal** (proposal v1 decision 20): an explanation is read with what it explains in view.
 *
 * - **On the agent page** it is a view of the Chat tab (`ExplainChatView`): it takes Chat's place in the
 *   right panel, the diagram stays beside it, and "Back to Chat" returns to the conversation, which was
 *   kept. That is how a node's read-only details open too (PATTERNS.md: a drill-in of Chat).
 * - **On a run's page** it opens beside the run (`ExplainSidePanel`): a `RightPanel`, a `BottomSheet`
 *   below 600 px, so the steps and the timeline stay in view. × and Esc close it; the page keeps it.
 *
 * Opening it starts an `explain` conversation about the target and sends one plain first question
 * ("Explain this agent", "Why did this run fail?"), so the answer starts arriving without the person
 * having to know what to ask; after that it is an ordinary conversation (`AssistantChat`). An explain
 * conversation only reads: the assistant changes nothing from here.
 *
 * **One conversation per page visit** (`ExplainSession`): the page owns it, so going back to Chat or
 * closing the panel and opening Explain again shows the same conversation instead of asking again. The
 * start runs once per session, StrictMode's second effect run included.
 *
 * This module is in the first load (the run page is): it holds the button and the session only. The
 * views, the conversation and their words load when Explain is first opened (`ExplainPanelView`).
 */
import { MessageCircleQuestion } from "lucide-react";
import { useMemo, type Ref } from "react";
import { useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import { lazyRoute } from "../../lazyRoute";
import { ASSISTANT_CONVERSE, type Conversation } from "./assistant";

addCatalogue(assistantScreenWords);

export type ExplainTarget = { kind: "agent" | "run"; id: string };

/** The one explain conversation of a page visit: started the first time it is shown, then kept. */
export class ExplainSession {
  private started: Promise<Conversation> | null = null;

  constructor(readonly target: ExplainTarget) {}

  /** The conversation, starting it with `start` the first time; a start that failed is tried again next time. */
  conversation(start: () => Promise<Conversation>): Promise<Conversation> {
    this.started ??= start().catch((thrown: unknown) => {
      this.started = null;
      throw thrown;
    });
    return this.started;
  }
}

/** The page's explain session for this target; a new one when the target changes. */
export function useExplainSession(kind: ExplainTarget["kind"], id: string): ExplainSession {
  return useMemo(() => new ExplainSession({ kind, id }), [kind, id]);
}

/** Whoever may talk to the assistant (`assistant.converse`) gets Explain; nobody else sees it. */
export function useCanExplain(): boolean {
  return useMyActions().has(ASSISTANT_CONVERSE);
}

export function ExplainButton({
  onOpen,
  expanded,
  controls,
  quiet,
  ref,
}: {
  onOpen(): void;
  /** Drawn quiet (ghost), among the actions of a one-line notice (a run's failure, `Banner` `compact`). */
  quiet?: boolean;
  /** Whether what it opens is open: only for a button that stays in view while it is. */
  expanded?: boolean;
  /** The id of what it opens, while that is on the page. */
  controls?: string;
  ref?: Ref<HTMLButtonElement>;
}) {
  const t = useT();
  if (!useCanExplain()) return null;
  return (
    <Button ref={ref} variant={quiet ? "ghost" : "secondary"} size="sm" aria-expanded={expanded} aria-controls={expanded ? controls : undefined} onClick={onOpen}>
      <MessageCircleQuestion aria-hidden />
      {t("assistant.explain.button")}
    </Button>
  );
}

/** Explain as a view of the agent page's Chat tab (load it inside a `Suspense`). */
export const ExplainChatView = lazyRoute(() => import("./ExplainPanelView").then((m) => ({ default: m.ExplainChatView })));

/** Explain beside an ordinary page, in a right panel or a bottom sheet (load it inside a `Suspense`). */
export const ExplainSidePanel = lazyRoute(() => import("./ExplainPanelView").then((m) => ({ default: m.ExplainSidePanel })));
