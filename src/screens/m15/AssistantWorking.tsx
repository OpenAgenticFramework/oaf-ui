// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **One look for "the assistant is working"** (feedback states, working A, approved 2026-12-20): the
 * conversation's waiting line, the builders' line under the diagram, the held panel's notice, the Edit
 * tab's note and the empty canvas all say it the same way, in the activity tone (never the accent):
 * a turning spinner and the words; a gerund ("The assistant is working") is followed by moving dots
 * (`ThinkingDots`), a sentence is not. Under reduced motion the spinner and the dots stand still and the
 * words say it.
 *
 * It is a polite `role="status"` unless `role={null}` (a line inside a region that already speaks).
 * Its words load with the screens that use it (`lazy/builderBusy.json`), never with the first page.
 */
import { Check, LoaderCircle } from "lucide-react";
import { useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "../../ds/cn";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { ThinkingDots } from "../../ds/patterns/ThinkingDots";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/builderBusy.json";

addCatalogue(words);

export type AssistantWorkingProps = Omit<ComponentProps<"p">, "children" | "role"> & {
  /** What is said; without it "The assistant is working". */
  children?: ReactNode;
  /** The words are a gerund that goes on (the dots follow them). False for a full sentence. Default true. */
  gerund?: boolean;
  /** `null` when an enclosing region already announces it. Default `status`. */
  role?: "status" | null;
};

export function AssistantWorking({ children, gerund = true, role = "status", className, ...rest }: AssistantWorkingProps) {
  const t = useT();
  return (
    <p
      {...rest}
      role={role ?? undefined}
      data-assistant-working=""
      className={cn("m-0 inline-flex items-start gap-inline-sm text-ui font-medium text-activity", className)}
    >
      <LoaderCircle aria-hidden data-spinner="" className="mt-0.5 size-icon-sm shrink-0 fb-spin" />
      <span>
        {children ?? t("builder_busy.assistant_working")}
        {gerund && <ThinkingDots />}
      </span>
    </p>
  );
}

/**
 * The empty canvas's mark while the assistant makes the first draft: the activity spinner at the size of
 * the picture it stands in for (`--oaf-activity-spinner-size` is the line's; this is the canvas's 32 px
 * mark). Decoration: the canvas's words say what will appear.
 */
export function AssistantWorkingMark({ className }: { className?: string }) {
  return <LoaderCircle aria-hidden data-spinner="" className={cn("size-8 text-activity fb-spin", className)} />;
}

/**
 * The agent builder's line under the diagram: Publishing (activity, the busy gerund and dots), the
 * assistant at work (never "Saving": the builder saves nothing itself), or All changes saved (success,
 * its check drawn in when it arrives). One polite status, always mounted, so each change is said.
 */
export function BuilderStateLine({ state, className }: { state: "publishing" | "working" | "saved"; className?: string }) {
  const t = useT();
  const [last, setLast] = useState(state);
  const [arrived, setArrived] = useState(false);
  if (last !== state) {
    setLast(state);
    setArrived(state === "saved");
  }
  const saved = state === "saved";
  return (
    <p
      role="status"
      data-testid="save-state"
      data-state={state}
      className={cn("m-0 inline-flex items-start gap-inline-sm text-ui font-medium", saved ? "text-success" : "text-activity", saved && arrived && "fb-enter", className)}
    >
      {saved ? (
        arrived ? (
          <DrawIcon icon={Check} className="mt-0.5 size-icon-sm shrink-0" />
        ) : (
          <Check aria-hidden className="mt-0.5 size-icon-sm shrink-0" />
        )
      ) : (
        <LoaderCircle aria-hidden data-spinner="" className="mt-0.5 size-icon-sm shrink-0 fb-spin" />
      )}
      <span>
        {saved ? t("ds.saved.all") : state === "publishing" ? t("ds.busy.publishing") : t("builder_busy.assistant_working")}
        {!saved && <ThinkingDots />}
      </span>
    </p>
  );
}
