// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** What `Markdown` and its lazily loaded renderer share: the props, the root's look, the link check. */

export interface MarkdownProps {
  /** The markdown text; an agent's, so drawn as text nodes only. */
  source: string;
  /**
   * The level of the source's `#`: the levels above it belong to the page (the run page's h1 and its
   * "Answer" h2, so 3; Chat's run card has an "Answer" h3, so 4). Deeper headings follow, up to h6.
   */
  headingFrom?: 2 | 3 | 4;
  /**
   * For text inside a conversation or a card (an assistant's message, a request's reason, a note): the
   * box sets the width, blocks sit closer and every heading is at most body size, so a `#` does not
   * outgrow the page's own titles.
   */
  compact?: boolean;
  testId?: string;
}

/**
 * The root's classes, the same while the renderer loads and once it is in, so the text keeps its place
 * (the mockups' `.oaf-markdown`: reading width, body text, long words broken anywhere).
 */
export const MARKDOWN_ROOT = "grid min-w-0 max-w-prose gap-stack-md text-sm leading-relaxed wrap-anywhere text-fg";

/**
 * The root's classes for `compact` text: no reading width of its own (the box has one), closer blocks,
 * and a single line break kept as one (`whitespace-pre-line`), as these boxes showed the text before.
 */
export const MARKDOWN_ROOT_COMPACT = "grid min-w-0 gap-stack-sm text-sm leading-relaxed wrap-anywhere whitespace-pre-line text-fg";

export const markdownRoot = (compact?: boolean) => (compact ? MARKDOWN_ROOT_COMPACT : MARKDOWN_ROOT);

/**
 * `value` when it is an absolute `http:` or `https:` address, normalised; else `null`. The same rule as
 * the run screens' `safeHttpUrl` (`screens/m09/events.ts`), kept here so the design system does not
 * reach into a screen.
 */
export function safeHttpUrl(value: unknown): string | null {
  if (typeof value !== "string" || value === "") return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  return url.href;
}

/**
 * A link target the renderer may follow: an absolute `http(s)` address (`safeHttpUrl`) or a `mailto:`
 * address with a mailbox in it; else `null`. Everything else (`javascript:`, `data:`, `vbscript:`, a
 * relative path) stays the link's words.
 */
export function safeLinkUrl(value: unknown): { href: string; external: boolean } | null {
  const http = safeHttpUrl(value);
  if (http !== null) return { href: http, external: true };
  if (typeof value !== "string" || !/^mailto:[^\s<>"]+@[^\s<>"]+$/i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === "mailto:" ? { href: url.href, external: false } : null;
  } catch {
    return null;
  }
}
