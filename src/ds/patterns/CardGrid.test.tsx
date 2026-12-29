// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { describe, expect, test, vi } from "vitest";
import { CardGrid, CardGridEmpty, CardGridLoading, LinkCard } from "./CardGrid";
import { Page, PAGE_WIDTH } from "./Page";

function Grid() {
  return (
    <CardGrid label="Agents">
      <LinkCard href="/agents/a1" title="Support bot" status={<span>Published v1</span>} facts={[{ label: "Author", value: "You" }, { label: "Updated", value: "Dec 11" }]} />
      <LinkCard href="/agents/a2" title="Invoice reader" facts={[{ label: "Updated", value: "Dec 12" }]} />
    </CardGrid>
  );
}

describe("CardGrid", () => {
  test("a card's own action sits above the stretched link, after it in Tab order when it is focusable", async () => {
    render(
      <CardGrid label="Agents">
        <LinkCard href="/agents/a1" title="Support bot" action={<a href="/agents/a1?start=run">Run</a>} />
      </CardGrid>,
    );
    const card = screen.getByRole("listitem");
    const action = within(card).getByRole("link", { name: "Run" });
    expect(action.parentElement).toHaveClass("relative", "z-10", "pointer-events-none", "*:pointer-events-auto");
    const user = userEvent.setup();
    await user.tab();
    expect(within(card).getByRole("link", { name: "Support bot" })).toHaveFocus();
    await user.tab();
    expect(action).toHaveFocus();
  });

  test("a named list, one listitem per card; each card is one link named by the item alone", () => {
    render(<Grid />);
    const list = screen.getByRole("list", { name: "Agents" });
    expect(list).toHaveClass("oaf-card-grid");
    const cards = within(list).getAllByRole("listitem");
    expect(cards).toHaveLength(2);
    // One target per card, named by the name only: not the status or the facts.
    expect(within(cards[0]).getAllByRole("link")).toHaveLength(1);
    expect(within(cards[0]).getByRole("link", { name: "Support bot" })).toHaveAttribute("href", "/agents/a1");
    // The title is a heading, so a screen reader can go card to card.
    expect(within(cards[0]).getByRole("heading", { level: 2, name: "Support bot" })).toBeVisible();
    // The facts keep their names (a card has no column header), as a description list.
    expect(within(cards[0]).getByText("Author").tagName).toBe("DT");
    expect(within(cards[0]).getByText("You").tagName).toBe("DD");
    expect(within(cards[0]).getByText("Published v1")).toBeVisible();
  });

  test("the whole card follows the link: the link's box is stretched over it, and the card shows its focus", async () => {
    render(<Grid />);
    const card = screen.getAllByRole("listitem")[0];
    expect(card).toHaveClass("relative", "has-[a:focus-visible]:focus-ring");
    const link = within(card).getByRole("link");
    expect(link).toHaveClass("after:absolute", "after:inset-0");
    // Tab stops once per card, on its link.
    const user = userEvent.setup();
    await user.tab();
    expect(link).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("link", { name: "Invoice reader" })).toHaveFocus();
  });

  test("a header goes above the title, across the card; with none the card starts at its title", () => {
    render(
      <CardGrid label="Workflows">
        <LinkCard href="/workflows/w1" title="Morning digest" header={<div data-testid="header" />} />
        <LinkCard href="/workflows/w2" title="Order sync" />
      </CardGrid>,
    );
    const [withHeader, without] = screen.getAllByRole("listitem");
    expect(withHeader.firstElementChild).toBe(screen.getByTestId("header"));
    expect(withHeader.children[1]).toContainElement(within(withHeader).getByRole("heading", { name: "Morning digest" }));
    expect(without.firstElementChild).toContainElement(within(without).getByRole("heading", { name: "Order sync" }));
    expect(within(withHeader).getAllByRole("link")).toHaveLength(1);
  });

  test("columns are as many as fit at the least card width; a box narrower than a card is one column", () => {
    // jsdom lays nothing out; e2e/card-grid.spec.ts measures the columns at 390, 1440, 1920 and 2560.
    const css = readFileSync("src/ds/patterns/cardGrid.css", "utf8");
    expect(css).toMatch(/grid-template-columns: repeat\(auto-fill, minmax\(min\(var\(--oaf-container-card\), 100%\), 1fr\)\);/);
    // 320 px at the default text size, in rem so larger text gives fewer, wider cards rather than clipped names.
    expect(readFileSync("src/ds/tokens.css", "utf8")).toMatch(/--oaf-container-card: 20rem;/);
  });

  test("a card grid page has no width cap", () => {
    expect(PAGE_WIDTH.grid).toBe("none");
    expect(readFileSync("src/ds/patterns/page.css", "utf8")).toContain(`[data-page]:is([data-width="grid"], [data-width="full"]) { max-width: none; }`);
    render(
      <Page width="grid">
        <Grid />
      </Page>,
    );
    expect(document.querySelector("[data-page]")).toHaveAttribute("data-width", "grid");
  });

  test("loading: after 300 ms a status says its words outside the busy bar and skeleton cards, out of the accessibility tree", () => {
    vi.useFakeTimers();
    try {
      render(<CardGridLoading label="Loading agents" count={3} />);
      const region = screen.getByTestId("card-grid-loading");
      const status = screen.getByRole("status");
      // Nothing yet: a fast answer never flashes the placeholders; the status is there, empty, to be filled.
      expect(status).toBeEmptyDOMElement();
      expect(region.querySelector("[data-loading-bar]")).toBeNull();
      act(() => vi.advanceTimersByTime(300));
      expect(status).toHaveTextContent("Loading agents");
      // Not inside a busy part: some screen readers hold back what changes there.
      expect(status.closest("[aria-busy]")).toBeNull();
      const busy = region.querySelector("[aria-busy=true]")!;
      expect(busy.querySelector("[data-loading-bar]")).toHaveClass("fb-bar-indeterminate");
      expect(busy.querySelector("ul")).toHaveAttribute("aria-hidden", "true");
      expect(busy.querySelectorAll("li [data-skeleton]")).toHaveLength(3);
      expect(busy.querySelector("[data-skeleton]")).toHaveClass("fb-sheen", "bg-skeleton");
      expect(busy.querySelector(".motion-safe\\:animate-pulse")).toBeNull();
      expect(screen.queryByRole("list")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  test("an empty or no-match message keeps to reading width, centred in the uncapped page", () => {
    render(
      <Page width="grid">
        <CardGridEmpty>
          <h2>No agents yet</h2>
        </CardGridEmpty>
      </Page>,
    );
    const box = screen.getByRole("heading", { name: "No agents yet" }).parentElement!;
    expect(box).toHaveAttribute("data-card-grid-empty");
    expect(box).toHaveClass("max-w-content", "justify-self-center", "w-full");
  });
});
