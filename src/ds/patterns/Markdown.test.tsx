// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { Markdown } from "./Markdown";
import { inline, parseBlocks } from "./MarkdownBody";

/** Renders `source` and waits for the lazily loaded renderer to replace the plain-text fallback. */
async function renderMarkdown(source: string, headingFrom?: 2 | 3 | 4) {
  const view = render(<Markdown source={source} headingFrom={headingFrom} testId="md" />);
  await expect.poll(() => screen.getByTestId("md").dataset.markdown).toBe("ready");
  return { ...view, root: screen.getByTestId("md") };
}

// First in the file: React.lazy resolves only once, so later renders no longer suspend.
test("while the renderer loads, the source shows as plain text in the same box", () => {
  render(<Markdown source={"**Hi**\nthere"} testId="md" />);
  // Synchronously, before the lazy chunk resolves: the fallback, line breaks kept, no markup read.
  const root = screen.getByTestId("md");
  expect(root.dataset.markdown).toBe("loading");
  expect(root.querySelector("p")).toHaveClass("whitespace-pre-wrap");
  expect(root).toHaveTextContent("**Hi** there");
  expect(root.querySelector("strong")).toBeNull();
});

test("blocks: headings, paragraphs, lists, quotes, code, tables and rules", () => {
  const blocks = parseBlocks(
    ["# Title", "", "A line", "and its continuation.", "", "1. first", "2. second", "", "> quoted", "", "```", "<b>code</b>", "```", "", "| A | B |", "|---|:-:|", "| 1 | 2 |", "", "---"].join("\n"),
  );
  expect(blocks.map((b) => b.kind)).toEqual(["heading", "paragraph", "list", "quote", "code", "table", "rule"]);
  expect(blocks[1]).toEqual({ kind: "paragraph", text: "A line\nand its continuation." });
  expect(blocks[2]).toMatchObject({ kind: "list", ordered: true, start: 1 });
  expect(blocks[4]).toEqual({ kind: "code", text: "<b>code</b>" });
  expect(blocks[5]).toEqual({ kind: "table", head: ["A", "B"], rows: [["1", "2"]] });
});

test("a list item's indented lines and nested list stay in the item", () => {
  const [list] = parseBlocks("- one\n  more of one\n  - inner\n- two");
  expect(list).toMatchObject({ kind: "list", ordered: false });
  if (list.kind !== "list") throw new Error("not a list");
  expect(list.items).toHaveLength(2);
  expect(list.items[0].map((b) => b.kind)).toEqual(["paragraph", "list"]);
});

test("every code block that can scroll sideways is focusable and named (axe scrollable-region-focusable)", async () => {
  // jsdom has no layout: report every element as wider than its box, as a long line is on a runner whose
  // fonts are wider than the author's. Only the ones that scroll (`overflow-x-auto`) may then be checked.
  const scrollWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollWidth");
  const clientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
  Object.defineProperty(HTMLElement.prototype, "scrollWidth", { configurable: true, get: () => 900 });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 300 });
  try {
    const long = "curl -X POST https://example.test/v1/runs -H 'Authorization: Bearer $KEY' -d '{\"input\": {\"message\": \"a long line\"}}'";
    const { root } = await renderMarkdown(["```sh", long, "```", "", "Between.", "", "~~~", "second", "~~~"].join("\n"));
    const scrollers = [...root.querySelectorAll("pre")].filter((pre) => pre.scrollWidth > pre.clientWidth && /overflow-(x-)?auto/.test(pre.className));
    expect(scrollers).toHaveLength(2);
    for (const pre of scrollers) {
      expect(pre).toHaveAttribute("tabindex", "0");
      expect(pre).toHaveAccessibleName("Code block");
    }
    // Reachable by role and name, and the text stays a text node.
    expect(within(root).getAllByRole("group", { name: "Code block" })).toHaveLength(2);
    expect(scrollers[0].querySelector("code")).toHaveTextContent(long);
  } finally {
    if (scrollWidth) Object.defineProperty(HTMLElement.prototype, "scrollWidth", scrollWidth);
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth;
    if (clientWidth) Object.defineProperty(HTMLElement.prototype, "clientWidth", clientWidth);
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
  }
});

test("headings start at h3, under the page's own h1 and h2", async () => {
  await renderMarkdown("# One\n\n## Two\n\n###### Six");
  expect(screen.getByRole("heading", { level: 3, name: "One" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 4, name: "Two" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 6, name: "Six" })).toBeInTheDocument();
});

test("inline: code, strong, emphasis, strike, links and bare addresses", async () => {
  const { root } = await renderMarkdown("Use `files.list`, **bold**, *soft*, ~~gone~~, [docs](https://docs.example.test/a) and https://example.test/b.");
  expect(root.querySelector("code")).toHaveTextContent("files.list");
  expect(root.querySelector("strong")).toHaveTextContent("bold");
  expect(root.querySelector("em")).toHaveTextContent("soft");
  expect(root.querySelector("s")).toHaveTextContent("gone");
  expect(within(root).getByRole("link", { name: "docs" })).toHaveAttribute("href", "https://docs.example.test/a");
  // The sentence's full stop is not part of the address.
  expect(within(root).getByRole("link", { name: "https://example.test/b" })).toHaveAttribute("href", "https://example.test/b");
});

test("never markup: HTML is text, and a link that is not http(s) is its words", async () => {
  const hostile = '<img src=x onerror="window.__md=1"> <b>b</b> [click](javascript:alert(1)) [data](data:text/html,x) [rel](/runs/run_1)';
  const { container } = await renderMarkdown(hostile);
  expect(container.querySelector("img")).toBeNull();
  expect(container.querySelector("b")).toBeNull();
  expect(container.querySelector("a")).toBeNull();
  expect(container.textContent).toContain('<img src=x onerror="window.__md=1">');
  expect(container.textContent).toContain("click");
  expect((window as unknown as { __md?: number }).__md).toBeUndefined();
});

test("a table renders with column headers", async () => {
  await renderMarkdown("| Topic | Sources |\n|---|---|\n| AI | 4 |\n| Chips | 2 |");
  const table = screen.getByRole("table");
  expect(within(table).getAllByRole("columnheader").map((c) => c.textContent)).toEqual(["Topic", "Sources"]);
  expect(within(table).getAllByRole("row")).toHaveLength(3);
});

test("headingFrom moves the levels: under a run card's h3, an answer's # is an h4", async () => {
  await renderMarkdown("# One\n\n## Two", 4);
  expect(screen.getByRole("heading", { level: 4, name: "One" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 5, name: "Two" })).toBeInTheDocument();
});

test("a list keeps its markers and an item's inline pieces stay on one line", async () => {
  const { root } = await renderMarkdown("1. **Bold.** then [a link](https://example.test/x)\n2. two");
  const items = root.querySelectorAll("li");
  // A list item stays a list item (a grid would drop its marker and stack its pieces).
  for (const li of items) expect(li.className).not.toMatch(/\bgrid\b/);
  expect(items[0].children).toHaveLength(1);
  expect(items[0].firstElementChild?.tagName).toBe("SPAN");
});

test("inline text full of markers that never close is read in one pass, not one pass per marker", () => {
  // Backtick runs of growing length (`a``a```a…), none closed by a run of its own length: the worst case
  // for a scan that looks ahead for each run's closer.
  const backtickRuns = (n: number) => {
    let out = "";
    for (let k = 1; out.length < n; k += 1) out += "`".repeat(k) + "a";
    return out;
  };
  const inputs = [
    (n: number) => "_a".repeat(n / 2),
    (n: number) => "[".repeat(n),
    (n: number) => "[a](".repeat(n / 4),
    (n: number) => "[a](<".repeat(n / 5),
    (n: number) => "`a``".repeat(n / 4),
    (n: number) => "~~a".repeat(n / 3),
    (n: number) => "a" + " ".repeat(n) + "b",
    (n: number) => "*_~[`".repeat(n / 5),
    backtickRuns,
  ];
  // The fastest of a few reads: a loaded runner slows a read down, never speeds it up.
  const fastest = (text: string) => {
    let best = Infinity;
    for (let i = 0; i < 3; i += 1) {
      const started = performance.now();
      expect(inline(text).length).toBeGreaterThan(0);
      best = Math.min(best, performance.now() - started);
    }
    return best;
  };
  const N = 12_500;
  for (const make of inputs) {
    const small = fastest(make(N));
    const large = fastest(make(4 * N));
    // Four times the text: about four times the work when it is read in one pass, sixteen when each
    // marker rescans what follows it. Compared with each other, not with a clock, so a slow runner passes;
    // the floor keeps a read of a millisecond or two from failing on noise.
    expect(large, JSON.stringify(make(N).slice(0, 12))).toBeLessThan(10 * Math.max(small, 5));
  }
});
