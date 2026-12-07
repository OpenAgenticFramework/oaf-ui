// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { ExternalLink, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import { useT } from "../../i18n";
import { Button } from "../components/button";

/**
 * M16: an empty state that teaches — what goes here — and offers the assistant (6.14). The assistant
 * lives on Home (M15), so the offer takes the person there.
 *
 * `helpHref` adds the area's help page beside the offer (audit amendment A5a). It is the second of
 * the two things somebody can do from a screen with nothing on it, and the only one that works
 * before the assistant exists.
 *
 * `action` is the third: the one thing that would actually fill this screen, when the screen knows
 * what that is. An empty state that names the missing step is better than one that can only send
 * somebody to read about it.
 *
 * **It is never the page's title.** Its heading is an `h2` under the page's own `PageHeader`, so a
 * list with nothing in it is still visibly that page, and it fills the page's width like any card.
 */
export function EmptyState(props: {
  titleKey: string;
  bodyKey: string;
  offerAssistant?: boolean;
  onAskAssistant?: () => void;
  helpHref?: string;
  action?: ReactNode;
}) {
  const t = useT();
  return (
    <section className="flex w-full flex-col items-center gap-3 rounded-lg border border-dashed border-border-strong bg-surface p-8 text-center">
      <h2 className="text-lg font-semibold">{t(props.titleKey)}</h2>
      <p className="max-w-prose text-sm text-fg-muted">{t(props.bodyKey)}</p>
      {props.action}
      {props.offerAssistant && (
        <Button variant="secondary" onClick={props.onAskAssistant ?? (() => navigateHome())}>
          <Sparkles aria-hidden />
          {t("ds.empty.ask_assistant")}
        </Button>
      )}
      {props.helpHref && (
        <a
          href={props.helpHref}
          target="_blank"
          // `noreferrer` as well as `noopener`: an external page has no business learning which
          // screen of somebody's installation they came from.
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-sm text-accent underline underline-offset-4"
        >
          <ExternalLink aria-hidden className="size-4" />
          {t("ds.empty.read_more")}
        </a>
      )}
    </section>
  );
}

function navigateHome(): void {
  window.history.pushState(null, "", "/");
  window.dispatchEvent(new PopStateEvent("popstate"));
}
