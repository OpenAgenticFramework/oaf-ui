// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { ExternalLink, Sparkles, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useT } from "../../i18n";
import { Button } from "../components/button";

/**
 * The one box for "nothing here" and "nothing matches" (the mockups' `.oaf-empty`): `inset-lg` at the sides,
 * `stack-2xl` above and below, `stack-md` between its parts. `EmptyState`, `NoMatch` and the canvas's empty
 * card all wear it, so the same kind of message is the same size on every page.
 */
export const EMPTY_BOX =
  "flex w-full flex-col items-center gap-stack-md rounded-lg border border-dashed border-border-strong bg-surface px-inset-lg py-stack-2xl text-center";

/** The body line of an empty or no-match box: reading width, and no one-word last line. */
const EMPTY_BODY = "max-w-prose text-pretty text-ui text-fg-muted";

/**
 * M16: an empty state that teaches — what goes here — and offers the assistant (6.14). The assistant
 * lives on Home (M15), so the offer takes the person there.
 *
 * `helpHref` adds the area's help page beside the offer (audit amendment A5a). It is the second of
 * the two things somebody can do from a screen with nothing on it, and the only one that works
 * before the assistant exists.
 *
 * `icon` is an optional mark above the title (decoration: the words carry the meaning).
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
  icon?: LucideIcon;
  offerAssistant?: boolean;
  onAskAssistant?: () => void;
  helpHref?: string;
  action?: ReactNode;
}) {
  const t = useT();
  return (
    <section className={EMPTY_BOX}>
      {props.icon && <props.icon aria-hidden className="size-icon-md text-fg-muted" />}
      <h2 className="text-title font-semibold">{t(props.titleKey)}</h2>
      <p className={EMPTY_BODY}>{t(props.bodyKey)}</p>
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
          className="inline-flex items-center gap-inline-sm text-sm text-accent underline underline-offset-4"
        >
          <ExternalLink aria-hidden className="size-4" />
          {t("ds.empty.read_more")}
        </a>
      )}
    </section>
  );
}

/**
 * A list or search that matches nothing: what happened, and (in `action`) one way out. The same box as
 * `EmptyState`, for text that is already translated; never the page's title (its heading is an `h2`).
 */
export function NoMatch({ title, body, icon: Icon, action, ...rest }: { title: string; body: string; icon?: LucideIcon; action?: ReactNode; "data-testid"?: string }) {
  return (
    <section className={EMPTY_BOX} {...rest}>
      {Icon && <Icon aria-hidden className="size-icon-md text-fg-muted" />}
      <h2 className="text-title font-semibold text-fg">{title}</h2>
      <p className={EMPTY_BODY}>{body}</p>
      {action}
    </section>
  );
}

function navigateHome(): void {
  window.history.pushState(null, "", "/");
  window.dispatchEvent(new PopStateEvent("popstate"));
}
