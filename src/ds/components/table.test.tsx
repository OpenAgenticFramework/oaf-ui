// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow, TableRowLink } from "./table";

function Runs({ stack }: { stack?: boolean }) {
  return (
    <Table stack={stack} aria-label="Runs">
      <TableHeader>
        <TableRow>
          <TableHead>Run</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Started</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableCell slot="title">Daily news</TableCell>
          <TableCell slot="status">Done</TableCell>
          <TableCell label="Started">09:00</TableCell>
        </TableRow>
      </TableBody>
    </Table>
  );
}

describe("Table stack (rows as cards below 600 px)", () => {
  test("a stacked table marks its cells with their place in the card and their column's name", () => {
    render(<Runs stack />);
    const table = screen.getByRole("table", { name: "Runs" });
    expect(table.parentElement).toHaveAttribute("data-stack");
    const [title, status, started] = within(table).getAllByRole("cell");
    expect(title).toHaveAttribute("data-slot", "title");
    expect(status).toHaveAttribute("data-slot", "status");
    expect(started).toHaveAttribute("data-slot", "meta");
    expect(started).toHaveAttribute("data-label", "Started");
    // The label is drawn by CSS, so the cell's text stays its value.
    expect(started).toHaveTextContent(/^09:00$/);
  });

  test("a time with no label can share the card's last line with the status that follows it", () => {
    render(
      <Table stack aria-label="Runs">
        <TableBody>
          <TableRow>
            <TableCell slot="title">Daily news</TableCell>
            <TableCell slot="when">09:00</TableCell>
            <TableCell slot="status">Done</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    );
    const [, when, status] = within(screen.getByRole("table", { name: "Runs" })).getAllByRole("cell");
    expect(when).toHaveAttribute("data-slot", "when");
    expect(status).toHaveAttribute("data-slot", "status");
    const css = readFileSync("src/ds/components/table.css", "utf8");
    expect(css).toMatch(/td\[data-slot="when"\] ~ td\[data-slot="status"\] \{ order: 2; \}/);
  });

  test("its parts keep explicit table roles, so a card row is still a row of cells with headers", () => {
    render(<Runs stack />);
    const table = screen.getByRole("table", { name: "Runs" });
    expect(table).toHaveAttribute("role", "table");
    expect(within(table).getAllByRole("row")[1]).toHaveAttribute("role", "row");
    expect(within(table).getByRole("columnheader", { name: "Started" })).toHaveAttribute("role", "columnheader");
  });

  test("a table without stack keeps its native semantics and scrolls in its box", () => {
    render(<Runs />);
    const table = screen.getByRole("table", { name: "Runs" });
    expect(table).not.toHaveAttribute("role");
    expect(table.parentElement).not.toHaveAttribute("data-stack");
    expect(table.parentElement).toHaveClass("overflow-x-auto");
    expect(within(table).getAllByRole("cell")[2]).not.toHaveAttribute("data-label");
  });

  test("the card layout follows the table's own width and speaks no label twice", () => {
    const css = readFileSync("src/ds/components/table.css", "utf8");
    expect(css).toMatch(/@container \(max-width: 599px\)/);
    expect(css).toMatch(/content: attr\(data-label\) \/ "";/);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|\d+px(?!\))/i);
  });
});

describe("a table that scrolls sideways", () => {
  const widths = { scroll: 800, client: 390 };
  beforeEach(() => {
    widths.scroll = 800;
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(() => widths.scroll);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => widths.client);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
  });
  // Restored even when an assertion fails, so no later test sees the stubs.
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  test("its box is focusable and named only while it scrolls (keyboard reach, WCAG 2.1.1)", () => {
    const { container, unmount } = render(
      <Table aria-label="Roles">
        <TableBody>
          <TableRow>
            <TableCell>a</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    );
    const box = container.querySelector(".oaf-table-box")!;
    expect(box).toHaveAttribute("tabindex", "0");
    expect(box).toHaveAttribute("role", "region");
    expect(box).toHaveAccessibleName("Roles");
    unmount();
    widths.scroll = 390;
    const fits = render(
      <Table aria-label="Roles">
        <TableBody>
          <TableRow>
            <TableCell>a</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    );
    const still = fits.container.querySelector(".oaf-table-box")!;
    expect(still).not.toHaveAttribute("tabindex");
    expect(still).not.toHaveAttribute("role");
  });

  test("it takes its name from the heading it points at, or else from its caption", () => {
    render(
      <>
        <h2 id="roles-heading">What each role can do</h2>
        <Table aria-labelledby="roles-heading">
          <TableBody>
            <TableRow>
              <TableCell>a</TableCell>
            </TableRow>
          </TableBody>
        </Table>
        <Table>
          <TableCaption>Usage by provider</TableCaption>
          <TableBody>
            <TableRow>
              <TableCell>b</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </>,
    );
    expect(screen.getByRole("region", { name: "What each role can do" })).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("region", { name: "Usage by provider" })).toHaveAttribute("tabindex", "0");
  });

  test("scrolls, no label: still reachable by keyboard, never a nameless region, and a warning for the view", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { container } = render(
      <Table>
        <TableBody>
          <TableRow>
            <TableCell>a</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    );
    const box = container.querySelector(".oaf-table-box")!;
    expect(box).toHaveAttribute("tabindex", "0");
    expect(box).not.toHaveAttribute("role");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("needs a name"));
  });
});

describe("TableRow rowLink (a row that opens something is one target)", () => {
  function Linked({ rowLink = true }: { rowLink?: boolean }) {
    return (
      <Table stack aria-label="Runs">
        <TableBody>
          <TableRow rowLink={rowLink}>
            <TableCell slot="title">
              <TableRowLink href="/runs/r1">Daily news</TableRowLink>
              <span data-row-raised="">r1</span>
            </TableCell>
            <TableCell slot="actions">
              <a href="/agents/a1" className="hit-target">
                Open agent
              </a>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    );
  }

  test("the row is marked and keeps one real link, named by the title alone; the chevron is decorative", () => {
    render(<Linked />);
    const row = screen.getAllByRole("row")[0];
    expect(row).toHaveAttribute("data-row-link");
    expect(row.className).not.toMatch(/hover:bg-surface-muted/);
    const links = within(row).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/runs/r1", "/agents/a1"]);
    expect(within(row).getByRole("link", { name: "Daily news" })).toHaveClass("oaf-row-link");
    expect(row.querySelector(".oaf-row-chevron")).toHaveAttribute("aria-hidden", "true");
  });

  test("without the option a row is drawn as before", () => {
    render(<Linked rowLink={false} />);
    const row = screen.getAllByRole("row")[0];
    expect(row).not.toHaveAttribute("data-row-link");
    expect(row.className).toMatch(/hover:bg-surface-muted/);
  });

  test("the CSS stretches the link over its own row, raises the rest and rings the whole row on focus", () => {
    const css = readFileSync("src/ds/components/table.css", "utf8");
    expect(css).toMatch(/> tr\[data-row-link\] \{ position: relative; \}/);
    expect(css).toMatch(/\.oaf-row-link::after \{\s*content: "";\s*position: absolute;\s*inset: 0;/);
    expect(css).toMatch(/\.oaf-row-link:focus-visible::after \{\s*outline: var\(--oaf-focus-ring-width\) solid var\(--oaf-color-focus\)/);
    expect(css).toMatch(/\[data-row-raised\]\):not\(\.oaf-row-link\) \{\s*z-index: var\(--oaf-z-raised\);/);
    expect(css).toMatch(/td\[data-slot="actions"\] :is\(a\[href\], button\) \{ min-height: var\(--oaf-size-target-min\); \}/);
  });
});
