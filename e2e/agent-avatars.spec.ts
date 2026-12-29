// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Agent avatars (`src/ds/avatar`, TOKENS.md "Agent avatars"): every agent has its robot, drawn from its id,
 * beside its name. Decorative: hidden from assistive technology, the name always there. Checked on the
 * places it ships in, against `FakeApi` through the gallery, with axe in both themes.
 */
import { expect, test, type Locator, type Page } from "./fixtures";
import { axe, settled } from "./helpers";

const FIRST_PAINT_MS = 15_000;

const gallery = (page: Page, seed: string, path: string, theme: "light" | "dark" = "light") =>
  page.goto(`/ds-gallery.html?screens&${seed}&theme=${theme}&at=${encodeURIComponent(path)}`);

/** Each avatar inside `scope` is hidden from assistive technology, square, `size` px, and drawn. */
async function expectAvatars(scope: Locator, size: number, count?: number) {
  const avatars = scope.getByTestId("agent-avatar");
  if (count !== undefined) await expect(avatars).toHaveCount(count);
  else await expect(avatars.first()).toBeVisible({ timeout: FIRST_PAINT_MS });
  for (const avatar of await avatars.all()) {
    await expect(avatar).toHaveAttribute("aria-hidden", "true");
    const box = (await avatar.boundingBox())!;
    expect(Math.round(box.width)).toBe(size);
    expect(Math.round(box.height)).toBe(size);
    expect(await avatar.locator("path, rect, circle").count()).toBeGreaterThan(1);
  }
}

test("agent cards start with the agent's avatar; the link's name is still only the agent's name", async ({ page }) => {
  await gallery(page, "chat_agent", "/agents");
  const card = page.locator("#main").getByRole("listitem").filter({ has: page.getByRole("link", { name: "Support bot", exact: true }) });
  await expect(card).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expectAvatars(card, 32, 1);
  // The avatar sits before the title, on its first line.
  const avatar = (await card.getByTestId("agent-avatar").boundingBox())!;
  const title = (await card.getByRole("link", { name: "Support bot", exact: true }).boundingBox())!;
  expect(avatar.x + avatar.width).toBeLessThanOrEqual(title.x);
  expect(Math.abs(avatar.y - title.y)).toBeLessThan(8);
  // Same agent, same robot: the card's drawing is the one the agent's page head shows at the same size.
  const html = await card.getByTestId("agent-avatar").innerHTML();
  await card.getByRole("link", { name: "Support bot", exact: true }).click();
  const head = page.locator(".oaf-panel-head").getByTestId("agent-avatar");
  await expect(head).toBeVisible({ timeout: FIRST_PAINT_MS });
  expect(await head.innerHTML()).toBe(html);
});

test("the agent page's head and its diagram's agent node show the agent's avatar", async ({ page }) => {
  await gallery(page, "chat_agent", "/agents");
  await page.locator("#main").getByRole("link", { name: "Support bot", exact: true }).click();
  const heading = page.getByRole("heading", { level: 1, name: "Support bot" });
  await expect(heading).toBeVisible({ timeout: FIRST_PAINT_MS });
  // The heading reads the name only.
  await expect(heading).toHaveText("Support bot");
  await expectAvatars(page.locator(".oaf-panel-head"), 32, 1);
  await expectAvatars(page.locator('[data-node-id="agent"]'), 28, 1);
});

test("a narrow panel head keeps its avatar, smaller, and the close button stays inside", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto(`/ds-gallery.html?screens&path=${encodeURIComponent("/agents/agt_1")}&theme=light&chat_agent&lang=es`);
  const panel = page.getByRole("region", { name: "Panel del agente" });
  await expect(panel).toBeVisible({ timeout: FIRST_PAINT_MS });
  // Never lost (the user's rule, 2026-12-28): at 20 px where the head is narrow.
  const avatar = panel.locator(".oaf-panel-head").getByTestId("agent-avatar");
  await expect(avatar).toBeVisible();
  expect(Math.round((await avatar.boundingBox())!.width)).toBe(20);
  const box = (await panel.boundingBox())!;
  const close = (await panel.getByRole("button", { name: "Cerrar panel" }).boundingBox())!;
  expect(close.x + close.width).toBeLessThanOrEqual(box.x + box.width + 1);
  // Wider, the same head has room for it.
  await page.setViewportSize({ width: 1366, height: 800 });
  await expect(panel.locator(".oaf-panel-head").getByTestId("agent-avatar")).toBeVisible();
});

test("runs of an agent start with its avatar in the runs list and on the run's page", async ({ page }) => {
  await gallery(page, "chat_agent", "/runs");
  const title = page.getByTestId("run-title").first();
  await expect(title).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expectAvatars(title, 20, 1);
  await page.getByRole("link").filter({ has: title }).click();
  const meta = page.getByTestId("run-meta");
  await expect(meta).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expectAvatars(meta, 20, 1);
  // The link to the agent is still named by the agent's name alone.
  await expect(page.getByTestId("run-agent-link")).toHaveAccessibleName("Support bot");
});

test("a workflow's agent step shows the agent's robot and its name", async ({ page }) => {
  await gallery(page, "unpublished_agent", "/workflows");
  await page.locator("#main").getByRole("link", { name: "Website to CSV", exact: true }).click();
  const step = page.locator('.react-flow__node[data-id="read"]');
  await expect(step).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(step).toContainText("Agent · Page reader", { timeout: FIRST_PAINT_MS });
  await expectAvatars(step, 32, 1);
  // Other steps keep their kind's icon.
  await expect(page.locator('.react-flow__node[data-id="start"]').getByTestId("agent-avatar")).toHaveCount(0);
});

test("the step panel's head and agent picker show each agent's own avatar, as its card does, never the generic glyph", async ({ page }) => {
  test.setTimeout(90_000);
  await gallery(page, "workflows&workflow_agents", "/agents");
  const cards = page.locator("#main").getByRole("listitem");
  const hueOf = async (name: string) => {
    const card = cards.filter({ has: page.getByRole("link", { name, exact: true }) });
    await expect(card.getByTestId("agent-avatar")).toBeVisible({ timeout: FIRST_PAINT_MS });
    return (await card.getByTestId("agent-avatar").getAttribute("data-hue"))!;
  };
  const hues = { lead: await hueOf("Lead triage"), support: await hueOf("Support replies"), weekly: await hueOf("Weekly report") };

  // In the same session (the same planted agents), add an agent step and open its picker.
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Workflows" }).click();
  await page.locator("#main").getByRole("link", { name: "Support intake", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Support intake" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await page.getByRole("switch", { name: "View as list" }).check();
  const outline = page.getByRole("region", { name: "Outline of Support intake" });
  await outline.getByLabel("Kind").selectOption({ label: "Agent" });
  await outline.getByRole("button", { name: "Add step" }).click();
  await outline.getByRole("button", { name: "Open step published" }).click();
  const panel = page.getByTestId("node-panel");
  await panel.getByRole("button", { name: "Agent Choose an agent" }).click();
  const list = panel.getByRole("listbox", { name: "Agent" });
  for (const [name, hue] of [["Lead triage", hues.lead], ["Support replies", hues.support], ["Weekly report", hues.weekly]] as const) {
    const row = list.getByRole("option", { name: new RegExp(name) });
    await expect(row.getByTestId("agent-avatar")).toHaveAttribute("data-hue", hue);
    await expect(row.locator("svg.lucide-bot")).toHaveCount(0);
  }
  await list.getByRole("option", { name: /Support replies/ }).click();

  // The chosen button and the panel's head: the agent's avatar, its name, no glyph.
  const button = panel.getByRole("button", { name: "Agent Support replies Published v1" });
  await expect(button.getByTestId("agent-avatar")).toHaveAttribute("data-hue", hues.support);
  await expect(button.locator("svg.lucide-bot")).toHaveCount(0);
  const heading = panel.getByRole("heading", { name: "published (Agent · Support replies)" });
  await expect(heading).toBeVisible();
  const head = heading.locator("..");
  await expect(head.getByTestId("agent-avatar")).toHaveAttribute("data-hue", hues.support);
  await expect(head.locator("svg.lucide-bot")).toHaveCount(0);

  // A saved id that is in no list (deleted, or not this person's to read): the robot that id draws, kept.
  await panel.getByRole("button", { name: "Edit the settings as JSON" }).click();
  await panel.getByLabel("Settings as JSON").fill('{ "agent_id": "agt_gone" }');
  const missing = panel.getByRole("button", { name: /^Agent Agent not found/ });
  await expect(missing).toContainText("agt_gone");
  await expect(missing.getByTestId("agent-avatar")).toHaveAttribute("data-hue", /\d+/);
  await expect(missing.locator("svg.lucide-bot")).toHaveCount(0);
  await expect(panel.getByRole("heading", { name: "published (Agent · not found)" }).locator("..").getByTestId("agent-avatar")).toBeVisible();
});

/** The avatar in `scope` shows the uploaded picture, drawn, in place of the robot, still hidden and `size` px. */
async function expectPicture(scope: Locator, size: number) {
  const avatar = scope.getByTestId("agent-avatar");
  const picture = avatar.getByTestId("agent-avatar-picture");
  await expect(picture).toHaveAttribute("data-loaded", "true", { timeout: FIRST_PAINT_MS });
  await expect(avatar.getByTestId("agent-avatar-robot")).toHaveCount(0);
  await expect(avatar).toHaveAttribute("aria-hidden", "true");
  await expect(picture).toHaveAttribute("alt", "");
  expect(await picture.getAttribute("src")).toMatch(/^blob:/);
  expect(await picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  const box = (await avatar.boundingBox())!;
  expect(Math.round(box.width)).toBe(size);
  expect(Math.round(box.height)).toBe(size);
}

test("an agent's uploaded picture shows on its card, in the runs list and on the run's page; axe passes", async ({ page }) => {
  await gallery(page, "chat_agent&agent_picture", "/agents");
  const card = page.locator("#main").getByRole("listitem").filter({ has: page.getByRole("link", { name: "Support bot", exact: true }) });
  await expect(card).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expectPicture(card, 32);
  // An agent without a picture keeps its robot.
  const draft = page.locator("#main").getByRole("listitem").filter({ has: page.getByRole("link", { name: "Draft helper", exact: true }) });
  await expect(draft.getByTestId("agent-avatar-robot")).toBeVisible();
  await expect(draft.getByTestId("agent-avatar-picture")).toHaveCount(0);
  await settled(page);
  expect(await axe(page), "agents with a picture").toEqual([]);

  await gallery(page, "chat_agent&agent_picture", "/runs");
  const title = page.getByTestId("run-title").first();
  await expect(title).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expectPicture(title, 20);
  await settled(page);
  expect(await axe(page), "runs with a picture").toEqual([]);
  await page.getByRole("link").filter({ has: title }).click();
  const meta = page.getByTestId("run-meta");
  await expect(meta).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expectPicture(meta, 20);
  await expect(page.getByTestId("run-agent-link")).toHaveAccessibleName("Support bot");
});

for (const theme of ["light", "dark"] as const) {
  test(`pages with avatars pass axe (${theme})`, async ({ page }) => {
    await gallery(page, "chat_agent", "/agents", theme);
    await expect(page.locator("#main").getByTestId("agent-avatar").first()).toBeVisible({ timeout: FIRST_PAINT_MS });
    await settled(page);
    expect(await axe(page), `agents, ${theme}`).toEqual([]);
    await gallery(page, "chat_agent", "/runs", theme);
    await expect(page.getByTestId("run-title").first().getByTestId("agent-avatar")).toBeVisible({ timeout: FIRST_PAINT_MS });
    await settled(page);
    expect(await axe(page), `runs, ${theme}`).toEqual([]);
  });
}

/** What makes an avatar this agent's: its robot's hue and drawing, or its uploaded picture. */
async function identity(avatar: Locator) {
  return avatar.evaluate((el) => {
    const picture = el.querySelector<HTMLImageElement>('[data-testid="agent-avatar-picture"]');
    if (picture) return { picture: picture.dataset.loaded === "true" };
    const shapes = [...el.querySelectorAll('[data-testid="agent-avatar-robot"] :is(path, rect, circle)')].map((s) =>
      [...s.attributes].filter((a) => a.name !== "class").map((a) => `${a.name}=${a.value}`).join(" "),
    );
    return { hue: el.getAttribute("data-hue"), shapes: shapes.join("|") };
  });
}

/*
 * One agent, one avatar, on every surface of its page and at every width (the user's rule of 2026-12-28):
 * the card's robot (or uploaded picture) is the one on the panel head (the sheet's peek on a phone), on the
 * diagram's agent node and beside each answer in Chat. Never a generic glyph, an initial or an empty square.
 */
for (const seed of ["chat_agent", "chat_agent&agent_picture"]) {
  for (const width of [390, 1440]) {
    test(`the agent page shows the card's avatar on its head, its diagram and its chat at ${width} px (${seed})`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await gallery(page, seed, "/agents");
      const card = page.locator("#main").getByRole("listitem").filter({ has: page.getByRole("link", { name: "Support bot", exact: true }) });
      const cardAvatar = card.getByTestId("agent-avatar");
      await expect(cardAvatar).toBeVisible({ timeout: FIRST_PAINT_MS });
      if (seed.includes("agent_picture")) await expect(cardAvatar.getByTestId("agent-avatar-picture")).toHaveAttribute("data-loaded", "true", { timeout: FIRST_PAINT_MS });
      const mine = await identity(cardAvatar);
      const same = async (avatar: Locator, where: string) => {
        await expect(avatar, where).toBeVisible({ timeout: FIRST_PAINT_MS });
        if ("picture" in mine) await expect(avatar.getByTestId("agent-avatar-picture"), where).toHaveAttribute("data-loaded", "true", { timeout: FIRST_PAINT_MS });
        const theirs = await identity(avatar);
        // The drawing is scaled per size; its hue and, at the card's size, its shapes are the agent's.
        if ("hue" in mine && "hue" in theirs) expect(theirs.hue, where).toBe(mine.hue);
        else expect(theirs, where).toEqual(mine);
      };
      await card.getByRole("link", { name: "Support bot", exact: true }).click();
      const head = page.locator(".oaf-panel-head").getByTestId("agent-avatar");
      await same(head, "panel head");
      expect(await identity(head), "panel head, same size as the card").toEqual(mine);
      await same(page.locator('[data-node-id="agent"]').getByTestId("agent-avatar"), "diagram agent node");
      // Chat: on a phone the sheet opens first.
      if (width === 390) await page.getByRole("button", { name: /^Open (Chat|Edit|Runs|Versions)$/ }).click();
      await page.getByRole("tab", { name: "Chat" }).click();
      const form = page.getByRole("form", { name: "Message Support bot" });
      await form.getByLabel("Your message").fill("Hello");
      await form.getByRole("button", { name: "Send" }).click();
      await same(page.locator('li[data-role="assistant"]').first().getByTestId("agent-avatar"), "chat answer");
    });
  }
}
