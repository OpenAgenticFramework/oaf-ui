// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The blocked look** (feedback states, d-state blocked B, approved 2026-12-20; its tile is a drawing since
 * the illustrations, TOKENS.md "Illustrations"): a page that cannot show what was asked for. A line drawing
 * (`blocked`: the steps reach a lock; `notFound`: the edge breaks off) draws in once, then a word in the
 * blocked tone with its icon ("Can't open"), the page's `h1`, a muted hint and the ways out. The drawing is
 * decoration in the neutral tint: the state is the word, its icon and its tone. Under reduced motion it is
 * simply there.
 *
 * It is a page, not an interruption: no live region and no alert; the `h1` is the message.
 *
 * This module and its words load with the screens that use it (an unknown address, an agent, a
 * workflow, a run or a request that cannot be opened), not with the first page.
 */
import { ArrowLeft, Check, Copy, House, Lock, MapPinOff, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "../ds/components/button";
import { Illustration, type IllustrationName } from "../ds/illustration";
import { drawIconRef } from "../ds/patterns/Banner";
import { useCopy } from "../ds/patterns/copy";
import { Page, PageHeader } from "../ds/patterns/Page";
import { cn } from "../ds/cn";
import { useT } from "../i18n";
import { addCatalogue } from "../i18n/lazy";
import words from "../i18n/lazy/blocked.json";
import { Link, navigate } from "./router";

addCatalogue(words);

export function BlockedState({
  icon: Icon = Lock,
  illustration = "blocked",
  word,
  title,
  hint,
  actions,
  className,
  ...rest
}: {
  /** The word's mark: a lock (can't open, the default), a crossed-out pin (not found). */
  icon?: LucideIcon;
  /** The drawing above the word: `blocked` (the steps reach a lock, the default) or `notFound` (the edge breaks off). */
  illustration?: Extract<IllustrationName, "blocked" | "notFound">;
  /** The short word beside the tone's icon, above the title ("Can't open"). */
  word: string;
  title: string;
  hint: ReactNode;
  /** The ways out (a link back to the list, Go to Home, Back, Copy link). */
  actions?: ReactNode;
  className?: string;
  "data-testid"?: string;
}) {
  return (
    <div data-blocked="" className={cn("grid justify-items-start gap-stack-md", className)} {...rest}>
      <Illustration name={illustration} />
      <span className="inline-flex items-center gap-inline-xs text-caption font-medium text-blocked">
        <Icon aria-hidden className="size-icon-sm shrink-0" />
        {word}
      </span>
      <PageHeader title={title} />
      <p className="max-w-prose text-pretty text-fg-muted">{hint}</p>
      {actions && <div className="flex flex-wrap gap-inline-sm">{actions}</div>}
    </div>
  );
}

/** "Copy link": the address of this page, for whoever can help; the check draws once it is copied. */
export function CopyLinkButton() {
  const t = useT();
  const [copied, copy] = useCopy();
  return (
    <Button variant="ghost" size="sm" onClick={() => void copy(window.location.href)}>
      {copied ? <Check aria-hidden ref={drawIconRef} className="fb-draw text-success" /> : <Copy aria-hidden />}
      {copied ? t("blocked.link_copied") : t("blocked.copy_link")}
    </Button>
  );
}

/**
 * **An address that leads nowhere** (approved 7b): "We can't find this page", the address itself, and two
 * ways out (Go to Home, Back), where before the router showed Home without a word.
 */
export default function NotFoundPage({ path }: { path: string }) {
  const t = useT();
  const back = () => {
    if (window.history.length > 1) window.history.back();
    else navigate("/");
  };
  return (
    <Page width="content">
      <BlockedState
        data-testid="not-found"
        icon={MapPinOff}
        illustration="notFound"
        word={t("blocked.not_found")}
        title={t("ds.not_found.title")}
        hint={t("ds.not_found.body", { path })}
        actions={
          <>
            <Button asChild size="sm">
              <Link href="/">
                <House aria-hidden />
                {t("ds.not_found.go_home")}
              </Link>
            </Button>
            <Button variant="ghost" size="sm" onClick={back}>
              <ArrowLeft aria-hidden />
              {t("ds.not_found.back")}
            </Button>
          </>
        }
      />
    </Page>
  );
}
