// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The page frame every signed-in screen shares: centred in the work area, the page width its layout gives it
 * (decision 25: the mockups' form 640 / content 760 / list 1040; the runs pages the work area up to 2240; a card
 * grid (agents, workflows, templates) and the agent page's canvas fill the work area), nothing wider than a phone, a workspace
 * switcher that stays on one line, and badges as wide as their labels.
 *
 * jsdom draws no layout, so these are measured here, in the browser, against `FakeApi` through the
 * development harness.
 */
import { expect, test, type Page } from "./fixtures";

const HARNESS = "/ds-gallery.html";

/** A run id as the platform issues them: one word wider than a 390px screen at heading size. */
const LONG_RUN_ID = "run_01a1dffc725a736f9a1b27ae36011e7b";

/**
 * Every signed-in page, each with what it needs to draw its filled state where that matters, and
 * `ready`: a selector inside `#main` for the content the page draws once the API has answered. The
 * h1 is drawn before that, so measuring at the h1 would measure a page without its table, its
 * answer or its error, which are the things wide enough to push it sideways.
 */
const PAGES = [
  { path: "/", seed: "", ready: "role=heading[name='Add a provider']", max: 760 },
  { path: "/", seed: "&assistant=ready", ready: "text=Question 1 of at most 5", max: 760 },
  // The card grid pages (`Page width="grid"`) have no cap: as wide as the work area.
  { path: "/agents", seed: "", ready: "role=heading[name='No agents yet']" },
  { path: "/agents", seed: "&chat_agent", ready: "role=link[name='Support bot']" },
  // The retired Try an agent: the list with the New agent modal open over it (redesign C4a).
  // Text, not a role: the list is hidden from assistive tech while the modal is open.
  { path: "/agents/new", seed: "", ready: "text=No agents yet" },
  { path: "/agents/agt_1", seed: "&chat_agent", ready: "text=Model" },
  { path: "/workflows", seed: "", ready: "role=heading[name='No workflows yet']" },
  { path: "/workflows", seed: "&workflows", ready: "role=link[name='Order sync']" },
  // The runs pages share one width, the work area up to 2240 (`wide`; e2e/runs-width.spec.ts holds the edges).
  { path: "/runs", seed: "", ready: "role=heading[name='No runs yet']", max: 2240 },
  { path: "/runs", seed: "&chat_agent", ready: "[data-run-id]", max: 2240 },
  { path: "/runs/run_1", seed: "&planted_run", ready: "ol li", max: 2240 },
  // A run that is not there: the shared "can't open" page, which never prints the id from the address.
  { path: `/runs/${LONG_RUN_ID}`, seed: "", ready: "[data-testid=definition-unavailable]", max: 760 },
  // A request that is not there or not yours: the same page, and its address is not printed either.
  { path: `/runs/pending/${LONG_RUN_ID}`, seed: "", ready: "[data-testid=definition-unavailable]", max: 760 },
  { path: "/connections", seed: "", ready: "role=heading[name='No AI providers yet']", max: 1040 },
  { path: "/connections", seed: "&providers", ready: "role=list[name='AI providers']", max: 1040 },
  { path: "/templates", seed: "", ready: "role=heading[name='Newsletter']" },
  { path: "/templates/newsletter", seed: "", ready: "role=textbox[name=/^RSS feeds/]", max: 640 },
  { path: "/buyers", seed: "&publisher=1", ready: "role=heading[name='No buyers yet']", max: 760 },
  // Settings' frame is the list width, its side list beside the section (oaf-ui#135); a form section keeps
  // to 760 inside it (settings.spec.ts).
  { path: "/settings", seed: "", ready: "text=Standard", max: 1040 },
  { path: "/settings/usage", seed: "&usage&spend_limit=passed", ready: "role=table[name='Usage by provider']", max: 1040 },
  { path: "/account", seed: "", ready: "role=textbox[name='Your name']", max: 640 },
] as { path: string; seed: string; ready: string; max?: number }[];

async function visit(page: Page, path: string, seed = "", ready?: string) {
  await page.goto(`${HARNESS}?screens&path=${encodeURIComponent(path)}&theme=light&long_names${seed}`);
  await expect(page.locator("#main h1")).toBeVisible();
  if (ready) await expect(page.locator("#main").locator(ready).first(), `${path}${seed}`).toBeVisible();
}

test("no signed-in page scrolls sideways at phone width", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const { path, seed, ready } of PAGES) {
    await visit(page, path, seed, ready);
    const widths = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, screen: window.innerWidth }));
    expect(widths.page, `${path}${seed}`).toBeLessThanOrEqual(widths.screen);
  }
});

for (const [name, path, title] of [
  ["run", `/runs/${LONG_RUN_ID}`, "We can't find this run, or you can't open it"],
  ["request", `/runs/pending/${LONG_RUN_ID}`, "We can't find this request, or you can't open it"],
] as const) {
  test(`a long ${name} id in the address leaves the can't-open page inside a phone, beside the menu button`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await visit(page, path, "", "[data-testid=definition-unavailable]");
    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toHaveText(title);
    await expect(page.locator("#main")).not.toContainText(LONG_RUN_ID);
    const box = (await heading.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    // There is no top bar: the one menu button is on screen, and the heading does not sit under it (the back
    // link takes the first row beside the button, the heading the row below).
    const menu = (await page.getByRole("button", { name: "Open menu" }).boundingBox())!;
    expect(menu.x).toBeGreaterThanOrEqual(0);
    const apart = menu.x + menu.width <= box.x || menu.y + menu.height <= box.y || box.x + box.width <= menu.x || box.y + box.height <= menu.y;
    expect(apart, `menu ${JSON.stringify(menu)} heading ${JSON.stringify(box)}`).toBe(true);
  });
}

test("on a phone a page header's actions take their own row, from the page's left edge", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page, "/agents");
  const m = await page.locator("#main > [data-page]").evaluate((pg) => {
    const header = pg.querySelector("[data-page-header]")!;
    const box = (el: Element) => el.getBoundingClientRect();
    const actions = header.children[1];
    const buttons = [...actions.querySelectorAll("a, button")].map(box);
    return { page: box(pg), title: box(header.querySelector("h1")!), actions: box(actions), buttons };
  });
  expect(m.buttons.length).toBeGreaterThan(0);
  // Below the title, not beside it, at the page's edge (not after the menu button's room), within the page.
  expect(m.actions.top).toBeGreaterThanOrEqual(m.title.bottom);
  expect(Math.round(m.actions.left)).toBe(Math.round(m.page.left));
  expect(m.actions.right).toBeLessThanOrEqual(m.page.right + 1);
  // Agents' actions fit on one row there.
  for (const b of m.buttons) expect(Math.round(b.top)).toBe(Math.round(m.buttons[0].top));
});

test("a list table is a column of cards on a phone: every cell on screen, the status beside the title", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, seed, table] of [
    ["/settings/usage", "&usage", "Usage by provider"],
    ["/runs/pending", "&pending", "Requests"],
  ]) {
    await visit(page, path, seed, `role=table[name='${table}']`);
    const rows = page.getByRole("table", { name: table }).locator("tbody > tr");
    expect(await rows.count(), path).toBeGreaterThan(0);
    for (const row of await rows.all()) {
      for (const cell of await row.locator("td").all()) {
        const box = (await cell.boundingBox())!;
        expect(box.x, path).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, path).toBeLessThanOrEqual(390);
      }
    }
    // The header row is out of sight but still names the columns.
    await expect(page.getByRole("table", { name: table }).getByRole("columnheader").first()).toBeAttached();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(390);
  }
  // A status that comes last in the row still sits on the title's line.
  const first = page.getByRole("table", { name: "Requests" }).locator("tbody > tr").first();
  const title = (await first.locator("td[data-slot=title]").boundingBox())!;
  const status = (await first.locator("td[data-slot=status]").boundingBox())!;
  expect(Math.abs(status.y - title.y)).toBeLessThan(title.height);
});

test("the workspace switcher stays on one line with a long name", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page, "/");
  // On a phone the switcher is in the navigation drawer, behind the menu button.
  await page.getByRole("button", { name: "Open menu" }).click();
  const trigger = page.getByRole("dialog", { name: "Main navigation" }).getByRole("combobox", { name: "Workspace" });
  await expect(trigger).toContainText("Acme Research");
  const value = trigger.locator("> span").first();
  const lineHeight = await value.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
  const box = (await value.boundingBox())!;
  expect(box.height).toBeLessThanOrEqual(lineHeight + 1);
});

test("every signed-in page is centred in the work area and is as wide as its layout allows", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const widths = new Map<string, number>();
  // The work area: the main column's width less its padding.
  const area = async () =>
    page.locator("#main").evaluate((el) => {
      const style = getComputedStyle(el);
      return Math.round(el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
    });
  const wrong: string[] = [];
  for (const { path, seed, ready, max } of PAGES) {
    await visit(page, path, seed, ready);
    // The page frame is the direct child of the shell's main column (after the offline banner, mounted always).
    const box = await page.locator('#main > div:not([data-testid="offline-banner"])').first().evaluate((el) => {
      const main = el.parentElement!;
      const style = getComputedStyle(main);
      const r = el.getBoundingClientRect();
      const m = main.getBoundingClientRect();
      return { width: r.width, left: r.left - m.left - parseFloat(style.paddingLeft), right: m.right - parseFloat(style.paddingRight) - r.right };
    });
    const width = Math.round(box.width);
    widths.set(`${path}${seed}`, width);
    // Centred: as much room on its left as on its right (LAYOUT.md "Page widths").
    if (Math.abs(box.left - box.right) > 1) wrong.push(`${path}${seed}: gutters ${Math.round(box.left)} and ${Math.round(box.right)}`);
    // A page is as wide as its layout (or the whole area, where the area is narrower); the canvas
    // page has no layout and fills the area. A page that caps itself (`max-w-4xl`) fails either way.
    const expected = Math.min(await area(), max ?? Infinity);
    if (width !== expected) wrong.push(`${path}${seed}: ${width} not ${expected}`);
  }
  const seen = JSON.stringify(Object.fromEntries(widths));
  expect(wrong, seen).toEqual([]);
  const rem = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  expect(await area(), seen).toBeGreaterThan(56 * rem);
});

test("the workspace state badge is as wide as its label, not the card", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await visit(page, "/settings");
  const badge = page.locator("#main [data-tone]").filter({ hasText: "Active" });
  const card = page.locator("#main section").first();
  const [b, c] = [(await badge.boundingBox())!, (await card.boundingBox())!];
  expect(b.width).toBeLessThan(c.width / 4);
});

test("at 200 % text the panel's tabs outgrow their row at 768, and the keyboard scrolls the last one into view", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto(`${HARNESS}?screens&path=${encodeURIComponent("/agents/agt_1")}&theme=light&chat_agent`);
  const row = page.locator(".oaf-panel-tabs").first();
  await expect(row.locator(".oaf-panel-tab").first()).toBeVisible();
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  // The precondition: at this size the tabs do not fit, so the last one starts out of view.
  await expect.poll(() => row.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeGreaterThan(0);
  const tabs = row.locator(".oaf-panel-tab");
  const last = tabs.last();
  await tabs.first().focus();
  for (let i = 1; i < (await tabs.count()); i++) await page.keyboard.press("ArrowRight");
  await expect(last).toBeFocused();
  // Scrolled sideways to it: the whole tab is inside the row's visible box.
  await expect.poll(() => last.evaluate((tab) => {
    const r = tab.closest(".oaf-panel-tabs")!.getBoundingClientRect();
    const b = tab.getBoundingClientRect();
    return b.left >= r.left - 1 && b.right <= r.right + 1;
  }), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
});

test("a panel tab's focus ring is whole inside the scrolling tab row at 1440", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&path=${encodeURIComponent("/agents/agt_1")}&theme=light&chat_agent`);
  const tab = page.locator('.oaf-panel-tab[data-state="active"]').first();
  await expect(tab).toBeVisible();
  // The row scrolls sideways at this width, so it clips anything drawn outside a tab.
  // Sideways only: tabs that outgrow the panel (large text) scroll instead of running into each other.
  const scroll = await page.locator(".oaf-panel-tabs").first().evaluate((el) => [getComputedStyle(el).overflowX, getComputedStyle(el).overflowY]);
  expect(scroll).toEqual(["auto", "hidden"]);
  // Focus with no pointer used yet: the browser marks it as keyboard focus (`:focus-visible`).
  await tab.focus();
  await expect(tab).toBeFocused();
  expect(await tab.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
  const ring = await tab.evaluate((el) => {
    const s = getComputedStyle(el);
    return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), offset: parseFloat(s.outlineOffset) };
  });
  expect(ring.style).toBe("solid");
  // Drawn inside the tab's own box: the offset takes back at least the ring's width.
  expect(ring.offset + ring.width).toBeLessThanOrEqual(0);
});

/**
 * The overlay navigation drawer at 200 % text (`html { font-size: 200% }`): its width, and for each name or label in it
 * the room its box has against the width of its text, `[text, box, needed]`.
 */
async function overlayDrawerAt200(page: Page, width: number) {
  await page.setViewportSize({ width, height: 844 });
  await page.goto(`${HARNESS}?screens&path=${encodeURIComponent("/runs")}&theme=light`);
  await expect(page.locator("#main h1")).toBeVisible();
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  await page.getByRole("button", { name: "Open menu" }).click();
  const drawer = page.getByRole("dialog", { name: "Main navigation" });
  await expect(drawer).toBeVisible();
  await expect.poll(async () => Math.round((await drawer.boundingBox())!.width)).toBe(Math.round(Math.min(14.5 * 32, width * 0.85)));
  const room = (selector: string) =>
    drawer.evaluate(
      (root, selector) =>
        [...root.querySelectorAll<HTMLElement>(selector)].map((el) => {
          const text = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())!;
          const range = document.createRange();
          range.selectNodeContents(text);
          const r = range.getBoundingClientRect();
          // An inline label cannot be cut, only wrapped: its lines say it.
          const box = getComputedStyle(el).display === "inline" ? Number.MAX_SAFE_INTEGER : el.clientWidth;
          return { text: text.textContent!.trim(), box, needed: Math.ceil(r.width), lines: Math.round(r.height / parseFloat(getComputedStyle(el).lineHeight)) };
        }),
      selector,
    );
  return { room };
}

const TITLE = "a[href='/'] > .truncate";
const ACCOUNT = "button[data-rail-item] > .truncate";
const NAV_LABELS = "nav[aria-label='Main'] a > span:not([aria-hidden])";

test("at 200 % text on a phone the overlay drawer is not capped like the docked one: the nav labels stay on one line", async ({ page }) => {
  // min(14.5rem, 85vw): 331 px on a 390 px screen, where the docked drawer's 22 % cap would give 232.
  const { room } = await overlayDrawerAt200(page, 390);
  const labels = await room(NAV_LABELS);
  expect(labels.length).toBeGreaterThan(2);
  for (const l of labels) expect([l.text, l.lines, l.needed <= l.box + 1]).toEqual([l.text, 1, true]);
});

test("at 200 % text on a tablet the overlay drawer holds the product name, the account name and the nav labels whole", async ({ page }) => {
  const { room } = await overlayDrawerAt200(page, 768);
  for (const l of [...(await room(TITLE)), ...(await room(ACCOUNT)), ...(await room(NAV_LABELS))]) expect([l.text, l.lines, l.needed <= l.box + 1]).toEqual([l.text, 1, true]);
});

test("the docked drawer keeps its cap at 1440: 232 px at 16 px text, 22 % of the window at 200 %", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&path=${encodeURIComponent("/runs")}&theme=light`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  const aside = page.locator("aside.oaf-navdrawer");
  expect(Math.round((await aside.boundingBox())!.width)).toBe(232);
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  await expect.poll(async () => Math.round((await aside.boundingBox())!.width)).toBe(Math.round(1440 * 0.22));
});
