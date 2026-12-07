// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Audit amendment A5a: the navigation has an entry for every area from the day the shell landed,
 * and most of them have nothing behind them until their module's phase. Each one has to **teach**
 * — say what goes there — and offer a way on: the assistant, and the area's help page.
 *
 * The gap this closes (G35, question 12) was a navigation of live links to blank screens.
 *
 * Home is no longer one of them either: it is the assistant's place since P3-8b (oaf-ui#19), measured
 * in `e2e/m15-home.spec.ts`.
 *
 * Agents is no longer one of them: S8 put "try an agent" behind that entry, and its own empty state
 * — the one for a workspace with no provider to answer with — is measured in `e2e/runs.spec.ts`
 * alongside the screen it belongs to.
 *
 * axe is not re-run here: `e2e/ds.spec.ts`'s `test_every_screen_passes_axe` already walks every
 * one of these paths in both themes, so the help link is scanned there. What is new is the
 * teaching itself, which is what this file measures.
 */
import { expect, test } from "@playwright/test";

const HARNESS = "/ds-gallery.html";

/** Every area whose screens are still to come, with the words its empty state teaches. */
const AREAS = [
  { id: "workflows", path: "/workflows", title: "No workflows yet", body: "Workflows connect agents and tools into steps that run on their own." },
  { id: "runs", path: "/runs", title: "No runs yet", body: "Every run of an agent or a workflow is listed here." },
  { id: "templates", path: "/templates", title: "No templates yet", body: "Templates package agents and workflows to install again." },
] as const;

const HELP_BASE = "https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/help";

test("empty_states_teach_before_modules_exist", async ({ page }) => {
  for (const area of AREAS) {
    await page.goto(`${HARNESS}?screens&theme=light&path=${encodeURIComponent(area.path)}`);
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    const main = page.locator("#main");

    // It says what goes there, rather than leaving the person on a blank screen.
    await expect(main.getByRole("heading", { name: area.title }), area.id).toBeVisible();
    await expect(main.getByText(area.body), area.id).toBeVisible();

    // And it links to the help page this area's phase will write — one link, to this area's page.
    const help = main.getByRole("link", { name: "Read more" });
    await expect(help, area.id).toHaveCount(1);
    await expect(help, area.id).toHaveAttribute("href", `${HELP_BASE}/${area.id}.md`);
    // Opening it must not hand the other site this installation's address.
    await expect(help, area.id).toHaveAttribute("rel", /noreferrer/);

    // The assistant is offered on every one of them (Home, where it lives, is not in this list).
    await expect(main.getByRole("button", { name: "Ask the assistant" }), area.id).toHaveCount(1);
  }
});

test("the assistant offer takes the person to Home, where the assistant lives", async ({ page }) => {
  // `at=` rather than `path=`: `path=` pins the harness to one screen, so a navigation would change
  // the address and leave the same page drawn — and this is a test about the navigation. Workflows
  // rather than Agents, which has had a screen behind it since S8.
  await page.goto(`${HARNESS}?screens&at=${encodeURIComponent("/workflows")}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await page.locator("#main").getByRole("button", { name: "Ask the assistant" }).click();
  expect(new URL(page.url()).pathname).toBe("/");
  await expect(page.locator("#main").getByRole("heading", { name: "Home" })).toBeVisible();
});
