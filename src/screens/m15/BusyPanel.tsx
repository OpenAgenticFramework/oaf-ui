// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The builder's target panel, locked while the assistant works on it** (OpenAgenticFramework#624).
 * The agent's profile or the workflow editor stayed fully usable during a build, so a person could
 * edit a field or press Publish mid-turn and race the assistant's own edits.
 *
 * - While a turn is in progress (`working`) or the run waits on a person's approval (`approval`),
 *   what is inside is **inert**: no click, no keyboard focus, nothing a screen reader offers as
 *   usable. It is dimmed, and a line over it says why, announced politely (`role="status"`).
 * - **Approval cards are not inside it**: the builders draw them above the panel, so Approve and
 *   Reject stay usable while the rest is held.
 * - With neither, it is the panel as it was, and it changes back the moment the turn ends.
 *
 * Only the lazy builder routes import this, so it and its words load with them, not with the first
 * page (`lazy/builderBusy.json`).
 */
import { Hand } from "lucide-react";
import type { ReactNode } from "react";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/builderBusy.json";
import { useT } from "../../i18n";
import { awaitsAnswer } from "./AssistantChat";
import { AssistantWorking } from "./AssistantWorking";
import { unstoredOf, useTurns, type Conversation } from "./assistant";

addCatalogue(words);

export type BusyState = "working" | "approval" | null;

/**
 * What holds the panel: a turn of `conversation` still owes an answer (read from the turns the chat
 * keeps reading, so this asks the service nothing of its own), or a request is waiting for the person.
 */
export function useBusyState(conversation: Conversation, waitingForPerson: boolean): BusyState {
  const turns = useTurns(conversation.id, () => false);
  if (waitingForPerson) return "approval";
  // Turns not read yet, or not readable: a turn may be running, so the panel is held until they
  // say otherwise. Not knowing is not "nothing owed".
  const owed = turns.data === undefined || awaitsAnswer(turns.data, unstoredOf(conversation.id));
  if (conversation.state === "open" && owed) return "working";
  return null;
}

export function BusyPanel({ state, children }: { state: BusyState; children: ReactNode }) {
  const t = useT();
  return (
    <div className="relative" data-testid="busy-panel" data-busy={state ?? "no"}>
      <div inert={state !== null} aria-busy={state === "working"} className={state ? "opacity-50 select-none" : undefined}>
        {children}
      </div>
      {state && (
        <div className="pointer-events-none absolute inset-0 flex items-start justify-center pt-6">
          {/* Working: the assistant-at-work look on the activity tint. Approval: the solid Needs you look. */}
          {state === "working" ? (
            <AssistantWorking data-testid="busy-status" className="fb-enter rounded-md border border-activity-border bg-activity-bg px-3 py-2 shadow-md">
              {t("builder_busy.working")}
            </AssistantWorking>
          ) : (
            <p role="status" data-testid="busy-status" className="fb-enter m-0 flex items-center gap-inline-sm rounded-md bg-needs-you px-3 py-2 text-ui font-medium text-fg-on-needs-you shadow-md">
              <Hand aria-hidden className="size-icon-sm shrink-0" />
              {t("builder_busy.approval")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
