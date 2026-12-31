// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The chat while its run waits on the person**: the request's title, as its card says it, and the
 * way to the card, which is in another pane. The run goes no further until it is answered, so the
 * chat never says the assistant is working meanwhile, and Send stays held: a message would not be
 * read until the card is answered. Rejecting the card is how to ask the assistant something else
 * first, and the chat says so (OpenAgenticFramework#779). Each request is marked with the solid Needs
 * you badge.
 */
import { Button } from "../../ds/components/button";
import { MOBILE_QUERY } from "../../ds/components/layoutShared";
import { showPane } from "../../ds/patterns/SplitPanes";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/waitingForYou.json";
import { connectionKindOf } from "../m09/connectionForm";
import type { PendingAction } from "../m09/PendingActions";
import { useCardTitle } from "./cardTitle";
import { scrollerOf } from "./panelScroller";

addCatalogue(words);

export function WaitingForYou({ actions }: { actions: readonly PendingAction[] }) {
  const t = useT();
  return (
    <div role="status" data-testid="waiting-for-you" className="grid gap-1 text-sm text-fg">
      {actions.map((action) => (
        <p key={action.id} className="flex flex-wrap items-baseline gap-x-inline-sm gap-y-stack-xs">
          {/* The one solid status, its slow ring stopped once seen (StatusBadge's Needs you). */}
          <StatusBadge state="waiting_for_person" label={t("ds.needs_you")} className="self-center" />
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

function CardLink({ action }: { action: PendingAction }) {
  const t = useT();
  const title = useCardTitle(action);
  return (
    <Button variant="link" className="h-auto px-0 text-left whitespace-normal underline wrap-anywhere" onClick={() => showCard(action.id)}>
      {connectionKindOf(action) !== null ? t("waiting_for_you.connection") : title}
    </Button>
  );
}

/**
 * Brings the card of the request on screen, its pane first when the panes are tabs, and moves there. Centred,
 * except on a phone's sheet, where it is brought from its start: a card taller than the dock it sits in,
 * centred there, would open on its middle with its title out of sight (review of oaf-ui#349). Wider panels
 * keep the centring they had (review of #360), unless the card is as tall as their view.
 */
function showCard(actionId: string): void {
  showPane("main");
  const card = document.querySelector<HTMLElement>(`[data-action="${CSS.escape(actionId)}"]`);
  // A wider panel too, when the card is as tall as the view it scrolls in (a short window, oaf-ui#352).
  const view = card?.closest<HTMLElement>(".oaf-panel-view");
  // The box that scrolls is the panel itself when the view is at its floor (oaf-ui#405).
  const scroller = view ? scrollerOf(view) : null;
  const tall = !!card && !!scroller && card.offsetHeight >= scroller.clientHeight;
  card?.scrollIntoView({ block: window.matchMedia(MOBILE_QUERY).matches || tall ? "start" : "center" });
  card?.focus({ preventScroll: true });
}
