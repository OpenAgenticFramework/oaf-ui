// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Agent avatars (`src/ds/avatar`, TOKENS.md "Agent avatars"): every agent has its robot, drawn from its stored
 * robot seed (#339), beside its name. Decorative: hidden from assistive technology, the name always there. Checked on the
 * places it ships in, against `FakeApi` through the gallery, with axe in both themes.
 *
 * The rule (TOKENS.md "Agent avatars"): wherever an agent is named, its avatar comes first, the same one on
 * every surface; never a generic glyph or a raw id. `expectNamedBy` checks it on each surface: an avatar with
 * the hue the agent's robot seed gives, and no lucide `Bot` glyph. A planted agent's seed is its id, so the checks
 * of "Support bot" plant it with a stored seed other than its id (`?robot_seed`): a robot drawn from the id fails them. The surfaces the gallery cannot reach (a
 * connection's users, an agent's sub-agents, the diagram's sub-agent node, the Run tab's steps list) are
 * covered by unit tests next to their code.
 */
import { robotFeatures } from "../src/ds/avatar/robot";
import { expect, test, type Locator, type Page } from "./fixtures";
import { axe, openSection, settled } from "./helpers";

const FIRST_PAINT_MS = 15_000;

const gallery = (page: Page, seed: string, path: string, theme: "light" | "dark" = "light") =>
  page.goto(`/ds-gallery.html?screens&${seed}&theme=${theme}&at=${encodeURIComponent(path)}`);

/** Where `scope` names an agent whose robot seed is `robotSeed`: its avatar, with the hue the seed gives, and no generic agent glyph. */
async function expectNamedBy(scope: Locator, robotSeed: string) {
  const hue = String(robotFeatures(robotSeed).hue);
  await expect(scope.locator(`[data-testid="agent-avatar"][data-hue="${hue}"]`).first()).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(scope.locator("svg.lucide-bot")).toHaveCount(0);
}

/** "Support bot"'s stored robot seed in the gallery's `?chat_agent`, other than its id, and the gallery flag that plants it. */
const STORED_SEED = "robot-seed-b";
const SUPPORT_BOT = `chat_agent&robot_seed=${STORED_SEED}`;

/** The seed to expect of an agent planted with `STORED_SEED`: one whose robot is not the id's, so the check tells them apart. */
function storedSeedOf(agentId: string): string {
  expect(robotFeatures(STORED_SEED).hue, `${agentId}'s stored seed draws another robot than its id`).not.toBe(robotFeatures(agentId).hue);
  return STORED_SEED;
}

/** An agent's id in a seed, read from its card's link on the agents list (the fake's ids are the same on every load of a seed). */
async function agentIdOf(page: Page, seed: string, name: string): Promise<string> {
  await gallery(page, seed, "/agents");
  const link = page.locator("#main").getByRole("link", { name, exact: true });
  await expect(link).toBeVisible({ timeout: FIRST_PAINT_MS });
  const href = (await link.getAttribute("href"))!;
  return decodeURIComponent(href.split("?")[0].split("/").pop()!);
}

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
  await gallery(page, SUPPORT_BOT, "/agents");
  const card = page.locator("#main").getByRole("listitem").filter({ has: page.getByRole("link", { name: "Support bot", exact: true }) });
  await expect(card).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expectAvatars(card, 32, 1);
  const id = decodeURIComponent((await card.getByRole("link", { name: "Support bot", exact: true }).getAttribute("href"))!.split("/").pop()!);
  await expectNamedBy(card, storedSeedOf(id));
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
  await gallery(page, SUPPORT_BOT, "/runs");
  const title = page.getByTestId("run-title").first();
  await expect(title).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expectAvatars(title, 20, 1);
  await page.getByRole("link").filter({ has: title }).click();
  const meta = page.getByTestId("run-meta");
  await expect(meta).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expectAvatars(meta, 20, 1);
  const id = decodeURIComponent((await page.getByTestId("run-agent-link").getAttribute("href"))!.split("/").pop()!);
  await expectNamedBy(meta, storedSeedOf(id));
  // The link to the agent is still named by the agent's name alone.
  await expect(page.getByTestId("run-agent-link")).toHaveAccessibleName("Support bot");
});

test("a workflow's agent step shows the agent's robot and its name", async ({ page }) => {
  const reader = await agentIdOf(page, "unpublished_agent", "Page reader");
  await gallery(page, "unpublished_agent", "/workflows");
  await page.locator("#main").getByRole("link", { name: "Website to CSV", exact: true }).click();
  const step = page.locator('.react-flow__node[data-id="read"]');
  await expect(step).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(step).toContainText("Agent · Page reader", { timeout: FIRST_PAINT_MS });
  await expectAvatars(step, 32, 1);
  await expectNamedBy(step, reader);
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
  await page.getByRole("radio", { name: "View as list" }).check({ force: true });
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

test("the runs' What ran filter names each agent by its avatar, on the option and on the button once chosen", async ({ page }) => {
  const seed = storedSeedOf(await agentIdOf(page, SUPPORT_BOT, "Support bot"));
  await gallery(page, SUPPORT_BOT, "/runs");
  const button = page.getByTestId("what-ran");
  await expect(button).toBeVisible({ timeout: FIRST_PAINT_MS });
  await button.click();
  const option = page.getByRole("option", { name: "Support bot", exact: true });
  await expectNamedBy(option, seed);
  await expectAvatars(option, 16, 1);
  await option.click();
  await expectNamedBy(button, seed);
  await expect(button).toHaveAccessibleName(/Support bot/);
});

test("Home's rows lead with the avatar of the agent they name: runs, Needs you and drafts", async ({ page }) => {
  const seed = "assistant=ready&onboarded&home_since=items";
  const ids = new Map<string, string>();
  for (const name of ["Ticket triage", "Meeting notes", "Daily news", "Email replies"]) ids.set(name, await agentIdOf(page, seed, name));
  await gallery(page, seed, "/");
  for (const [name, id] of ids) {
    const row = page.locator(".home-row").filter({ hasText: name }).first();
    await expect(row).toBeVisible({ timeout: FIRST_PAINT_MS });
    await expectNamedBy(row, id);
    await expectAvatars(row, 20, 1);
  }
  await settled(page);
  expect(await axe(page), "home with avatars").toEqual([]);
});

test("approvals name the agent whose run waits by its avatar, in the list and on the request's page", async ({ page }) => {
  const id = await agentIdOf(page, "pending", "Report bot");
  await gallery(page, "pending", "/runs/pending");
  const row = page.locator('[data-pending-id="pact_tool"]');
  await expect(row.getByTestId("pending-what")).toHaveText("Report bot", { timeout: FIRST_PAINT_MS });
  await expectNamedBy(row.getByTestId("pending-meta"), id);
  await settled(page);
  expect(await axe(page), "approvals with avatars").toEqual([]);
  await row.getByRole("link", { name: "Send the weekly report by email" }).click();
  const meta = page.getByTestId("pending-meta");
  await expect(meta.getByTestId("pending-what")).toHaveText("Report bot", { timeout: FIRST_PAINT_MS });
  await expectNamedBy(meta, id);
  await expectAvatars(meta, 20, 1);
});

test("Settings > Usage names each agent version by the agent's avatar", async ({ page }) => {
  const id = await agentIdOf(page, "usage", "Report bot");
  await gallery(page, "usage", "/settings/usage");
  await page.getByRole("tab", { name: "By agent" }).click();
  const row = page.getByRole("table", { name: "Usage by agent version" }).locator("tbody tr").filter({ hasText: "Report bot" }).first();
  await expect(row).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expectNamedBy(row, id);
  await expectAvatars(row, 20);
});

test("a workflow's Run tab names its unpublished agent by its avatar", async ({ page }) => {
  const reader = await agentIdOf(page, "unpublished_agent", "Page reader");
  await gallery(page, "unpublished_agent", "/workflows");
  await page.locator("#main").getByRole("link", { name: "Website to CSV", exact: true }).click();
  await page.getByRole("tab", { name: "Run", exact: true }).click();
  const notice = page.getByTestId("run-agent-unpublished");
  await expect(notice).toContainText("Page reader", { timeout: FIRST_PAINT_MS });
  await expectNamedBy(notice, reader);
  await expectAvatars(notice, 20, 1);
});

test("the chat's turn in flight starts with the agent's avatar, as its answer will", async ({ page }) => {
  const id = await agentIdOf(page, `${SUPPORT_BOT}&run_held`, "Support bot");
  await gallery(page, `${SUPPORT_BOT}&run_held`, `/agents/${encodeURIComponent(id)}?tab=chat`);
  const box = page.getByLabel("Your message");
  await expect(box).toBeEnabled({ timeout: FIRST_PAINT_MS });
  await box.fill("Where is my order?");
  await page.getByRole("button", { name: "Send" }).click();
  const card = page.getByTestId("chat-run-card");
  await expect(card).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expectNamedBy(card, storedSeedOf(id));
  await expectAvatars(card, 20, 1);
});

test("the picture field shows the agent's avatar at 48 px beside the choice", async ({ page }) => {
  const id = await agentIdOf(page, "chat_agent", "Draft helper");
  await gallery(page, "chat_agent", `/agents/${encodeURIComponent(id)}?tab=edit`);
  await openSection(page, "Configuration");
  const field = page.getByTestId("agent-picture-field");
  await field.scrollIntoViewIfNeeded({ timeout: FIRST_PAINT_MS });
  await expectNamedBy(field, id);
  await expectAvatars(field, 48, 1);
});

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
