// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { Page, PageHeader } from "./Page";
import { SectionLinks } from "./SectionLinks";

const LINKS = [
  { id: "general", href: "/settings", label: "General" },
  { id: "models", href: "/settings/models", label: "Models" },
  { id: "runs", href: "/settings/runs", label: "Runs" },
] as const;

describe("SectionLinks", () => {
  test("a named nav of links; the open section is aria-current, the others are not", () => {
    render(<SectionLinks label="Settings sections" links={LINKS} current="models" />);
    const nav = screen.getByRole("navigation", { name: "Settings sections" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["General", "Models", "Runs"]);
    expect(within(nav).getByRole("link", { name: "Models" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Models" })).toHaveAttribute("href", "/settings/models");
    expect(within(nav).getByRole("link", { name: "General" })).not.toHaveAttribute("aria-current");
    // By default they wrap, never scroll sideways: none is hidden off screen on a phone.
    expect(nav.querySelector("ul")).toHaveClass("flex-wrap");
    expect(nav.querySelector("ul")).not.toHaveClass("overflow-x-auto");
    // Each item draws the rule under itself, so every wrapped row has its own line.
    for (const item of nav.querySelectorAll("li")) expect(item).toHaveClass("border-b");
  });

  test("overflow=scroll: the edge that has more links fades, so the row never reads as complete (oaf-ui#165)", () => {
    // jsdom has no layout: a row 300 px wide holding 500 px of links.
    const sizes = { scrollWidth: 500, clientWidth: 300 };
    for (const [name, value] of Object.entries(sizes)) Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: () => value });
    try {
      render(<SectionLinks label="Settings sections" links={LINKS} current="general" overflow="scroll" />);
      const list = screen.getByRole("navigation", { name: "Settings sections" }).querySelector("ul")!;
      expect(list).toHaveAttribute("data-fade", "end");
      list.scrollLeft = 100;
      fireEvent.scroll(list);
      expect(list).toHaveAttribute("data-fade", "both");
      list.scrollLeft = 200;
      fireEvent.scroll(list);
      expect(list).toHaveAttribute("data-fade", "start");
    } finally {
      delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth;
      delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
    }
  });

  test("overflow=scroll: a row that fits fades nowhere, and a wrapping row never does", () => {
    const { rerender } = render(<SectionLinks label="Settings sections" links={LINKS} current="general" overflow="scroll" />);
    const nav = screen.getByRole("navigation", { name: "Settings sections" });
    expect(nav.querySelector("ul")).not.toHaveAttribute("data-fade");
    rerender(<SectionLinks label="Settings sections" links={LINKS} current="general" />);
    expect(nav.querySelector("ul")).not.toHaveAttribute("data-fade");
  });

  test("overflow=scroll: one row that scrolls sideways, every item on the rule, none wraps", () => {
    render(<SectionLinks label="Settings sections" links={LINKS} current="runs" overflow="scroll" />);
    const list = screen.getByRole("navigation", { name: "Settings sections" }).querySelector("ul")!;
    expect(list).toHaveAttribute("data-overflow", "scroll");
    expect(list).toHaveClass("overflow-x-auto");
    expect(list).not.toHaveClass("flex-wrap");
    for (const item of list.querySelectorAll("li")) expect(item).toHaveClass("border-b", "shrink-0");
    for (const link of within(list).getAllByRole("link")) expect(link).toHaveClass("whitespace-nowrap");
  });

  test("layout=side: a list beside the page from 960 px, the row below; still one nav of links", () => {
    render(<SectionLinks label="Settings sections" links={LINKS} current="general" layout="side" overflow="scroll" />);
    const nav = screen.getByRole("navigation", { name: "Settings sections" });
    const list = nav.querySelector("ul")!;
    expect(list).toHaveAttribute("data-layout", "side");
    expect(list).toHaveClass("desktop:flex-col", "desktop:border-s", "overflow-x-auto");
    expect(nav).toHaveClass("desktop:sticky");
    expect(within(nav).getByRole("link", { name: "General" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getAllByRole("link")).toHaveLength(3);
    // The open section is never the tint alone: its label is semibold, the others are not.
    expect(within(nav).getByRole("link", { name: "General" })).toHaveClass("desktop:font-semibold", "desktop:bg-selected");
    for (const other of within(nav).getAllByRole("link").filter((l) => !l.hasAttribute("aria-current"))) {
      expect(other).not.toHaveClass("desktop:font-semibold");
    }
  });

  test("PageHeader reserves a control's height with or without an action", () => {
    render(
      <Page width="content">
        <PageHeader title="Server" />
      </Page>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Server" }).parentElement?.parentElement).toHaveClass("min-h-control-md");
  });
});
