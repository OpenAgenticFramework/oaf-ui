// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { describe, expect, test, vi } from "vitest";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./table";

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
  test("its box is focusable and named only while it scrolls (keyboard reach, WCAG 2.1.1)", () => {
    const widths = { scroll: 800, client: 390 };
    const restore = [
      vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(() => widths.scroll),
      vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => widths.client),
    ];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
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
    restore.forEach((r) => r.mockRestore());
    vi.unstubAllGlobals();
  });
});
