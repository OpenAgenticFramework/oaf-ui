// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Every action has a 44 px target at every pointer (TOKENS.md "Sizes"): compact controls carry the hit region
 * (`hit-target`), rows that stack are drawn 44 tall (`min-h-target`), and the token itself is 44 everywhere.
 */
import { readFileSync } from "node:fs";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test } from "vitest";
import { Button } from "./components/button";
import { Menu, MenuContent, MenuItem, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "./components/menu";
import { Tabs, TabsList, TabsTrigger } from "./components/tabs";
import { ACTION_LINK, ActionLink } from "./patterns/ActionLink";
import { SectionLinks } from "./patterns/SectionLinks";

const css = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("the target token", () => {
  test("is 44 px at every pointer, not only on touch", () => {
    const tokens = css("./tokens.css");
    expect(tokens).toMatch(/--oaf-size-target-min: var\(--oaf-ref-size-44\);/);
    const touch = tokens.slice(tokens.indexOf("@media (max-width: 599px), (pointer: coarse)"));
    expect(touch.slice(0, touch.indexOf("}\n}"))).not.toMatch(/--oaf-size-target-min/);
  });

  test("hit-target draws a centred ::after at least the target in both directions", () => {
    const index = css("../index.css");
    const rule = index.slice(index.indexOf("@utility hit-target"), index.indexOf("/* z-index: one scale"));
    expect(rule).toMatch(/width: max\(100%, var\(--oaf-size-target-min\)\)/);
    expect(rule).toMatch(/height: max\(100%, var\(--oaf-size-target-min\)\)/);
    expect(rule).toMatch(/translate: -50% -50%/);
  });

  test("the canvas zoom and fit buttons are compact with the same hit region, spaced so regions only touch", () => {
    const canvas = css("./canvas/canvas.css");
    expect(canvas).toMatch(/\.react-flow__controls \{\n {2}gap: var\(--oaf-space-hit-gap-sm\);/);
    expect(canvas).toMatch(/\.react-flow__controls-button \{[^}]*width: var\(--oaf-size-control-sm\);/);
    expect(canvas).toMatch(/\.react-flow__controls-button::after \{[^}]*width: max\(100%, var\(--oaf-size-target-min\)\);/);
  });
});

describe("compact controls carry the hit region", () => {
  test.each(["sm", "md", "icon", "link"] as const)("Button size %s", (size) => {
    render(<Button size={size}>Go</Button>);
    expect(screen.getByRole("button", { name: "Go" })).toHaveClass("hit-target");
  });

  test("Button lg is drawn 44 and needs no extra region", () => {
    render(<Button size="lg">Go</Button>);
    expect(screen.getByRole("button", { name: "Go" })).toHaveClass("h-control-lg");
  });

  test("the default Button and a link-style Button have it too", () => {
    render(
      <>
        <Button>Save</Button>
        <Button variant="link">Open</Button>
        <Button variant="link" size="link">
          See the run
        </Button>
      </>,
    );
    for (const name of ["Save", "Open", "See the run"]) expect(screen.getByRole("button", { name })).toHaveClass("hit-target");
    expect(screen.getByRole("button", { name: "See the run" })).toHaveClass("min-h-control-sm", "px-0", "items-center");
  });

  test("ActionLink: a link on its own line is a control", () => {
    render(<ActionLink href="/runs/1">See the test run</ActionLink>);
    const link = screen.getByRole("link", { name: "See the test run" });
    expect(link).toHaveAttribute("href", "/runs/1");
    expect(link).toHaveClass("inline-flex", "items-center", "min-h-control-sm", "hit-target");
    expect(ACTION_LINK).toContain("hit-target");
  });
});

describe("rows that stack are drawn 44 tall", () => {
  test("menu items and radio items", async () => {
    render(
      <Menu>
        <MenuTrigger>Actions</MenuTrigger>
        <MenuContent>
          <MenuItem>Copy</MenuItem>
          <MenuRadioGroup value="a">
            <MenuRadioItem value="a">First</MenuRadioItem>
          </MenuRadioGroup>
        </MenuContent>
      </Menu>,
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "Actions" }));
    expect(await screen.findByRole("menuitem", { name: "Copy" })).toHaveClass("min-h-target");
    expect(screen.getByRole("menuitemradio", { name: "First" })).toHaveClass("min-h-target");
  });

  test("tabs", () => {
    render(
      <Tabs defaultValue="a">
        <TabsList>
          <TabsTrigger value="a">Overview</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveClass("min-h-target", "min-w-target", "items-center");
  });

  test("section links, in a row and in the side list", () => {
    const links = [
      { id: "a", href: "/s/a", label: "APIs" },
      { id: "b", href: "/s/b", label: "Models" },
    ] as const;
    render(<SectionLinks label="Sections" links={links} current="a" layout="side" />);
    for (const link of within(screen.getByRole("navigation", { name: "Sections" })).getAllByRole("link"))
      expect(link).toHaveClass("min-h-target", "min-w-target", "justify-center");
  });
});
