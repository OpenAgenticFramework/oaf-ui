// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { ExternalLink, Sparkles, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useT } from "../../i18n";
import { Button } from "../components/button";
import { cn } from "../cn";
import { Illustration, type IllustrationName } from "../illustration";
import "./notices.css";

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
 * `illustration` is the drawing above the title (`Illustration`, TOKENS.md "Illustrations"): decoration, the
 * words carry the meaning. An area names its own (`runs`, `agents`, `workflows`, `connections`, `templates`,
 * `needsYou`); without one it is `empty`, a list with no rows yet. It draws in once, left to right
 * (`duration-illustrate` 640 ms); under reduced motion it is simply drawn. `draw={false}` keeps it still where the
 * empty state is the screen's normal, often seen state (the Needs you inbox, Runs): `motion.md` › Providing feedback, "In
 * apps, generally avoid adding motion to UI interactions that occur frequently."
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
  illustration?: IllustrationName;
  draw?: boolean;
  offerAssistant?: boolean;
  onAskAssistant?: () => void;
  helpHref?: string;
  action?: ReactNode;
}) {
  const t = useT();
  return (
    <section className={EMPTY_BOX}>
      <Illustration name={props.illustration ?? "empty"} draw={props.draw ?? true} />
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
          className="inline-flex min-h-control-sm items-center gap-inline-sm text-sm text-accent underline underline-offset-4 hit-target"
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
 * Its drawing is `noMatch` (a list and a search that found nothing) unless `illustration` says otherwise. `onClearSearch` adds
 * "Clear search" (feedback states, empty: no results). The sentence a screen reader hears comes from
 * `NoMatchStatus`, which the list keeps mounted beside its search box.
 */
export function NoMatch({
  title,
  body,
  illustration = "noMatch",
  action,
  onClearSearch,
  ...rest
}: {
  title: string;
  body: string;
  illustration?: IllustrationName;
  action?: ReactNode;
  onClearSearch?: () => void;
  "data-testid"?: string;
}) {
  const t = useT();
  return (
    <section className={EMPTY_BOX} {...rest}>
      <Illustration name={illustration} draw={false} />
      <h2 className="text-title font-semibold text-fg">{title}</h2>
      <p className={EMPTY_BODY}>{body}</p>
      {(action || onClearSearch) && (
        <div className="flex flex-wrap justify-center gap-inline-sm">
          {onClearSearch && (
            <Button variant="secondary" onClick={onClearSearch}>
              <X aria-hidden />
              {t("ds.no_match.clear_search")}
            </Button>
          )}
          {action}
        </div>
      )}
    </section>
  );
}

/** How long a search must rest before "Nothing matches" is said: no announcement per keystroke. */
export const NO_MATCH_DEBOUNCE_MS = 500;

/**
 * One polite `role="status"` per list, **mounted empty** with the list so a screen reader hears it
 * when it fills: once the search has rested `NO_MATCH_DEBOUNCE_MS` and matches nothing, it says the
 * no-match sentence (`sentence`, else "Nothing matches “{query}”."); otherwise it is empty. Visually
 * hidden: the `NoMatch` box is what the eye reads.
 */
export function NoMatchStatus({ query, matches, sentence, className }: { query: string; matches: number; sentence?: string; className?: string }) {
  const t = useT();
  const said = query.trim() !== "" && matches === 0 ? (sentence ?? t("ds.no_match.sentence", { query: query.trim() })) : "";
  const [text, setText] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setText(said), said ? NO_MATCH_DEBOUNCE_MS : 0);
    return () => clearTimeout(id);
  }, [said]);
  return (
    <p role="status" data-testid="no-match-status" className={cn("sr-only", className)}>
      {text}
    </p>
  );
}

function navigateHome(): void {
  window.history.pushState(null, "", "/");
  window.dispatchEvent(new PopStateEvent("popstate"));
}
