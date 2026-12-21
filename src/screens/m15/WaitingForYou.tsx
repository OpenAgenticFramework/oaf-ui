// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The chat while its run waits on the person**: the request's title, as its card says it, and the
 * way to the card, which is in another pane. The run goes no further until it is answered, so the
 * chat never says the assistant is working meanwhile, and Send stays held: a message would not be
 * read until the card is answered. Rejecting the card is how to ask the assistant something else
 * first, and the chat says so (OpenAgenticFramework#779). Each request is marked with the solid Needs
 * you pill.
 */
import { Hand } from "lucide-react";
import { Button } from "../../ds/components/button";
import { cn } from "../../ds/cn";
import { showPane } from "../../ds/patterns/SplitPanes";
import { useSeen } from "../../ds/patterns/useSeen";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/waitingForYou.json";
import { connectionKindOf } from "../m09/connectionForm";
import type { PendingAction } from "../m09/PendingActions";
import { useCardTitle } from "./cardTitle";

addCatalogue(words);

export function WaitingForYou({ actions }: { actions: readonly PendingAction[] }) {
  const t = useT();
  return (
    <div role="status" data-testid="waiting-for-you" className="grid gap-1 text-sm text-fg">
      {actions.map((action) => (
        <p key={action.id} className="flex flex-wrap items-baseline gap-x-inline-sm gap-y-stack-xs">
          <NeedsYouPill />
          <span>{t("waiting_for_you.line")}</span>
          <CardLink action={action} />
        </p>
      ))}
      {/* Send stays held while a card waits (OpenAgenticFramework#779): the run is parked on the card and
          reads no message until it is answered, so the way out is said here, beside the held box. */}
      <p className="text-fg-muted">{t("waiting_for_you.hint")}</p>
    </div>
  );
}

/**
 * The Needs you mark (feedback states, waiting on a person B): the one solid status, a hand and the
 * words, with a slow ring that stops once the person has seen it (`useSeen`); a still 3 px ring under
 * reduced motion. The same look as the run badge's Needs you.
 */
export function NeedsYouPill({ className }: { className?: string }) {
  const t = useT();
  const { ref } = useSeen<HTMLSpanElement>();
  return (
    <span
      ref={ref}
      data-needs-you=""
      className={cn(
        "fb-ring-attention inline-flex items-center gap-inline-xs self-center rounded-pill bg-needs-you px-2 py-0.5 text-xs font-medium text-fg-on-needs-you [--fb-tone:var(--oaf-color-needs-you)]",
        className,
      )}
    >
      <Hand aria-hidden className="size-3.5 shrink-0" />
      {t("ds.needs_you")}
    </span>
  );
}

function CardLink({ action }: { action: PendingAction }) {
  const t = useT();
  const title = useCardTitle(action);
  return (
    <Button variant="link" className="h-auto px-0 text-left whitespace-normal underline wrap-anywhere" onClick={() => showCard(action.id)}>
      {connectionKindOf(action) !== null ? t("waiting_for_you.connection") : title}
    </Button>
  );
}

/** Brings the card of the request on screen, its pane first when the panes are tabs, and moves there. */
function showCard(actionId: string): void {
  showPane("main");
  const card = document.querySelector<HTMLElement>(`[data-action="${CSS.escape(actionId)}"]`);
  card?.scrollIntoView({ block: "center" });
  card?.focus({ preventScroll: true });
}
