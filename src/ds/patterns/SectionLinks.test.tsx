// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen, within } from "@testing-library/react";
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
    // They wrap, never scroll sideways: none is hidden off screen on a phone.
    expect(nav.querySelector("ul")).toHaveClass("flex-wrap");
    expect(nav.querySelector("ul")).not.toHaveClass("overflow-x-auto");
    // Each item draws the rule under itself, so every wrapped row has its own line.
    for (const item of nav.querySelectorAll("li")) expect(item).toHaveClass("border-b");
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
