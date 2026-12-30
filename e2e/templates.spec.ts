// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Templates** (oaf-ui#136, mockup `templates.html`) in a real browser against `FakeApi` through the
 * development harness: the list and its filter, an agent template opening New agent with it chosen,
 * a workflow template opening its own form, New workflow's "From a template" landing on that same
 * form, the whole card as one control (pointer, Enter and Space, one stop of the keyboard, no colored border), and axe
 * in both themes.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";
import { newWorkflowDialog } from "./newWorkflow";

const HARNESS = "/ds-gallery.html";

async function visit(page: Page, at: string, query = "") {
  await page.goto(`${HARNESS}?screens&at=${encodeURIComponent(at)}${query}`);
  await expect(page.locator("#main h1")).toBeVisible();
}

const main = (page: Page) => page.locator("#main");
const card = (page: Page, name: string) => main(page).getByRole("article", { name });

test("the list shows every template with its kind, and filters by kind", async ({ page }) => {
  await visit(page, "/templates", "&theme=light");
  await expect(card(page, "Newsletter")).toContainText("Workflow");
  await expect(card(page, "Answers from my documents")).toContainText("Agent");
  await expect(main(page).getByRole("article")).toHaveCount(3);
  await main(page).getByRole("radiogroup", { name: "Show" }).getByText("Agents").click();
  await expect(main(page).getByRole("article")).toHaveCount(1);
  await main(page).getByRole("radiogroup", { name: "Show" }).getByText("Workflows").click();
  await expect(main(page).getByRole("article")).toHaveCount(2);
});

test("an agent template opens New agent with it chosen, and makes the agent from there", async ({ page }) => {
  await visit(page, "/templates", "&theme=light");
  await card(page, "Answers from my documents").getByRole("button", { name: "Answers from my documents" }).click();
  const dialog = page.getByRole("dialog", { name: "New agent" });
  await expect(dialog.getByRole("radio", { name: "From a template" })).toBeChecked();
  await expect(dialog.getByRole("group", { name: "Template" }).getByRole("radio", { name: /Answers from my documents/ })).toBeChecked();
  await expect(dialog.getByRole("textbox", { name: /^Name/ })).toHaveValue("Answers from my documents");
  await dialog.getByRole("textbox", { name: /^Name/ }).fill("Policy answers");
  await dialog.getByRole("button", { name: "Create from template" }).click();
  await expect(page).toHaveURL(/\/agents\/agt_\d+\?tab=edit$/);
  await expect(page.getByRole("heading", { level: 1, name: "Policy answers" })).toBeVisible();
});

test("a workflow template opens its own form, and Cancel goes back to the list", async ({ page }) => {
  await visit(page, "/templates", "&theme=light");
  await card(page, "Newsletter").getByRole("link", { name: "Newsletter" }).click();
  await expect(page).toHaveURL(/\/templates\/newsletter$/);
  await expect(page.getByRole("heading", { level: 1, name: "Newsletter" })).toBeVisible();
  await expect(main(page).getByText("Workflow template")).toBeVisible();
  await expect(main(page).getByRole("heading", { level: 2, name: "Make it yours" })).toBeVisible();
  await expect(main(page).getByRole("textbox", { name: "Name (required)" })).toHaveValue("Newsletter");
  await expect(main(page).getByRole("button", { name: "Create workflow" })).toBeDisabled();
  await main(page).getByRole("link", { name: "Cancel" }).click();
  await expect(page).toHaveURL(/\/templates$/);
  await expect(card(page, "Newsletter")).toBeVisible();
});

test("New workflow's From a template asks no name and lands on the template's form, which asks it once", async ({ page }) => {
  await visit(page, "/workflows", "&theme=light");
  await main(page).getByRole("button", { name: "New workflow" }).click();
  const dialog = newWorkflowDialog(page);
  await dialog.getByRole("radio", { name: "From a template" }).check();
  await expect(dialog.getByRole("textbox", { name: /^Name/ })).toHaveCount(0);
  await dialog.getByRole("group", { name: "Template" }).getByRole("radio", { name: "Lead finder" }).check();
  await dialog.getByRole("button", { name: "Continue to the template" }).click();
  await expect(page).toHaveURL(/\/templates\/lead-finder$/);
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Lead finder" })).toBeVisible();
  await expect(main(page).getByRole("textbox", { name: /^Name/ })).toHaveValue("Lead finder");
});

for (const theme of ["light", "dark"] as const) {
  test(`the list and a template's form pass axe (${theme})`, async ({ page }) => {
    await visit(page, "/templates", `&theme=${theme}`);
    await inTheme(page, theme);
    await expect(card(page, "Newsletter")).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);
    await visit(page, "/templates/newsletter", `&theme=${theme}`);
    await inTheme(page, theme);
    await expect(main(page).getByRole("heading", { name: "Make it yours" })).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
}

/** The CSS animations running in a card's flow trio header right now. */
const moving = (page: Page, name: string) =>
  card(page, name).evaluate((el) =>
    [...el.querySelectorAll(".oaf-flow-symbol, .oaf-flow-pulse")].flatMap((part) => part.getAnimations()).filter((a) => a.playState === "running").length,
  );

test("a workflow template's card has a still header with arrows; an agent template's card has none", async ({ page }) => {
  await visit(page, "/templates", "&theme=light");
  const trio = card(page, "Newsletter").getByRole("img", { name: "Schedule, then Human approval, then Notice. Can ask for approval." });
  await expect(trio).toBeVisible();
  await expect(trio.locator(".oaf-flow-symbol")).toHaveCount(3);
  await expect(trio.locator(".oaf-flow-arrow")).toHaveCount(2);
  for (const arrow of await trio.locator(".oaf-flow-arrow").all()) await expect(arrow).toBeVisible();
  await expect(card(page, "Lead finder").getByRole("img", { name: "Manual start, then Agent, then Document." })).toBeVisible();
  await expect(card(page, "Answers from my documents").getByRole("img")).toHaveCount(0);
  // At rest nothing moves.
  await page.mouse.move(0, 0);
  expect(await moving(page, "Newsletter")).toBe(0);
});

test("the header moves while its card is hovered, and stops when the pointer leaves", async ({ page }) => {
  await visit(page, "/templates", "&theme=light");
  await card(page, "Newsletter").hover();
  await expect.poll(() => moving(page, "Newsletter")).toBeGreaterThan(0);
  expect(await moving(page, "Lead finder")).toBe(0);
  await page.mouse.move(0, 0);
  await expect.poll(() => moving(page, "Newsletter")).toBe(0);
});

test("the header moves while its card holds the keyboard focus", async ({ page }) => {
  await visit(page, "/templates", "&theme=light");
  await page.mouse.move(0, 0);
  const use = card(page, "Lead finder").getByRole("link", { name: "Lead finder" });
  await use.focus();
  await expect(use).toBeFocused();
  await expect.poll(() => moving(page, "Lead finder")).toBeGreaterThan(0);
  expect(await moving(page, "Newsletter")).toBe(0);
});

test("under reduced motion nothing moves on hover or focus, and the arrows stay", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await visit(page, "/templates", "&theme=light");
  const newsletter = card(page, "Newsletter");
  await newsletter.hover();
  await newsletter.getByRole("link", { name: "Newsletter" }).focus();
  await page.waitForTimeout(300);
  expect(await moving(page, "Newsletter")).toBe(0);
  for (const arrow of await newsletter.locator(".oaf-flow-arrow").all()) await expect(arrow).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  test(`the header's symbols and arrows show in the ${theme} theme`, async ({ page }, info) => {
    await visit(page, "/templates", `&theme=${theme}`);
    await inTheme(page, theme);
    const trio = card(page, "Newsletter").getByRole("img");
    await expect(trio).toBeVisible();
    // Symbols in the text colour, arrows in the muted one: never the page colour (both themes).
    const colours = await trio.evaluate((el) => ({
      ground: getComputedStyle(el).backgroundColor,
      symbol: getComputedStyle(el.querySelector(".oaf-flow-symbol")!).stroke,
      arrow: getComputedStyle(el.querySelector(".oaf-flow-arrow")!).stroke,
    }));
    expect(colours.symbol).not.toBe(colours.ground);
    expect(colours.arrow).not.toBe(colours.ground);
    await settled(page);
    await info.attach(`templates-${theme}`, { body: await card(page, "Newsletter").screenshot(), contentType: "image/png" });
  });
}

test("a template that can send without asking shows 'Can ask for approval' on hover and on keyboard focus", async ({ page }) => {
  await visit(page, "/templates", "&theme=light");
  const header = card(page, "Newsletter").getByRole("img");
  // The middle of the header is the process symbol: its name, with the note. The card's control lies over the header,
  // so the pointer goes to the spot (an element hover would wait for the header to be the topmost target).
  const middle = (await header.boundingBox())!;
  await page.mouse.move(middle.x + middle.width / 2, middle.y + middle.height / 2, { steps: 4 });
  await expect(page.getByRole("tooltip", { name: "Human approval. Can ask for approval." })).toBeVisible();
  // Away from the header and not toward the tooltip above it.
  const box = (await header.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height + 200, { steps: 4 });
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  // The keyboard reaches it through the card's one control, whose focus shows the whole sentence with the note.
  await card(page, "Newsletter").getByRole("link", { name: "Newsletter" }).focus();
  await expect(page.getByRole("tooltip", { name: "Schedule, then Human approval, then Notice. Can ask for approval." })).toBeVisible();
  // The header itself is no stop of the keyboard, with a note or without.
  await expect(header).not.toHaveAttribute("tabindex");
  await expect(card(page, "Lead finder").getByRole("img")).not.toHaveAttribute("tabindex");
});

test("on a touch screen 'can ask for approval' is in the card's text, and a tap on the header opens the card", async ({ newContext }) => {
  const context = await newContext({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await visit(page, "/templates", "&theme=light");
  await expect(card(page, "Newsletter").getByText("Workflow · can ask for approval")).toBeVisible();
  // The card's control lies over the header: a tap on the spot.
  const header = (await card(page, "Newsletter").getByRole("img").boundingBox())!;
  await page.touchscreen.tap(header.x + header.width / 2, header.y + header.height / 2);
  await expect(page).toHaveURL(/\/templates\/newsletter$/);
  await context.close();
});

/** The faces of the agent avatars inside `scope` (hue and drawing), once the first is drawn. */
async function faces(scope: ReturnType<Page["locator"]>) {
  await expect(scope.getByTestId("agent-avatar").first()).toBeVisible();
  return scope.getByTestId("agent-avatar").evaluateAll((els) => els.map((el) => `${el.getAttribute("data-hue")} ${el.innerHTML}`));
}

/** An avatar's drawn width and height, once its entrance (if any) has settled. */
const sizeOf = async (avatar: ReturnType<Page["locator"]>) => {
  const box = (await avatar.boundingBox())!;
  return [Math.round(box.width), Math.round(box.height)];
};

test("an agent template shows the same robot on its card, in New agent and on its form, and never a generic bot", async ({ page }) => {
  await visit(page, "/templates", "&theme=light");
  const docs = card(page, "Answers from my documents");
  const [robot] = await faces(docs);
  expect(robot).toBeTruthy();
  expect(await faces(docs)).toHaveLength(1);
  expect(await sizeOf(docs.getByTestId("agent-avatar"))).toEqual([32, 32]);
  await expect(docs.locator("svg.lucide-bot")).toHaveCount(0);
  for (const name of ["Newsletter", "Lead finder"]) await expect(card(page, name).getByTestId("agent-avatar")).toHaveCount(0);

  await docs.getByRole("button", { name: "Answers from my documents" }).click();
  const group = page.getByRole("dialog", { name: "New agent" }).getByRole("group", { name: "Template" });
  const choice = group.locator("label", { has: page.getByRole("radio", { name: /Answers from my documents/ }) });
  expect(await faces(choice)).toEqual([robot]);
  await expect(group.locator("svg.lucide-bot")).toHaveCount(0);
  // The agent's own robot, apart from the template's: a free one, with Another robot.
  const own = page.getByRole("dialog", { name: "New agent" }).getByRole("group", { name: "Robot" });
  await expect(own.getByRole("button", { name: "Another robot" })).toBeVisible();
  await expect(own.getByTestId("robot-row-robot")).not.toHaveAttribute("data-seed", "");
  expect(await faces(own.getByTestId("robot-row-robot"))).not.toEqual([robot]);

  await visit(page, "/templates/answers-from-documents", "&theme=light");
  const head = main(page).locator("[data-page-header]");
  expect(await faces(head)).toEqual([robot]);
  await expect(main(page).locator("svg.lucide-bot")).toHaveCount(0);
});

test("creating from an agent template shows the agent's own robot, then makes it with that robot, the one its page shows", async ({ page }) => {
  await visit(page, "/templates/answers-from-documents", "&theme=light");
  const [template] = await faces(main(page).locator("[data-page-header]"));
  const own = main(page).getByRole("group", { name: "Robot" });
  await expect(own.getByRole("button", { name: "Another robot" })).toBeVisible();
  await expect(own.getByTestId("robot-row-robot")).not.toHaveAttribute("data-seed", "");
  const [chosen] = await faces(own.getByTestId("robot-row-robot"));
  await main(page).getByRole("button", { name: "Create agent" }).click();
  const presented = main(page).getByTestId("new-agent-robot");
  await expect(presented).toBeVisible();
  await expect(presented).toContainText("'s robot.");
  const [robot] = await faces(presented);
  expect(robot).not.toBe(template);
  expect(robot).toBe(chosen);
  // It pops in once (feedback.css fb-pop), then rests at 48.
  await expect.poll(() => sizeOf(presented.getByTestId("agent-avatar"))).toEqual([48, 48]);
  const made = main(page).getByRole("region", { name: "What was made" });
  expect(await faces(made.getByRole("listitem"))).toEqual([robot]);
  await expect(made.locator("svg.lucide-bot")).toHaveCount(0);
  await made.getByRole("button", { name: "Open the agent" }).click();
  await expect(page).toHaveURL(/\/agents\/agt_\d+/);
  await expect(page.getByRole("heading", { level: 1, name: /: feed reader$/ })).toBeAttached();
  // The agent's page draws its avatar in its head (the panel's head on a wide edit layout): the same robot, and
  // the template's nowhere.
  const shown = main(page).locator('[data-testid="agent-avatar"]:visible');
  await expect(shown.first()).toBeVisible();
  const onPage = await shown.evaluateAll((els) => els.map((el) => `${el.getAttribute("data-hue")} ${el.innerHTML}`));
  expect(onPage).toContain(robot);
  expect(onPage).not.toContain(template);
});

for (const theme of ["light", "dark"] as const) {
  test(`an agent template's form and its made screen pass axe (${theme})`, async ({ page }) => {
    await visit(page, "/templates/answers-from-documents", `&theme=${theme}`);
    await inTheme(page, theme);
    await expect(main(page).getByRole("group", { name: "Robot" }).getByRole("button", { name: "Another robot" })).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);
    await main(page).getByRole("button", { name: "Create agent" }).click();
    await expect(main(page).getByTestId("new-agent-robot")).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
}

test("symbols only: no word in a header, arrows hidden, the name in one sentence (en, es)", async ({ page }) => {
  await visit(page, "/templates", "&theme=light");
  for (const name of ["Newsletter", "Lead finder"]) {
    const header = card(page, name).locator(".oaf-flow-trio");
    expect(await header.innerText(), name).toBe("");
    for (const arrow of await header.locator(".oaf-flow-link").all()) await expect(arrow).toHaveAttribute("aria-hidden", "true");
  }
  await visit(page, "/templates", "&theme=light&lang=es");
  await expect(main(page).getByRole("img", { name: "Inicio manual, luego Agente, luego Documento." })).toBeVisible();
});

test("the focus of a card's control names its steps in a tooltip, with no stop added", async ({ page }) => {
  await visit(page, "/templates", "&theme=light");
  await page.mouse.move(0, 0);
  const use = card(page, "Lead finder").getByRole("link", { name: "Lead finder" });
  await use.focus();
  await expect(page.getByRole("tooltip", { name: "Manual start, then Agent, then Document." })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
});

for (const viewport of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
]) {
  test(`every template header is the same height, so cards line up (${viewport.name})`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await visit(page, "/templates", "&theme=light");
    const heights = await main(page).locator(".oaf-flow-trio").evaluateAll((all) => all.map((el) => el.getBoundingClientRect().height));
    expect(heights.length).toBeGreaterThan(1);
    expect(new Set(heights).size, heights.join(", ")).toBe(1);
  });
}

for (const viewport of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
]) {
  test(`a mixed row: an agent template's title lines up with the workflow templates' (${viewport.name})`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await visit(page, "/templates", "&theme=light");
    const offsets = await main(page)
      .getByRole("article")
      .evaluateAll((all) => all.map((c) => Math.round(c.querySelector("h3")!.getBoundingClientRect().top - c.getBoundingClientRect().top)));
    expect(offsets.length).toBe(3);
    expect(new Set(offsets).size, offsets.join(", ")).toBe(1);
    const space = card(page, "Answers from my documents").locator("[data-flow-space]");
    await expect(space).toHaveAttribute("aria-hidden", "true");
    // Agents only: no strip on the page, so no space is held.
    await main(page).getByRole("radiogroup", { name: "Show" }).getByText("Agents").click();
    await expect(main(page).getByRole("article")).toHaveCount(1);
    await expect(main(page).locator("[data-flow-space]")).toHaveCount(0);
  });
}

/** The card's links and buttons, and anything else that takes the focus. */
const interactive = (scope: ReturnType<Page["locator"]>) => scope.locator("a, button, input, select, textarea, [tabindex]");

test("the whole card is one control: no Use button, one stop of the keyboard, named by the template", async ({ page }) => {
  await visit(page, "/templates", "&theme=light");
  await expect(main(page).getByRole("button", { name: /^Use/ })).toHaveCount(0);
  await expect(main(page).getByRole("link", { name: /^Use/ })).toHaveCount(0);
  for (const [name, role] of [
    ["Newsletter", "link"],
    ["Lead finder", "link"],
    ["Answers from my documents", "button"],
  ] as const) {
    const control = interactive(card(page, name));
    await expect(control, name).toHaveCount(1);
    await expect(card(page, name).getByRole(role, { name, exact: true })).toBeVisible();
    // Its target is the card (more than 44 by 44, HIG): the control's box covers it, so the topmost element at each
    // corner of the card (4 px in) is the control itself (its stretched ::after hits as the control).
    const box = (await card(page, name).boundingBox())!;
    expect(Math.min(box.width, box.height), name).toBeGreaterThanOrEqual(44);
    const corners = [
      [box.x + 4, box.y + 4],
      [box.x + box.width - 4, box.y + 4],
      [box.x + 4, box.y + box.height - 4],
      [box.x + box.width - 4, box.y + box.height - 4],
    ];
    const hits = await page.evaluate(
      (points) => points.map(([x, y]) => document.elementFromPoint(x, y)?.hasAttribute("data-card-action") ?? false),
      corners,
    );
    expect(hits, name).toEqual([true, true, true, true]);
  }
  await expect(card(page, "Answers from my documents").getByRole("button")).toHaveAttribute("aria-haspopup", "dialog");
  // The pointer says it is a control, on the button as on the link.
  await expect(card(page, "Answers from my documents").getByRole("button")).toHaveCSS("cursor", "pointer");
  // Tab goes card to card, one stop each, in the grid's order.
  const titles = await main(page).getByRole("article").locator("h3").allTextContents();
  const order: string[] = [];
  await card(page, titles[0]).locator("a, button").focus();
  for (let i = 0; i < titles.length; i++) {
    order.push(await page.evaluate(() => document.activeElement?.closest("article")?.querySelector("h3")?.textContent ?? ""));
    await page.keyboard.press("Tab");
  }
  expect(order).toEqual(titles);
  expect(titles).toHaveLength(3);
});

test("a click anywhere on a card uses the template, not on its title only", async ({ page }) => {
  await visit(page, "/templates", "&theme=light");
  // The card's last line, far from the title (on the spot: the control lies over the text).
  const last = (await card(page, "Lead finder").getByText(/^Workflow/).boundingBox())!;
  await page.mouse.click(last.x + 4, last.y + last.height / 2);
  await expect(page).toHaveURL(/\/templates\/lead-finder$/);
  await visit(page, "/templates", "&theme=light");
  const docs = card(page, "Answers from my documents");
  const box = (await docs.boundingBox())!;
  await page.mouse.click(box.x + box.width - 12, box.y + box.height - 12);
  await expect(page.getByRole("dialog", { name: "New agent" })).toBeVisible();
});

test("Enter opens either kind; Space opens an agent template (a button), as the platform does", async ({ page }) => {
  await visit(page, "/templates", "&theme=light");
  await card(page, "Newsletter").getByRole("link").focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/templates\/newsletter$/);
  for (const key of ["Enter", " "]) {
    await visit(page, "/templates", "&theme=light");
    await card(page, "Answers from my documents").getByRole("button").focus();
    await page.keyboard.press(key);
    const dialog = page.getByRole("dialog", { name: "New agent" });
    await expect(dialog, key).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
});

for (const theme of ["light", "dark"] as const) {
  test(`hover answers with the card's surface, never a colored border; the focus ring goes around the card (${theme})`, async ({ page }) => {
    await visit(page, "/templates", `&theme=${theme}`);
    await inTheme(page, theme);
    await page.mouse.move(0, 0);
    const docs = card(page, "Answers from my documents");
    const style = () => docs.evaluate((el) => ({ ground: getComputedStyle(el).backgroundColor, border: getComputedStyle(el).borderTopColor, outline: getComputedStyle(el).outlineStyle }));
    const rest = await style();
    await docs.hover();
    await expect.poll(async () => (await style()).ground).not.toBe(rest.ground);
    expect((await style()).border).toBe(rest.border);
    await page.mouse.move(0, 0);
    await docs.getByRole("button").focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect.poll(async () => (await style()).outline).toBe("solid");
  });
}

test("somebody who may not use templates sees text-only cards: nothing to click, only a note keeps its stop", async ({ page }) => {
  await visit(page, "/templates", "&theme=light&role=viewer");
  for (const name of ["Answers from my documents", "Lead finder"]) await expect(interactive(card(page, name)), name).toHaveCount(0);
  // No link or button anywhere; the strip with a note stays a stop (its note's only way in by keyboard for a viewer).
  await expect(card(page, "Newsletter").locator("a, button")).toHaveCount(0);
  await expect(interactive(card(page, "Newsletter"))).toHaveCount(1);
  await expect(card(page, "Newsletter").getByRole("img")).toHaveAttribute("tabindex", "0");
});

test("in forced colours both kinds of card title read as links (LinkText)", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await visit(page, "/templates", "&theme=light");
  const colour = (name: string) => card(page, name).locator("[data-card-action]").evaluate((el) => getComputedStyle(el).color);
  expect(await colour("Answers from my documents")).toBe(await colour("Newsletter"));
});
