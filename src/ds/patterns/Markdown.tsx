// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Markdown** (the mockups' `.oaf-markdown`; oaf-ui#116, #122): an agent's answer drawn as headings,
 * paragraphs, lists, tables, quotes, code, emphasis and links, as text nodes only (no HTML from the
 * agent, `http(s)` links only, opened with `noopener noreferrer`). Used by the run page and Chat's run
 * card (`LiveRun`'s `RunAnswer`) so an answer reads the same in both.
 *
 * **Lazy.** The renderer (`MarkdownBody.tsx`) is its own chunk, so the first load carries only this
 * wrapper (`check:bundle-size`). Until it is in, the source shows as plain text, line breaks kept, in
 * the same box, so nothing jumps from empty to full. `preloadMarkdown()` starts the load early, for a
 * screen that knows an answer is coming (a run card while the run works).
 */
import { Suspense } from "react";
import { lazyRoute } from "../../lazyRoute";
import { MARKDOWN_ROOT, type MarkdownProps } from "./markdownShared";

export type { MarkdownProps } from "./markdownShared";

const load = () => import("./MarkdownBody");
const MarkdownBody = lazyRoute(load);

/** Starts loading the renderer now; a failure is left to the first render, which retries it. */
export function preloadMarkdown(): void {
  load().catch(() => undefined);
}

function PlainText({ source, testId }: Pick<MarkdownProps, "source" | "testId">) {
  return (
    <div data-testid={testId} data-markdown="loading" className={MARKDOWN_ROOT}>
      <p className="whitespace-pre-wrap">{source}</p>
    </div>
  );
}

/** `source` as markdown; plain text while the renderer loads. */
export function Markdown(props: MarkdownProps) {
  return (
    <Suspense fallback={<PlainText source={props.source} testId={props.testId} />}>
      <MarkdownBody {...props} />
    </Suspense>
  );
}
