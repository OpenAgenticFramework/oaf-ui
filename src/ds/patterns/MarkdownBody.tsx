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
 * - **A link is a link only when it is `http(s)`** (`safeHttpUrl`), opened away from this page with
 *   `noopener noreferrer`; anything else (`javascript:`, `data:`, a relative path) is its text.
 * - **Headings start at `headingFrom`** (h3 by default): the page owns the levels above (the run page's
 *   h1 and its "Answer" h2), so an answer's `#` sits under the heading that introduces it.
 * - It is a subset on purpose (no HTML blocks, footnotes or reference links); what it does not know
 *   stays readable as text.
 * - Styles are the mockups' `.oaf-markdown` (COMPONENTS.md "Markdown"), from token utilities only.
 */
import type { ReactNode } from "react";
import { useT } from "../../i18n";
import { MARKDOWN_ROOT, safeHttpUrl, type MarkdownProps } from "./markdownShared";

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

const INLINE = /(`+)([\s\S]*?[^`])\1(?!`)|\*\*([\s\S]+?)\*\*|__([\s\S]+?)__|\*([^\s*][\s\S]*?)\*|(?<![\w])_([^\s_][\s\S]*?)_(?![\w])|~~([\s\S]+?)~~|\[([^\]]+)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])|( {2,}|\\)\n/;

/** `text`'s inline runs as React nodes: code, strong, emphasis, strike, links and hard breaks. */
export function inline(text: string, key = "i"): ReactNode[] {
  const out: ReactNode[] = [];
  let rest = text;
  let n = 0;
  while (rest.length > 0) {
    const match = INLINE.exec(rest);
    if (!match) {
      out.push(rest);
      break;
    }
    if (match.index > 0) out.push(rest.slice(0, match.index));
    const k = `${key}.${n++}`;
    const [whole, , code, strong1, strong2, em1, em2, strike, label, href, bare] = match;
    if (code !== undefined)
      out.push(
        <code key={k} className="rounded-sm border border-border bg-subtle px-inline-xs font-mono text-ui">
          {code.trim()}
        </code>,
      );
    else if (strong1 !== undefined || strong2 !== undefined) out.push(<strong key={k} className="font-semibold">{inline(strong1 ?? strong2, k)}</strong>);
    else if (em1 !== undefined || em2 !== undefined) out.push(<em key={k}>{inline(em1 ?? em2, k)}</em>);
    else if (strike !== undefined) out.push(<s key={k}>{inline(strike, k)}</s>);
    else if (label !== undefined) out.push(<Anchor key={k} href={href}>{inline(label, k)}</Anchor>);
    else if (bare !== undefined) out.push(<Anchor key={k} href={bare}>{bare}</Anchor>);
    else out.push(<br key={k} />);
    rest = rest.slice(match.index + whole.length);
  }
  return out;
}

function Anchor({ href, children }: { href: string; children: ReactNode }) {
  const safe = safeHttpUrl(href);
  if (safe === null) return <>{children}</>;
  return (
    <a href={safe} target="_blank" rel="noopener noreferrer" className="font-medium text-accent underline underline-offset-4">
      {children}
    </a>
  );
}

/** The mockup's sizes: a source `#`/`##` at title size, `###`/`####` at body size, deeper at the UI size. */
const HEADING_CLASS = ["", "text-title", "text-title", "text-body", "text-body", "text-ui", "text-ui"];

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

function BlockView({ block, id, from }: { block: Block; id: string; from: number }): ReactNode {
  switch (block.kind) {
    case "heading": {
      // The levels above `from` are the page's own: an answer's `#` is an h`from`.
      const level = Math.min(6, block.level + from - 1) as 2 | 3 | 4 | 5 | 6;
      const Tag = `h${level}` as const;
      return <Tag className={`${HEADING_CLASS[block.level]} mt-stack-sm font-semibold text-fg first:mt-0`}>{inline(block.text, id)}</Tag>;
    }
    case "paragraph":
      return <p>{inline(block.text, id)}</p>;
    case "code":
      return <CodeBlock text={block.text} />;
    case "quote":
      return (
        <blockquote className="grid gap-stack-sm border-s-(length:--oaf-border-width-strong) border-border ps-inline-md text-fg-muted">
          <Blocks blocks={block.blocks} id={id} from={from} />
        </blockquote>
      );
    case "list": {
      const items = block.items.map((item, n) => (
        <li key={n} className="space-y-stack-xs ps-inline-xs marker:text-fg-muted">
          <Blocks blocks={item} id={`${id}.${n}`} from={from} />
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

function Blocks({ blocks, id, from }: { blocks: Block[]; id: string; from: number }) {
  // A list item of one paragraph reads as its text, without a paragraph's spacing around it.
  // One element, so its inline pieces flow as a line inside a list item or a quote's grid.
  if (blocks.length === 1 && blocks[0].kind === "paragraph") return <span>{inline(blocks[0].text, id)}</span>;
  return (
    <>
      {blocks.map((block, n) => (
        <BlockView key={n} block={block} id={`${id}.${n}`} from={from} />
      ))}
    </>
  );
}

/** `source` drawn as markdown, as text nodes only. Loaded through `Markdown`, never imported directly. */
export default function MarkdownBody({ source, headingFrom = 3, testId }: MarkdownProps) {
  const blocks = parseBlocks(source);
  return (
    <div data-testid={testId} data-markdown="ready" className={MARKDOWN_ROOT}>
      {blocks.map((block, n) => (
        <BlockView key={n} block={block} id={`b${n}`} from={headingFrom} />
      ))}
    </div>
  );
}
