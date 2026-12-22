// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Markdown** (the mockups' `.oaf-markdown`; oaf-ui#116, #122): an agent's answer drawn as headings,
 * paragraphs, lists, tables, quotes, code, emphasis and links, as text nodes only (no HTML from the
 * agent, `http(s)` and `mailto:` links only, `noopener noreferrer`, no images). The one renderer for
 * text a model wrote, wherever it shows: the run page and Chat's run card (`LiveRun`'s `RunAnswer`),
 * the published agent's Chat, the assistant's conversations (`AssistantChat`, the onboarding wizard),
 * a request's reason (pending action inline, page, approval link, builder approval card) and memory
 * notes. `compact` is the look for text inside a bubble or card.
 *
 * **Lazy.** The renderer (`MarkdownBody.tsx`) is its own chunk, so the first load carries only this
 * wrapper (`check:bundle-size`). Until it is in, the source shows as plain text, line breaks kept, in
 * the same box, so nothing jumps from empty to full. `preloadMarkdown()` starts the load early, for a
 * screen that knows an answer is coming (a run card while the run works).
 */
import { Suspense } from "react";
import { lazyRoute } from "../../lazyRoute";
import { markdownRoot, type MarkdownProps } from "./markdownShared";

export type { MarkdownProps } from "./markdownShared";

const load = () => import("./MarkdownBody");
const MarkdownBody = lazyRoute(load);

/** Starts loading the renderer now; a failure is left to the first render, which retries it. */
export function preloadMarkdown(): void {
  load().catch(() => undefined);
}

function PlainText({ source, testId, compact }: Pick<MarkdownProps, "source" | "testId" | "compact">) {
  return (
    <div data-testid={testId} data-markdown="loading" className={markdownRoot(compact)}>
      <p className="whitespace-pre-wrap">{source}</p>
    </div>
  );
}

/** `source` as markdown; plain text while the renderer loads. */
export function Markdown(props: MarkdownProps) {
  return (
    <Suspense fallback={<PlainText source={props.source} testId={props.testId} compact={props.compact} />}>
      <MarkdownBody {...props} />
    </Suspense>
  );
}
