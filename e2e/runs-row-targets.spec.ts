// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The runs list's rows are one target each (`TableRow rowLink`, LAYOUT.md "Tables on phones"; audit runs-1, runs-2):
 * the title link is stretched over its own row (a card on a phone), so a click anywhere on the row opens that run,
 * while "Open agent" / "Open workflow", "Another run" and the run id sit above it with their own 44 px target. Hover
 * marks the row and underlines the title; keyboard focus rings the whole row. A table without the option is drawn as
 * before. Measured in a real browser (jsdom draws no layout), in every project this runs in: the stretched box needs a
 * positioned table row, which is why WebKit is checked too.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme } from "./helpers";

const HARNESS = "/ds-gallery.html";

/** `planted_run` and `workflow_run` plant agent and workflow runs beside the chat agent's, so the list has several rows. */
async function visit(page: Page, theme: "light" | "dark" = "light", extra = "") {
  await page.goto(`${HARNESS}?screens&providers&chat_agent&planted_run&workflow_run${extra}&theme=${theme}&at=${encodeURIComponent("/runs")}`);
  await expect(page.getByRole("table", { name: "Runs" })).toBeVisible();
  await expect(page.locator("#main tr[data-run-id]").first()).toBeVisible();
  await inTheme(page, theme);
}

type Probe = { row: string; x: number; y: number; hit: string | null };

/**
 * Points on each row that hold nothing of their own (the corners of the row's box and of its cells, less the ones a
 * secondary link's target or the id covers), and
 * which row's link the browser hands each one to. If the row were not the stretched box's containing block, every
 * point would land on one row's link (the last), or on none.
 */
async function probes(page: Page): Promise<Probe[]> {
  return page.locator("#main table[aria-label='Runs'] tbody > tr").evaluateAll((rows) => {
    const out: { row: string; x: number; y: number; hit: string | null }[] = [];
    for (const row of rows as HTMLElement[]) {
      // elementFromPoint only sees the viewport: bring each row into it first.
      row.scrollIntoView({ block: "center" });
      const r = row.getBoundingClientRect();
      const points: [number, number][] = [
        [r.left + 4, r.top + 4],
        [r.left + 4, r.bottom - 4],
        [r.left + r.width / 2, r.bottom - 3],
      ];
      for (const cell of row.querySelectorAll<HTMLElement>("td:not([data-slot='actions'])")) {
        const c = cell.getBoundingClientRect();
        if (c.width > 8 && c.height > 8) points.push([c.left + 2, c.top + 2]);
      }
      // The centre of everything drawn inside the cells (a status badge and its ring, a spinning icon, a name), less
      // what is raised on purpose: a positioned or animated child painted over the stretched box would be a dead spot.
      const raised = "a[href]:not(.oaf-row-link), button, [data-row-raised]";
      for (const el of row.querySelectorAll<Element>("td:not([data-slot='actions']) *")) {
        if (el.closest(raised) || el.closest(".oaf-row-link")) continue;
        const b = el.getBoundingClientRect();
        if (b.width > 4 && b.height > 4) points.push([b.left + b.width / 2, b.top + b.height / 2]);
      }
      for (const [x, y] of points) {
        const at = document.elementFromPoint(x, y);
        // A secondary link's own 44 px region, or the id's text, may reach a cell's corner: that is theirs by design,
        // but only inside its own row. One that reaches into the next row is a fault.
        const secondary = at?.closest<HTMLElement>(raised);
        if (secondary) {
          if (secondary.closest("tr") === row) continue;
          out.push({ row: row.dataset.runId!, x: Math.round(x), y: Math.round(y), hit: `another row's ${secondary.tagName}` });
          continue;
        }
        const link = at?.closest<HTMLElement>("a.oaf-row-link");
        out.push({ row: row.dataset.runId!, x: Math.round(x), y: Math.round(y), hit: link?.closest<HTMLElement>("tr")?.dataset.runId ?? null });
      }
    }
    return out;
  });
}

/** Each secondary link's hit region: the points 20 px above and below its centre still reach it (44 px target). */
async function secondaryTargets(page: Page): Promise<{ name: string; up: boolean; down: boolean }[]> {
  return page.locator("#main table[aria-label='Runs'] tbody > tr a[href]:not(.oaf-row-link)").evaluateAll((links) =>
    (links as HTMLElement[]).map((link) => {
      link.scrollIntoView({ block: "center" });
      const r = link.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const at = (dy: number) => link.contains(document.elementFromPoint(x, y + dy));
      return { name: link.textContent ?? "", up: at(-20), down: at(20) };
    }),
  );
}

for (const size of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
]) {
  test(`runs_list_${size.name}_every_point_of_a_row_opens_that_row_and_secondary_links_keep_their_44px_target`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await visit(page);
    const all = await probes(page);
    expect(new Set(all.map((p) => p.row)).size).toBeGreaterThan(1);
    for (const probe of all) expect(probe, `point ${probe.x},${probe.y}`).toMatchObject({ hit: probe.row });

    const secondary = await secondaryTargets(page);
    expect(secondary.length).toBeGreaterThan(0);
    for (const link of secondary) expect(link).toMatchObject({ up: true, down: true });

    // A click on a plain part of the row (its bottom edge) opens that run.
    const row = page.locator("#main tr[data-run-id]").first();
    await row.scrollIntoViewIfNeeded();
    const id = await row.getAttribute("data-run-id");
    const box = (await row.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height - 3);
    await expect(page).toHaveURL(new RegExp(`/runs/${id}$`));
  });
}

test("runs_list_desktop_hover_marks_the_row_and_underlines_the_title_keyboard_focus_rings_the_row", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visit(page);
  const row = page.locator("#main tr[data-run-id]").first();
  const box = (await row.boundingBox())!;
  await page.mouse.move(box.x + 6, box.y + box.height / 2);
  await expect.poll(() => row.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
  await expect.poll(() => row.locator("a.oaf-row-link").evaluate((el) => getComputedStyle(el).textDecorationLine)).toContain("underline");

  // Tab from the search field to the first row's link: the ring is on the stretched box, the size of the row.
  await page.mouse.move(0, 0);
  const first = page.locator("#main a.oaf-row-link").first();
  for (let i = 0; i < 40 && !(await first.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(first).toBeFocused();
  const ring = await first.evaluate((el) => {
    const after = getComputedStyle(el, "::after");
    return { style: after.outlineStyle, width: after.outlineWidth, position: after.position, inset: after.inset, row: getComputedStyle(el.closest("tr")!).position, own: getComputedStyle(el).outlineStyle };
  });
  expect(ring).toEqual({ style: "solid", width: "2px", position: "absolute", inset: "0px", row: "relative", own: "none" });
});

test("runs_list_phone_card_has_a_chevron_at_its_trailing_edge_and_the_actions_on_a_44px_line", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page);
  const cards = await page.locator("#main table[aria-label='Runs'] tbody > tr").evaluateAll((rows) =>
    (rows as HTMLElement[]).map((row) => {
      row.scrollIntoView({ block: "center" });
      const r = row.getBoundingClientRect();
      const chevron = row.querySelector(".oaf-row-chevron")!.getBoundingClientRect();
      const title = row.querySelector("td[data-slot='title']")!.getBoundingClientRect();
      const actions = row.querySelector<HTMLElement>("td[data-slot='actions']")!;
      const shown = getComputedStyle(actions).display !== "none";
      return {
        inside: chevron.right <= r.right && chevron.left >= r.right - 48 && chevron.top >= r.top && chevron.bottom <= title.bottom + 4,
        clearOfTitle: chevron.left >= title.right,
        actions: shown ? actions.getBoundingClientRect().height >= 44 : true,
      };
    }),
  );
  expect(cards.length).toBeGreaterThan(0);
  for (const card of cards) expect(card).toEqual({ inside: true, clearOfTitle: true, actions: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("a table without rowLink is drawn as before: its rows are not positioned and have no stretched link", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&pending&theme=light&at=${encodeURIComponent("/runs/pending")}`);
  const table = page.getByRole("table", { name: "Requests" });
  await expect(table).toBeVisible();
  const rows = await table.locator("tbody > tr").evaluateAll((trs) => trs.map((tr) => ({ link: tr.hasAttribute("data-row-link"), position: getComputedStyle(tr).position, stretched: tr.querySelectorAll(".oaf-row-link").length })));
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) expect(row).toEqual({ link: false, position: "static", stretched: 0 });
});

for (const theme of ["light", "dark"] as const) {
  for (const width of [1440, 390]) {
    test(`runs_list_row_targets_pass_axe_${theme}_${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width > 600 ? 900 : 844 });
      await visit(page, theme);
      expect(await axe(page, "#main")).toEqual([]);
    });
  }
}
