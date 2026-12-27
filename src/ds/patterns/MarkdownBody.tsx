// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The markdown renderer** behind `Markdown` (`./Markdown.tsx`), in its own module so it loads only when
 * an answer is drawn: the first load carries the small wrapper, never this (`check:bundle-size`). Import
 * `Markdown`, not this file; `parseBlocks` and `inline` are exported for tests.
 *
 * - **Never markup.** The text is an agent's, and through it whatever the agent read: it is split into
 *   blocks and inline runs here and every piece reaches the page as a text node. No `innerHTML`, no
 *   HTML passthrough: `<b>x</b>` in an answer reads as those characters.
 * - **A link is a link only when it is `http(s)` or `mailto:`** (`safeLinkUrl`); an `http(s)` one opens
 *   away from this page with `noopener noreferrer`. Anything else (`javascript:`, `data:`, a relative
 *   path) is its text.
 * - **No images.** `![alt](url)` never loads anything: it reads as its alt text, a link when the address
 *   is one (above), so an answer cannot make the page fetch a remote host.
 * - **Partial text is fine.** While an answer streams, an unclosed `**` or `` ` `` reads as those
 *   characters and an unclosed fence is a code block up to the end; nothing waits for a closer.
 * - **Headings start at `headingFrom`** (h3 by default): the page owns the levels above (the run page's
 *   h1 and its "Answer" h2), so an answer's `#` sits under the heading that introduces it.
 * - It is a subset on purpose (no HTML blocks, footnotes or reference links); what it does not know
 *   stays readable as text.
 * - Styles are the mockups' `.oaf-markdown` (COMPONENTS.md "Markdown"), from token utilities only.
 */
import type { ReactNode } from "react";
import { useT } from "../../i18n";
import { markdownRoot, safeLinkUrl, type MarkdownProps } from "./markdownShared";

type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "code"; text: string }
  | { kind: "quote"; blocks: Block[] }
  | { kind: "list"; ordered: boolean; start: number; items: Block[][] }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "rule" };

const FENCE = /^\s{0,3}(```|~~~)/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const QUOTE = /^\s{0,3}>\s?/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const TABLE_SEPARATOR = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;

function cells(line: string): string[] {
  let row = line.trim();
  if (row.startsWith("|")) row = row.slice(1);
  if (row.endsWith("|") && !row.endsWith("\\|")) row = row.slice(0, -1);
  return row.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, "|"));
}

function startsBlock(line: string, next: string | undefined): boolean {
  return FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line) || ITEM.test(line) || (line.includes("|") && next !== undefined && TABLE_SEPARATOR.test(next));
}

/** The blocks of `source`, read line by line. */
export function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === "") {
      i += 1;
      continue;
    }
    const fence = FENCE.exec(line);
    if (fence) {
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trimStart().startsWith(fence[1])) body.push(lines[i++]);
      i += 1;
      blocks.push({ kind: "code", text: body.join("\n") });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ kind: "heading", level: heading[1].length, text: heading[2] });
      i += 1;
      continue;
    }
    if (RULE.test(line)) {
      blocks.push({ kind: "rule" });
      i += 1;
      continue;
    }
    if (QUOTE.test(line)) {
      const body: string[] = [];
      while (i < lines.length && lines[i].trim() !== "" && (QUOTE.test(lines[i]) || !startsBlock(lines[i], lines[i + 1]))) body.push(lines[i++].replace(QUOTE, ""));
      blocks.push({ kind: "quote", blocks: parseBlocks(body.join("\n")) });
      continue;
    }
    if (line.includes("|") && i + 1 < lines.length && TABLE_SEPARATOR.test(lines[i + 1])) {
      const head = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() !== "" && lines[i].includes("|")) rows.push(cells(lines[i++]));
      blocks.push({ kind: "table", head, rows });
      continue;
    }
    const item = ITEM.exec(line);
    if (item) {
      const indent = item[1].length;
      const ordered = /\d/.test(item[2]);
      const start = ordered ? Number.parseInt(item[2], 10) : 1;
      const items: string[][] = [];
      while (i < lines.length) {
        const current = ITEM.exec(lines[i]);
        if (current && current[1].length <= indent + 1 && /\d/.test(current[2]) === ordered) {
          items.push([current[3]]);
          i += 1;
          continue;
        }
        if (current && current[1].length <= indent + 1) break;
        // A blank line ends the list unless the next line is still indented under the item.
        if (lines[i].trim() === "") {
          const next = lines[i + 1];
          if (next !== undefined && (/^\s{2,}\S/.test(next) || (ITEM.exec(next)?.[1].length ?? -1) > indent + 1)) {
            items.at(-1)!.push("");
            i += 1;
            continue;
          }
          if (next !== undefined && ITEM.exec(next) && ITEM.exec(next)![1].length <= indent + 1 && /\d/.test(ITEM.exec(next)![2]) === ordered) {
            i += 1;
            continue;
          }
          break;
        }
        if (/^\s{2,}/.test(lines[i]) || !startsBlock(lines[i], lines[i + 1])) {
          items.at(-1)!.push(lines[i].replace(new RegExp(`^\\s{0,${indent + 4}}`), ""));
          i += 1;
          continue;
        }
        break;
      }
      blocks.push({ kind: "list", ordered, start, items: items.map((body) => parseBlocks(body.join("\n"))) });
      continue;
    }
    const body: string[] = [];
    while (i < lines.length && lines[i].trim() !== "" && (body.length === 0 || !startsBlock(lines[i], lines[i + 1]))) body.push(lines[i++]);
    blocks.push({ kind: "paragraph", text: body.join("\n") });
  }
  return blocks;
}

const isSpace = (c: string | undefined) => c !== undefined && /\s/.test(c);
const isWord = (c: string | undefined) => c !== undefined && /\w/.test(c);
/** What may not end a bare address: it is the sentence's, not the address's. */
const URL_TAIL = new Set([".", ",", ";", ":", "!", "?", "'", '"']);
const URL_STOP = new Set(["<", ">", "(", ")"]);

/**
 * The next index at or after `from` where `test` holds, for `from`s that only grow: each call resumes
 * where the last one stopped, so all the calls of one pass read the text once together. `-1`: none.
 */
function finder(text: string, test: (at: number) => boolean): (from: number) => number {
  let found = -2; // -2: not looked yet; -1: none from `scanned` on
  let scanned = 0;
  return (from) => {
    if (from < scanned) {
      // Not met in a pass, but kept correct: a plain look, leaving the pass's place alone.
      for (let at = from; at < text.length; at++) if (test(at)) return at;
      return -1;
    }
    if (found === -1) return -1;
    if (found >= from) return found;
    for (let at = from; at < text.length; at++) {
      if (test(at)) {
        scanned = from;
        found = at;
        return at;
      }
    }
    scanned = from;
    found = -1;
    return -1;
  };
}

type Run =
  | { end: number; kind: "code"; text: string }
  | { end: number; kind: "strong" | "em" | "strike"; text: string }
  | { end: number; kind: "link"; text: string; href: string }
  | { end: number; kind: "image"; alt: string; href: string }
  | { end: number; kind: "bare"; href: string }
  | { end: number; kind: "break" };

/**
 * The inline runs of `text`, read left to right in one pass: at each position the first run that
 * opens there and closes later wins, in the order code, strong, emphasis, strike, image, link, angled
 * or bare address, hard break. Every closer is found with a `finder`, so a text full of openers that never close (a
 * thousand `_a`) costs one read, not one read per opener. A run's content is read again for the runs
 * inside it; a run closes at the first closer of its own kind, so runs nest only across kinds, a few
 * levels deep at most.
 */
function inlineRuns(text: string): (string | Run)[] {
  const n = text.length;
  const at = (k: number) => text.charAt(k);
  const pair = (c: string) => finder(text, (k) => text[k] === c && text[k + 1] === c);
  const nextStars = pair("*");
  const nextUnders = pair("_");
  const nextTildes = pair("~");
  const nextStar = finder(text, (k) => text[k] === "*");
  const nextUnderEnd = finder(text, (k) => text[k] === "_" && !isWord(text[k + 1]));
  const nextBracket = finder(text, (k) => text[k] === "]");
  const nextQuote = finder(text, (k) => text[k] === '"');
  // A code span closes on a run of exactly as many backticks as opened it: the runs, by length.
  const ticks = new Map<number, number[]>();
  for (let k = 0; k < n; ) {
    if (text[k] !== "`") {
      k++;
      continue;
    }
    let e = k;
    while (text[e] === "`") e++;
    const list = ticks.get(e - k) ?? [];
    list.push(k);
    ticks.set(e - k, list);
    k = e;
  }
  const tickCursor = new Map<number, number>();
  /** The first run of exactly `len` backticks starting after `from`, for `from`s that only grow. */
  const nextTicks = (len: number, from: number) => {
    const list = ticks.get(len);
    if (!list) return -1;
    let c = tickCursor.get(len) ?? 0;
    while (c < list.length && list[c] < from) c++;
    tickCursor.set(len, c);
    return c < list.length ? list[c] : -1;
  };

  // For a link's target, read from right to left once: where the spaces from an index end, and where
  // an address from an index ends (a space, `)` or `>`). Many `[a](` share these reads.
  const spacesEnd = new Int32Array(n + 1).fill(n);
  const addressEnd = new Int32Array(n + 1).fill(n);
  for (let k = n - 1; k >= 0; k--) {
    const space = isSpace(text[k]);
    spacesEnd[k] = space ? spacesEnd[k + 1] : k;
    addressEnd[k] = space || text[k] === ")" || text[k] === ">" ? k : addressEnd[k + 1];
  }
  const skipSpaces = (k: number) => spacesEnd[Math.min(k, n)];
  const targets = new Map<number, { href: string; end: number } | null>();
  /** `(url)` or `(url "title")` from `k`, just after `]`; the address and the index after `)`. Once per `]`. */
  function target(k: number): { href: string; end: number } | null {
    if (!targets.has(k)) targets.set(k, readTarget(k));
    return targets.get(k)!;
  }
  function readTarget(k: number): { href: string; end: number } | null {
    if (text[k] !== "(") return null;
    const open = skipSpaces(k + 1);
    for (const angled of text[open] === "<" ? [true, false] : [false]) {
      const from = angled ? open + 1 : open;
      let u = addressEnd[from];
      if (u === from) continue;
      const href = text.slice(from, u);
      if (text[u] === ">") u++;
      const afterSpace = skipSpaces(u);
      if (afterSpace > u && text[afterSpace] === '"') {
        const close = nextQuote(afterSpace + 1);
        if (close !== -1) {
          const end = skipSpaces(close + 1);
          if (text[end] === ")") return { href, end: end + 1 };
        }
      }
      if (text[afterSpace] === ")") return { href, end: afterSpace + 1 };
    }
    return null;
  }

  function runAt(k: number): Run | null {
    const c = at(k);
    if (c === "`") {
      let e = k;
      while (text[e] === "`") e++;
      // Longest opener first, as a backtracking match would; a shorter one may still close.
      for (let len = e - k; len >= 1; len--) {
        if (!ticks.has(len)) continue;
        const close = nextTicks(len, k + len + 1);
        if (close !== -1) return { end: close + len, kind: "code", text: text.slice(k + len, close) };
      }
      return null;
    }
    if (c === "*" && text[k + 1] === "*") {
      const close = nextStars(k + 3);
      if (close !== -1) return { end: close + 2, kind: "strong", text: text.slice(k + 2, close) };
    }
    if (c === "_" && text[k + 1] === "_") {
      const close = nextUnders(k + 3);
      if (close !== -1) return { end: close + 2, kind: "strong", text: text.slice(k + 2, close) };
    }
    if (c === "*" && text[k + 1] !== undefined && !isSpace(text[k + 1]) && text[k + 1] !== "*") {
      const close = nextStar(k + 2);
      if (close !== -1) return { end: close + 1, kind: "em", text: text.slice(k + 1, close) };
    }
    if (c === "_" && !isWord(text[k - 1]) && text[k + 1] !== undefined && !isSpace(text[k + 1]) && text[k + 1] !== "_") {
      const close = nextUnderEnd(k + 2);
      if (close !== -1) return { end: close + 1, kind: "em", text: text.slice(k + 1, close) };
    }
    if (c === "~" && text[k + 1] === "~") {
      const close = nextTildes(k + 3);
      if (close !== -1) return { end: close + 2, kind: "strike", text: text.slice(k + 2, close) };
    }
    if (c === "!" && text[k + 1] === "[") {
      const close = nextBracket(k + 2);
      const image = close !== -1 ? target(close + 1) : null;
      if (image) return { end: image.end, kind: "image", alt: text.slice(k + 2, close), href: image.href };
    }
    if (c === "<" && /^<(https?:\/\/|mailto:)/i.test(text.slice(k, k + 10))) {
      // `<address>`: up to the first space, `)` or `>`, and it must be the `>`.
      const close = addressEnd[k + 1];
      if (text[close] === ">") return { end: close + 1, kind: "bare", href: text.slice(k + 1, close) };
    }
    if (c === "[") {
      const close = nextBracket(k + 1);
      const link = close > k + 1 ? target(close + 1) : null;
      if (link) return { end: link.end, kind: "link", text: text.slice(k + 1, close), href: link.href };
    }
    if (c === "h" && (text.startsWith("http://", k) || text.startsWith("https://", k))) {
      const from = k + (text[k + 4] === "s" ? 8 : 7);
      let e = from;
      while (e < n && !isSpace(text[e]) && !URL_STOP.has(text[e])) e++;
      while (e > from + 1 && URL_TAIL.has(text[e - 1])) e--;
      if (e > from + 1) return { end: e, kind: "bare", href: text.slice(k, e) };
    }
    if (c === "\\" && text[k + 1] === "\n") return { end: k + 2, kind: "break" };
    if (c === " " && text[k + 1] === " ") {
      let e = k;
      while (text[e] === " ") e++;
      if (text[e] === "\n") return { end: e + 1, kind: "break" };
    }
    return null;
  }

  const out: (string | Run)[] = [];
  let plain = 0;
  for (let k = 0; k < n; ) {
    const run = runAt(k);
    if (run) {
      if (k > plain) out.push(text.slice(plain, k));
      out.push(run);
      k = run.end;
      plain = k;
      continue;
    }
    // A run of backticks or spaces that opened nothing here opens nothing further in: skip it whole.
    const c = text[k];
    if (c === "`" || c === " ") {
      while (text[k] === c) k++;
    } else k++;
  }
  if (plain < n) out.push(text.slice(plain));
  return out;
}

/** `text`'s inline runs as React nodes: code, strong, emphasis, strike, links and hard breaks. */
export function inline(text: string, key = "i"): ReactNode[] {
  let n = 0;
  return inlineRuns(text).map((run) => {
    if (typeof run === "string") return run;
    const k = `${key}.${n++}`;
    switch (run.kind) {
      case "code":
        return (
          <code key={k} className="rounded-sm border border-border bg-subtle px-inline-xs font-mono text-ui">
            {run.text.trim()}
          </code>
        );
      case "strong":
        return <strong key={k} className="font-semibold">{inline(run.text, k)}</strong>;
      case "em":
        return <em key={k}>{inline(run.text, k)}</em>;
      case "strike":
        return <s key={k}>{inline(run.text, k)}</s>;
      case "link":
        return <Anchor key={k} href={run.href}>{inline(run.text, k)}</Anchor>;
      case "image":
        return <Anchor key={k} href={run.href}>{run.alt.trim() === "" ? run.href : inline(run.alt, k)}</Anchor>;
      case "bare":
        return <Anchor key={k} href={run.href}>{run.href.replace(/^mailto:/i, "")}</Anchor>;
      case "break":
        return <br key={k} />;
    }
  });
}

function Anchor({ href, children }: { href: string; children: ReactNode }) {
  const safe = safeLinkUrl(href);
  if (safe === null) return <>{children}</>;
  return (
    // A link inside the text it belongs to: inline, the size of its words (TOKENS.md "Sizes").
    // eslint-disable-next-line oaf/control-target
    <a href={safe.href} target={safe.external ? "_blank" : undefined} rel="noopener noreferrer" className="font-medium text-accent underline underline-offset-4">
      {children}
    </a>
  );
}

/** The mockup's sizes: a source `#`/`##` at title size, `###`/`####` at body size, deeper at the UI size. */
const HEADING_CLASS = ["", "text-title", "text-title", "text-body", "text-body", "text-ui", "text-ui"];
/** `compact`: scaled down, a source `#`/`##` at body size and the rest at the UI size. */
const COMPACT_HEADING_CLASS = ["", "text-body", "text-body", "text-ui", "text-ui", "text-ui", "text-ui"];

/**
 * A fenced code block. A long line scrolls it sideways, and whether it does depends on the reader's
 * fonts and width, so every block is reachable by keyboard and named (`tabIndex` and `aria-label`,
 * `scrollable-region-focusable`), not only the ones that overflow where it was written.
 */
function CodeBlock({ text }: { text: string }) {
  const t = useT();
  return (
    <pre tabIndex={0} role="group" aria-label={t("ds.markdown.code")} className="overflow-x-auto rounded-md border border-border bg-inset p-inset-md font-mono text-ui">
      <code>{text}</code>
    </pre>
  );
}

function BlockView({ block, id, from, compact }: { block: Block; id: string; from: number; compact?: boolean }): ReactNode {
  switch (block.kind) {
    case "heading": {
      // The levels above `from` are the page's own: an answer's `#` is an h`from`.
      const level = Math.min(6, block.level + from - 1) as 2 | 3 | 4 | 5 | 6;
      const Tag = `h${level}` as const;
      return <Tag className={`${(compact ? COMPACT_HEADING_CLASS : HEADING_CLASS)[block.level]} mt-stack-sm font-semibold text-fg first:mt-0`}>{inline(block.text, id)}</Tag>;
    }
    case "paragraph":
      return <p>{inline(block.text, id)}</p>;
    case "code":
      return <CodeBlock text={block.text} />;
    case "quote":
      return (
        <blockquote className="grid gap-stack-sm border-s-(length:--oaf-border-width-strong) border-border ps-inline-md text-fg-muted">
          <Blocks blocks={block.blocks} id={id} from={from} compact={compact} />
        </blockquote>
      );
    case "list": {
      const items = block.items.map((item, n) => (
        <li key={n} className="space-y-stack-xs ps-inline-xs marker:text-fg-muted">
          <Blocks blocks={item} id={`${id}.${n}`} from={from} compact={compact} />
        </li>
      ));
      return block.ordered ? (
        <ol start={block.start === 1 ? undefined : block.start} className="list-decimal space-y-stack-xs ps-stack-lg">
          {items}
        </ol>
      ) : (
        <ul className="list-disc space-y-stack-xs ps-stack-lg">{items}</ul>
      );
    }
    case "table":
      return (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-start text-ui tabular-nums wrap-break-word">
            <thead>
              <tr>
                {block.head.map((cell, n) => (
                  <th key={n} scope="col" className="border-b border-border py-stack-xs pe-inline-md text-start font-semibold">
                    {inline(cell, `${id}.h${n}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r}>
                  {block.head.map((_, n) => (
                    <td key={n} className="border-b border-border py-stack-xs pe-inline-md align-top">
                      {inline(row[n] ?? "", `${id}.${r}.${n}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "rule":
      return <hr className="border-border" />;
  }
}

function Blocks({ blocks, id, from, compact }: { blocks: Block[]; id: string; from: number; compact?: boolean }) {
  // A list item of one paragraph reads as its text, without a paragraph's spacing around it.
  // One element, so its inline pieces flow as a line inside a list item or a quote's grid.
  if (blocks.length === 1 && blocks[0].kind === "paragraph") return <span>{inline(blocks[0].text, id)}</span>;
  return (
    <>
      {blocks.map((block, n) => (
        <BlockView key={n} block={block} id={`${id}.${n}`} from={from} compact={compact} />
      ))}
    </>
  );
}

/** `source` drawn as markdown, as text nodes only. Loaded through `Markdown`, never imported directly. */
export default function MarkdownBody({ source, headingFrom = 3, compact, testId }: MarkdownProps) {
  const blocks = parseBlocks(source);
  return (
    <div data-testid={testId} data-markdown="ready" className={markdownRoot(compact)}>
      {blocks.map((block, n) => (
        <BlockView key={n} block={block} id={`b${n}`} from={headingFrom} compact={compact} />
      ))}
    </div>
  );
}
