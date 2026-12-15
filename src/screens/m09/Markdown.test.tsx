// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { Markdown, parseBlocks } from "./Markdown";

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

test("headings start at h3, under the page's own h1 and h2", () => {
  render(<Markdown source={"# One\n\n## Two\n\n###### Six"} />);
  expect(screen.getByRole("heading", { level: 3, name: "One" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 4, name: "Two" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 6, name: "Six" })).toBeInTheDocument();
});

test("inline: code, strong, emphasis, strike, links and bare addresses", () => {
  render(<Markdown source={"Use `files.list`, **bold**, *soft*, ~~gone~~, [docs](https://docs.example.test/a) and https://example.test/b."} />);
  const root = screen.getByTestId("run-answer-markdown");
  expect(root.querySelector("code")).toHaveTextContent("files.list");
  expect(root.querySelector("strong")).toHaveTextContent("bold");
  expect(root.querySelector("em")).toHaveTextContent("soft");
  expect(root.querySelector("s")).toHaveTextContent("gone");
  expect(within(root).getByRole("link", { name: "docs" })).toHaveAttribute("href", "https://docs.example.test/a");
  // The sentence's full stop is not part of the address.
  expect(within(root).getByRole("link", { name: "https://example.test/b" })).toHaveAttribute("href", "https://example.test/b");
});

test("never markup: HTML is text, and a link that is not http(s) is its words", () => {
  const hostile = '<img src=x onerror="window.__md=1"> <b>b</b> [click](javascript:alert(1)) [data](data:text/html,x) [rel](/runs/run_1)';
  const { container } = render(<Markdown source={hostile} />);
  expect(container.querySelector("img")).toBeNull();
  expect(container.querySelector("b")).toBeNull();
  expect(container.querySelector("a")).toBeNull();
  expect(container.textContent).toContain('<img src=x onerror="window.__md=1">');
  expect(container.textContent).toContain("click");
  expect((window as unknown as { __md?: number }).__md).toBeUndefined();
});

test("a table renders with column headers", () => {
  render(<Markdown source={"| Topic | Sources |\n|---|---|\n| AI | 4 |\n| Chips | 2 |"} />);
  const table = screen.getByRole("table");
  expect(within(table).getAllByRole("columnheader").map((c) => c.textContent)).toEqual(["Topic", "Sources"]);
  expect(within(table).getAllByRole("row")).toHaveLength(3);
});
