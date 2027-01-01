// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workspace settings screen in a real browser (oaf-ui#6), against `FakeApi` through the
 * development harness.
 *
 * **Why the fake and not the stack.** The plan's step 4 asks for these paths against `docker compose
 * up`. `deleteCurrentTenant` deletes the workspace the stack is signed into: it destroys the vault's
 * tenant keys and revokes every credential, with no operation in the published document that puts
 * any of it back — `restoreCurrentTenant` needs the restore session an owner signs in through, and
 * the sign-in screen does not offer one yet. So one run would leave a stack every later spec in this
 * repository has to be reseeded to use. What is proven here is the screen, the browser's own form
 * behaviour, and axe; the compose-stack run is a follow-up, with the restore path.
 *
 * Only the screens this ticket builds are here. Members, teams, API keys, the audit log and usage
 * were trimmed out of oaf-ui#6 by the factory-first classification, and their specs land with them.
 */
import { expect, test, type Page } from "./fixtures";
import { AXE_SWEEP_BUDGET_MS, axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

/** `at` and not `path`: `path` pins the screen, and the section links must move between addresses. */
async function visit(page: Page, query = "", path = "/settings") {
  await page.goto(`${HARNESS}?screens&at=${encodeURIComponent(path)}${query}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

const sectionLink = (page: Page, name: string) => page.getByRole("navigation", { name: "Settings sections" }).getByRole("link", { name, exact: true });

/** Settings → Delete workspace, where the deletion is (oaf-ui#109). */
const DANGER = "/settings/danger";

test("the workspace is shown, and its name is not a field", async ({ page }) => {
  await visit(page, "&theme=light");
  await expect(page.getByRole("heading", { name: "Workspace settings" })).toBeVisible();
  // Scoped to the content: the top bar's workspace switcher shows this name too.
  const main = page.locator("#main");
  await expect(main.getByText("Acme", { exact: true })).toBeVisible();
  // The raw id is under Details, not among the plain facts (oaf-ui#135).
  await expect(main.getByText("ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61")).toBeHidden();
  await main.getByText("Details", { exact: true }).click();
  await expect(main.getByText("ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61")).toBeVisible();
  // No rename operation exists, so there is no control that pretends to be one.
  await expect(page.getByLabel("Name")).toHaveCount(0);
  await expect(page.getByText("A workspace name cannot be changed here yet.")).toBeVisible();
});

test("delete_workspace_confirms_name", async ({ page }) => {
  await visit(page, "&theme=light", DANGER);

  // The part nobody expects is said before the button is reached.
  await expect(page.getByText(/Connection keys and stored files are destroyed immediately/)).toBeVisible();
  await page.getByRole("button", { name: "Delete workspace" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Delete Acme?");
  await expect(dialog).toContainText(/cannot be brought back/);

  // Empty confirms nothing.
  const submit = dialog.getByRole("button", { name: "Delete this workspace" });
  await expect(submit).toBeDisabled();

  // A near miss is refused by the service, by case, and nothing is deleted.
  await dialog.getByLabel("Workspace name").fill("acme");
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("The name you typed does not match the workspace name.");
  await expect(page.getByRole("heading", { name: "This workspace is deleted" })).toHaveCount(0);
  await expect(dialog.getByLabel("Workspace name")).toHaveValue("acme");

  // The exact name deletes it, and the screen then says what happens next.
  await dialog.getByLabel("Workspace name").fill("Acme");
  await submit.click();
  await expect(page.getByRole("heading", { name: "This workspace is deleted" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete workspace" })).toHaveCount(0);
});

test("the deletion is not offered to a role whose grant does not allow it", async ({ page }) => {
  // Its address opens General for them, and no link leads to it.
  await visit(page, "&role=admin", DANGER);
  await expect(sectionLink(page, "General")).toHaveAttribute("aria-current", "page");
  await expect(sectionLink(page, "Delete workspace")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Workspace settings" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete workspace" })).toHaveCount(0);
});

test.describe("in a fixed time zone", () => {
  // The purge instant is midnight UTC: west of UTC it is the evening before. The date the screen
  // shows is the reader's local one, so the test fixes the zone rather than inheriting the host's.
  test.use({ timezoneId: "UTC" });
test("a workspace inside its grace says when it is erased", async ({ page }) => {
  await visit(page, "&deleted");
  await expect(page.getByRole("heading", { name: "This workspace is deleted" })).toBeVisible();
  await expect(page.getByText(/December 5, 2026/)).toBeVisible();
});
});

test("the confirmation is usable from the keyboard alone", async ({ page }) => {
  await visit(page, "&theme=light", DANGER);
  await page.getByRole("button", { name: "Delete workspace" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  // The field takes focus when the dialog opens, so typing the name needs no mouse.
  await expect(dialog.getByLabel("Workspace name")).toBeFocused();
  await page.keyboard.type("Acme");
  // Enter in a text field submits the form.
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "This workspace is deleted" })).toBeVisible();
});

// One test per theme, not one test over both: the halves share nothing, and as a single test they
// shared a budget they outgrew — see `AXE_SWEEP_BUDGET_MS`, and oaf-ui#75 for the measurement.
/** Every section an owner is offered, and the content each one draws once its read answered. */
const SECTIONS = [
  { name: "General", path: "/settings", ready: "text=Standard" },
  { name: "Models", path: "/settings/models", ready: "role=heading[name='Models']" },
  { name: "Runs", path: "/settings/runs", ready: "role=textbox[name='Keep ended runs for (days)']" },
  { name: "Web access", path: "/settings/web-access", ready: "role=radio[name='Any public website']" },
  { name: "Usage", path: "/settings/usage", ready: "role=table[name='Usage by provider']" },
  { name: "Alerts", path: "/settings/alerts", ready: 'role=heading[name="Rules" s]' },
  { name: "Notifications", path: "/settings/notifications", ready: "role=heading[name='Mattermost']" },
  { name: "Teams", path: "/settings/teams", ready: "role=table[name='Teams in this workspace']" },
  { name: "API keys", path: "/settings/api-keys", ready: "role=table[name='API keys in this workspace']" },
  { name: "Security", path: "/settings/security", ready: "role=heading[name='Acting without asking']" },
  { name: "Export data", path: "/settings/export", ready: "role=button[name='Prepare export']" },
  { name: "Delete workspace", path: DANGER, ready: "role=button[name='Delete workspace']" },
] as const;

test("each section is a link at its own address, and the open one is marked", async ({ page }) => {
  await visit(page, "&theme=light&usage&alert_rules&mattermost&api_keys&teams");
  const sections = page.getByRole("navigation", { name: "Settings sections" });
  await expect(sections.getByRole("link")).toHaveText(SECTIONS.map((s) => s.name));
  for (const section of SECTIONS) {
    await sections.getByRole("link", { name: section.name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${section.path.replace(/\//g, "\\/")}$`));
    await expect(sections.getByRole("link", { name: section.name, exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.locator("#main").locator(section.ready).first(), section.name).toBeVisible();
    // One heading for the whole page, whichever section is open.
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Workspace settings");
  }
  // People is in the navigation only, not a card here as well.
  await expect(page.getByRole("link", { name: "Invite people" })).toHaveCount(0);
});

test("an address opens its own section", async ({ page }) => {
  // The harness's address is its own page, so a reload is not measured here; each section's
  // address opening that section is what a reload, a bookmark and a new tab depend on.
  await visit(page, "&theme=light", "/settings/runs");
  await expect(sectionLink(page, "Runs")).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("textbox", { name: "Keep ended runs for (days)" })).toBeVisible();
});

test("on a phone the sections are one row that scrolls sideways, and the page does not", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const section of SECTIONS) {
    await visit(page, "&theme=light&usage&alert_rules&mattermost&api_keys&teams", section.path);
    await expect(page.locator("#main").locator(section.ready).first(), section.name).toBeVisible();
    const widths = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, screen: window.innerWidth }));
    expect(widths.page, section.name).toBeLessThanOrEqual(widths.screen);
    // One row: every link on the first one's line, and the open one scrolled into view.
    const nav = page.getByRole("navigation", { name: "Settings sections" });
    const tops = await nav.getByRole("link").evaluateAll((links) => links.map((l) => Math.round(l.getBoundingClientRect().top)));
    expect(new Set(tops).size, section.name).toBe(1);
    // The row hides links at one end at least, and says so: it fades there (rev-396 P1-1).
    await expect(nav.locator("ul"), section.name).toHaveAttribute("data-fade", /^(start|end|both)$/);
    const open = (await sectionLink(page, section.name).boundingBox())!;
    expect(open.x, section.name).toBeGreaterThanOrEqual(0);
    expect(open.x + open.width, section.name).toBeLessThanOrEqual(390);
  }
});

test("from 960 px the sections are a list beside the section; a form keeps to 760", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visit(page, "&theme=light&usage&alert_rules&mattermost&api_keys&teams", "/settings/runs");
  const nav = page.getByRole("navigation", { name: "Settings sections" });
  const beside = async () => {
    const links = await nav.getByRole("link").evaluateAll((all) => all.map((l) => l.getBoundingClientRect()).map((b) => ({ x: Math.round(b.x), y: Math.round(b.y) })));
    // One per line, all on one left edge.
    expect(new Set(links.map((l) => l.x)).size).toBe(1);
    expect(new Set(links.map((l) => l.y)).size).toBe(links.length);
    const list = (await nav.boundingBox())!;
    const section = (await page.locator("#main [data-section]").boundingBox())!;
    expect(section.x).toBeGreaterThan(list.x + list.width);
    return section;
  };
  expect(Math.round((await beside()).width)).toBeLessThanOrEqual(760);
  // The open one is marked by its selected background and weight, with no coloured bar on the list's rule (#337).
  const look = (name: string) =>
    sectionLink(page, name).evaluate((a) => ({
      current: a.getAttribute("aria-current"),
      background: getComputedStyle(a).backgroundColor,
      weight: Number(getComputedStyle(a).fontWeight),
      bar: getComputedStyle(a, "::after").backgroundColor,
    }));
  const open = await look("Runs");
  const other = await look("Usage");
  expect(open.current).toBe("page");
  expect(other.current).toBeNull();
  expect(open.background).not.toBe("rgba(0, 0, 0, 0)");
  expect(open.background).not.toBe(other.background);
  expect(open.weight).toBeGreaterThan(other.weight);
  expect(open.bar).toBe("rgba(0, 0, 0, 0)");
  // Between 960 and 1023 the drawer is not docked; the list is beside the section all the same.
  await page.setViewportSize({ width: 960, height: 800 });
  await beside();
});

// One test per theme, not one test over both: the halves share nothing, and as a single test they
// shared a budget they outgrew — see `AXE_SWEEP_BUDGET_MS`, and oaf-ui#75 for the measurement.
for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (workspace settings, ${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    for (const section of SECTIONS) {
      await visit(page, `&theme=${theme}&usage&alert_rules&mattermost&api_keys&teams`, section.path);
      await expect(page.locator("#main").locator(section.ready).first(), section.name).toBeVisible();
      await inTheme(page, theme);
      await settled(page);
      expect(await axe(page), `${theme} ${section.path}`).toEqual([]);
    }

    // The confirmation is a modal layer: while it is open the rest of the page is hidden on purpose.
    await page.getByRole("button", { name: "Delete workspace" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await settled(page);
    expect(await axe(page, '[role="dialog"]'), `${theme} /settings dialog`).toEqual([]);
    await page.keyboard.press("Escape");

    await visit(page, `&theme=${theme}&deleted`);
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /settings deleted`).toEqual([]);
  });
}

// DS-5 (set-1): read-only is not disabled. A member who is not an admin sees Web access's current choice as
// text at full contrast, never as disabled radios (the disabled ink measured 2.09:1 light, 2.31:1 dark).
for (const theme of ["light", "dark"] as const) {
  test(`web access read-only: the current choice reads at 4.5:1 or more, no disabled radios, axe clean (${theme})`, async ({ page }) => {
    await visit(page, `&role=viewer&theme=${theme}`, "/settings/web-access");
    await inTheme(page, theme);
    const group = page.locator("#main").getByRole("group", { name: "Which websites may agents open?" });
    await expect(group).toBeVisible();
    await expect(group).toHaveAccessibleDescription("Only an admin can change this.");
    await expect(page.locator("#main").getByRole("radio")).toHaveCount(0);
    const title = group.getByText("Only the websites listed on each agent", { exact: true });
    await expect(title).toBeVisible();
    await settled(page);
    const ratio = await title.evaluate((el) => {
      const card = el.closest("[data-readonly][data-value]") as HTMLElement;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      const rgb = (color: string) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
      };
      const lum = (c: number[]) => {
        const [r, g, b] = c.map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const fg = lum(rgb(getComputedStyle(el).color));
      const bg = lum(rgb(getComputedStyle(card).backgroundColor));
      return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
    });
    expect(ratio, `${theme} read-only value contrast`).toBeGreaterThanOrEqual(4.5);
    console.log(`w1-8 web access read-only contrast ${theme}: ${ratio.toFixed(2)}:1`);
    expect(await axe(page), `${theme} /settings/web-access read-only`).toEqual([]);
  });
}
