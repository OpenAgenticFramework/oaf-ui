// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workspace's model settings (OpenAgenticFramework#592) in a real browser, against `FakeApi`
 * through the development harness, one test per "Done when" item of the issue.
 *
 * `?model_defaults` gives the install four models: `model-3` cannot use tools and `model-4` is an
 * embedding model. The new-agent default is `model-1`, the fallback order `model-2`, the embedding
 * default `model-4`, and "Pinned bot" is a published agent on `model-2` of its own.
 * `window.__oafAssistantRunModel()` is the model the newest assistant run started with (the run's
 * `model_name` on the service), and `window.__oafAgentModel(name)` an agent's own model.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, openSection, settled } from "./helpers";
import { startAgentBuild } from "./builder-helpers";

const HARNESS = "/ds-gallery.html";
const MODEL = (n: number) => `model-${n} (Anthropic)`;
const ref = (n: number) => expect.objectContaining({ model_name: `model-${n}` });

/** Settings → Models, the one place the assistant's model is changed (oaf-ui#109). */
async function visit(page: Page, query = "", theme: "light" | "dark" = "light", path = "/settings/models") {
  await page.goto(`${HARNESS}?screens&assistant=ready&onboarded&agent_builder&model_defaults&theme=${theme}${query}&at=${encodeURIComponent(path)}`);
  await expect(models(page)).toBeVisible();
}

const models = (page: Page) => page.locator("#main").getByRole("region", { name: "Models" });
const runModel = (page: Page) => page.evaluate(() => (window as unknown as { __oafAssistantRunModel(): unknown }).__oafAssistantRunModel());
const agentModel = (page: Page, name: string) => page.evaluate((n) => (window as unknown as { __oafAgentModel(name: string): unknown }).__oafAgentModel(n), name);

async function choose(page: Page, label: string, option: string) {
  await models(page).getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

/** Each field saves as it is chosen (oaf-ui#135): the section's status says so, and there is no Save button. */
async function saved(page: Page) {
  await expect(models(page).getByRole("status")).toHaveText("Saved");
  await expect(models(page).getByRole("button", { name: /save/i })).toHaveCount(0);
}

/**
 * Moves inside the page as a link does. A reload would start a new `FakeApi` and lose what was saved,
 * so the settings and what is checked after them have to share one page load.
 */
async function goInApp(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState(null, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

/** Starts the agent builder in the New agent modal (`/agents/build` opens it), as a person would after changing the settings. */
async function build(page: Page) {
  await goInApp(page, "/agents/build");
  await startAgentBuild(page, "Answer questions about our refund policy.");
}

test("an owner changes the assistant's model, and the next assistant run uses it", async ({ page }) => {
  await visit(page);
  // Only models that can use tools: model-3 (no tools) and model-4 (embeddings) are not offered.
  await models(page).getByRole("combobox", { name: "The assistant's model" }).click();
  await expect(page.getByRole("option")).toHaveText([MODEL(1), MODEL(2)]);
  await page.getByRole("option", { name: MODEL(2) }).click();
  await saved(page);

  await build(page);
  await expect.poll(() => runModel(page)).toEqual(ref(2));
});

test("Home names the assistant's model, and Change model leads to Settings, Models", async ({ page }) => {
  await page.goto(`${HARNESS}?screens&assistant=ready&onboarded&agent_builder&model_defaults&theme=light&at=%2F`);
  const change = page.locator("#main").getByRole("link", { name: "Change model", exact: true });
  await expect(change).toHaveAttribute("href", "/settings/models");
  // No second picker on Home once the assistant can work.
  await expect(page.locator("#main").getByRole("combobox")).toHaveCount(0);
  await change.click();
  await expect(models(page)).toBeVisible();
  await expect(page.getByRole("link", { name: "Models", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(models(page).getByRole("combobox", { name: "The assistant's model" })).toBeVisible();
});

test("an owner changes the new-agent model, and an agent the assistant creates carries it", async ({ page }) => {
  await visit(page);
  await choose(page, "New agents use", MODEL(3));
  await saved(page);

  await build(page);
  // The fake names the agent after the first message, which the New agent modal writes from the name and the description.
  await expect.poll(() => agentModel(page, "Build an agent called “Refund answers”.\n\nAnswer questions about our refund policy".slice(0, 60))).toEqual(ref(3));
});

test("a member without provider.manage sees the values and no controls", async ({ page }) => {
  await visit(page, "&role=builder");
  const section = models(page);
  await expect(section.getByText("The assistant's model")).toBeVisible();
  await expect(section.getByText(MODEL(1))).toHaveCount(2);
  await expect(section.getByText(MODEL(2))).toBeVisible();
  await expect(section.getByText(MODEL(4))).toBeVisible();
  await expect(section.getByRole("combobox")).toHaveCount(0);
  await expect(section.getByRole("button")).toHaveCount(0);
  await expect(section.getByText("Only an admin or the owner can change these.")).toBeVisible();
});

test("the agent's own model on AI & Tools is unchanged by any of this", async ({ page }) => {
  await visit(page);
  await choose(page, "The assistant's model", MODEL(2));
  await saved(page);
  await choose(page, "New agents use", MODEL(3));
  await saved(page);
  // A fallback row keeps its height: a 36 px icon button and 6 px above and below.
  const row = models(page).getByRole("list", { name: "Fallback order" }).getByRole("listitem").first();
  expect((await row.boundingBox())?.height).toBe(48);
  await models(page).getByRole("button", { name: `Remove ${MODEL(2)} from the fallbacks` }).click();
  await expect(models(page).getByText("No fallbacks yet.")).toBeVisible();
  await saved(page);
  expect(await agentModel(page, "Pinned bot")).toEqual(ref(2));

  // And the agent's own page still shows its own model on AI & Tools.
  await goInApp(page, "/agents");
  await page.locator("#main").getByRole("link", { name: "Pinned bot", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pinned bot" })).toBeVisible();
  await openSection(page, "AI & Tools");
  await expect(page.locator("#main").getByText("model-2").first()).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  test(`the models section is axe-clean in the ${theme} theme, for an owner and a member`, async ({ page }) => {
    for (const role of ["", "&role=builder"]) {
      // Signed in, the theme is the person's stored choice, which `?theme=` sets.
      await visit(page, role, theme);
      await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark).*$/);
      await settled(page);
      expect(await axe(page, "#main")).toEqual([]);
    }
  });
}
