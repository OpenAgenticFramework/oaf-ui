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
import { I18nextProvider } from "react-i18next";
import { createI18n } from "../i18n";
import { CanvasOutline } from "./canvas/CanvasOutline";
import { CATALOGUE_V1, sampleDraft } from "./canvas/fixtures";
import { Menu, MenuContent, MenuItem, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "./components/menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./components/select";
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
  // The region's geometry (hit-target, the canvas zoom and fit buttons) is measured in the browser by
  // e2e/targets.spec.ts: jsdom draws no layout, and matching the CSS text proved nothing about it.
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

  test("select items", async () => {
    render(
      <Select defaultValue="a">
        <SelectTrigger aria-label="Pick">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="a">First</SelectItem>
          <SelectItem value="b">Second</SelectItem>
        </SelectContent>
      </Select>,
    );
    await userEvent.setup().click(screen.getByRole("combobox", { name: "Pick" }));
    for (const name of ["First", "Second"]) expect(await screen.findByRole("option", { name })).toHaveClass("min-h-target");
  });

  test("the canvas outline's native selects are drawn 44 tall and its connection rows 44 tall", () => {
    render(
      <I18nextProvider i18n={createI18n("en")}>
        <CanvasOutline graph={sampleDraft()} kinds={CATALOGUE_V1} mode="edit" label="Flow" onChange={() => {}} onOpen={() => {}} />
      </I18nextProvider>,
    );
    // A native select cannot carry the ::after region: the select itself is the control-lg (44 px) height.
    const selects = document.querySelectorAll("select");
    expect(selects.length).toBeGreaterThan(2);
    for (const select of selects) expect(select).toHaveClass("h-control-lg");
    const rows = screen.getAllByRole("button", { name: /^Open connection / }).map((b) => b.closest("li")!);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row).toHaveClass("min-h-target");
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
