// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Home's assistant place in a real browser (P3-8b, oaf-ui#19), against `FakeApi` through the
 * development harness: the provider form on a fresh install, the plain refusal of a model that
 * cannot use tools, the onboarding wizard's five-question ceiling, Skip, the technical level, and
 * axe on every state in both themes.
 *
 * The fake's status is decided the way oaf-api#484 decides it (no provider or no assistant default
 * is `needs_provider`; a default without tool calling is `model_cannot_use_tools`), so each state
 * here is reached by putting the install in it rather than by telling the screen what to show.
 */
import { expect, test, type Page } from "./fixtures";
import { AXE_SWEEP_BUDGET_MS, axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const QUESTIONS = [
  "What kind of work do you do?",
  "How comfortable are you with technical settings?",
  "What would you like an agent to take off your plate?",
  "Which tools do you use every day?",
  "Who else on your team will use it?",
  "Anything else I should know?",
];

async function visit(page: Page, query: string, at = "/") {
  await page.goto(`${HARNESS}?screens&${query}&at=${encodeURIComponent(at)}`);
  // The page's main region rather than the navigation's name, which is in the person's language.
  await expect(page.locator("#main")).toBeVisible();
}

const main = (page: Page) => page.locator("#main");

async function answer(page: Page, text: string) {
  await main(page).getByLabel("Your answer").fill(text);
  await main(page).getByRole("button", { name: "Send" }).click();
}


/** Home's "New agent": the New agent modal, filled and started with the assistant (redesign C4a). */
async function startWithAssistant(page: Page, name: string, description: string) {
  await main(page).getByRole("button", { name: "New agent" }).click();
  const dialog = page.getByRole("dialog", { name: "New agent" });
  await dialog.getByRole("textbox", { name: /^Name/ }).fill(name);
  await dialog.getByRole("textbox", { name: /^Short description/ }).fill(description);
  await expect(dialog.getByRole("radio", { name: "With the assistant" })).toBeChecked();
  await dialog.getByRole("button", { name: "Start with the assistant" }).click();
  await expect(dialog).toHaveCount(0);
}

test("first_login_without_provider_shows_provider_form_then_chat", async ({ page }) => {
  await visit(page, "theme=light");
  await expect(main(page).getByRole("heading", { name: "Add a provider" })).toBeVisible();
  // Point at a local Ollama: no key asked for.
  await main(page).getByRole("combobox", { name: "Provider" }).click();
  await page.getByRole("option", { name: "Ollama" }).click();
  await main(page).getByLabel("Name").fill("Local Ollama");
  await main(page).getByLabel("Address").fill("http://localhost:11434");
  await expect(main(page).getByLabel("API key")).toHaveCount(0);
  await main(page).getByRole("button", { name: "Add provider" }).click();

  await expect(main(page).getByRole("heading", { name: "Choose the assistant's model" })).toBeVisible();
  await main(page).getByRole("button", { name: "Use this model" }).click();
  await expect(main(page).getByText(QUESTIONS[0])).toBeVisible();
  await expect(main(page).getByText("Question 1 of at most 5")).toBeVisible();
});

test("a provider added from the model step is selected and its models are offered (oaf-ui#120)", async ({ page }) => {
  await visit(page, "assistant=no_tool_models&theme=light");
  await expect(main(page).getByRole("heading", { name: "Choose the assistant's model" })).toBeVisible();
  await main(page).getByRole("button", { name: "Add another provider" }).click();
  await main(page).getByRole("combobox", { name: "Provider" }).click();
  await page.getByRole("option", { name: "OpenRouter" }).click();
  await main(page).getByLabel("Name").fill("OpenRouter");
  await main(page).getByLabel("API key").fill("sk-or-test");
  await main(page).getByRole("button", { name: "Add provider" }).click();

  await expect(main(page).getByRole("heading", { name: "Choose the assistant's model" })).toBeVisible();
  // Without touching anything: a model of the provider just added is selected, and the one list
  // offers its models, each with its provider.
  await expect(main(page).getByRole("combobox", { name: "Model" })).toHaveText("model-1 (OpenRouter)");
  await main(page).getByRole("combobox", { name: "Model" }).click();
  await expect(page.getByRole("option")).toHaveText(["model-1 (OpenRouter)", "model-2 (OpenRouter)", "model-3 (OpenRouter)"]);
  await page.getByRole("option", { name: "model-1 (OpenRouter)" }).click();
  await main(page).getByRole("button", { name: "Use this model" }).click();
  await expect(main(page).getByText(QUESTIONS[0])).toBeVisible();
});

for (const [lang, words] of [
  ["en", "This model can't use tools, so it can't build for you. Pick another."],
  ["es", "Este modelo no puede usar herramientas, así que no puede construir por ti. Elige otro."],
] as const) {
  test(`model_without_tools_is_refused_in_plain_words_in_en_and_es (${lang})`, async ({ page }) => {
    // The signed-in person's language is what the shell shows the catalogue in.
    await visit(page, `assistant=tools_missing&lang=${lang}&theme=light`);
    await expect(main(page).getByText(words)).toBeVisible();
    await expect(main(page).getByRole("button", { name: lang === "es" ? "Usar este modelo" : "Use this model" })).toBeVisible();
  });
}

test("wizard_never_shows_a_sixth_question", async ({ page }) => {
  test.setTimeout(90_000);
  await visit(page, "assistant=ready&assistant_chatty&theme=light");
  for (let i = 0; i < 5; i++) {
    await expect(main(page).getByText(QUESTIONS[i])).toBeVisible();
    await expect(main(page).getByText(`Question ${i + 1} of at most 5`)).toBeVisible();
    await answer(page, `answer ${i + 1}`);
  }
  await expect(main(page).getByRole("heading", { name: "Start an agent or a workflow" })).toBeVisible();
  await expect(main(page).getByText(QUESTIONS[5])).toHaveCount(0);
  await expect(main(page).getByText(/Question 6/)).toHaveCount(0);
  await expect(main(page).getByRole("button", { name: "New workflow" })).toBeEnabled();
});

test("onboarding ends with one suggestion from the answers; Build this opens New agent with it, and starting builds it (OpenAgenticFramework#569)", async ({ page }) => {
  test.setTimeout(90_000);
  await visit(page, "assistant=ready&agent_builder&theme=light");
  const answers = ["I run a small online shop", "Not technical at all", "answering order and shipping questions in Spanish", "Email and Shopify", "Just me"];
  for (let i = 0; i < 5; i++) {
    await expect(main(page).getByText(QUESTIONS[i])).toBeVisible();
    await answer(page, answers[i]);
  }
  const card = main(page).getByTestId("onboarding-suggestion");
  await expect(card.getByRole("heading", { name: "Here's something to build first" })).toBeVisible();
  // It names something the person said, and the generic choice stays below it.
  await expect(card.locator("p.font-medium")).toContainText("order and shipping questions in Spanish");
  await expect(main(page).getByRole("heading", { name: "Start an agent or a workflow" })).toBeVisible();
  await expect(main(page).getByRole("button", { name: "New agent" })).toBeEnabled();
  const request = (await card.locator("p.text-fg-muted").textContent()) ?? "";
  expect(request).toContain("order and shipping questions in Spanish");

  await card.getByRole("button", { name: "Build this" }).click();
  // The New agent modal carries it: the request is the description, nothing is sent yet (redesign C4a).
  const dialog = page.getByRole("dialog", { name: "New agent" });
  await expect(dialog.getByRole("textbox", { name: /^Short description/ })).toHaveValue(request);
  // A short name, not the suggestion's whole sentence (oaf-ui#141, A14).
  const title = (await card.locator("p.font-medium").textContent()) ?? "";
  const name = dialog.getByRole("textbox", { name: /^Name/ });
  await expect(name).toHaveValue("Agent: answering order and shipping");
  expect(title).not.toBe(await name.inputValue());
  await expect(dialog.getByRole("radio", { name: "With the assistant" })).toBeChecked();
  await dialog.getByRole("button", { name: "Start with the assistant" }).click();
  await expect(page).toHaveURL(/agents%2Fbuild%2F|\/agents\/build\//);
  await expect(main(page).getByTestId("builder-canvas")).toBeVisible();
  // The description went as the first message, so the builder does not open empty (OpenAgenticFramework#52).
  await expect(main(page)).toContainText(request);
  // The assistant's run took it as its input and acted on it: its steps are counted in the chat
  // (their detail is the builder log's, OpenAgenticFramework#600).
  await expect(main(page).getByTestId("assistant-steps")).toContainText(/\d+ actions?/);
});

test("Build this on a workflow suggestion opens the workflow builder with it prefilled, not sent (OpenAgenticFramework#52)", async ({ page }) => {
  await visit(page, "assistant=ready&onboarded&workflow_builder&suggestion=workflow&theme=light");
  const card = main(page).getByTestId("onboarding-suggestion");
  const request = (await card.locator("p.text-fg-muted").textContent()) ?? "";
  expect(request).not.toBe("");
  await card.getByRole("button", { name: "Build this" }).click();
  await expect(page).toHaveURL(/workflows%2Fbuild%2F|\/workflows\/build\//);
  await expect(main(page).getByLabel("Message the assistant")).toHaveValue(request);
  await expect(main(page).getByTestId("assistant-steps")).toHaveCount(0);
});

test("an onboarding that ends with no suggestion shows the generic choice alone (OpenAgenticFramework#569)", async ({ page }) => {
  test.setTimeout(90_000);
  // A model that gave none, or a run that failed after the save: never a blank page.
  await visit(page, "assistant=ready&assistant_no_suggestion&theme=light");
  for (let i = 0; i < 5; i++) {
    await expect(main(page).getByText(QUESTIONS[i])).toBeVisible();
    await answer(page, `answer ${i + 1}`);
  }
  await expect(main(page).getByRole("heading", { name: "Start an agent or a workflow" })).toBeVisible();
  await expect(main(page).getByTestId("onboarding-suggestion")).toHaveCount(0);
  await expect(main(page).getByRole("button", { name: "New agent" })).toBeEnabled();
  await expect(main(page).getByRole("button", { name: "New workflow" })).toBeEnabled();
});

test("Home v2: the start leads, the list sits beside it from 1200 px and under it on a phone, with no sideways scroll", async ({ page }) => {
  for (const [width, height, beside] of [
    [1440, 900, true],
    [1920, 1080, true],
    [390, 844, false],
  ] as const) {
    await page.setViewportSize({ width, height });
    await visit(page, "assistant=ready&onboarded&home_since=items&theme=light");
    const start = main(page).getByRole("heading", { name: "Start an agent or a workflow", level: 1 });
    const since = main(page).getByRole("heading", { name: "Since your last visit" });
    await expect(main(page).getByRole("list", { name: "Runs" })).toBeVisible();
    const a = (await start.boundingBox())!;
    const b = (await since.boundingBox())!;
    expect(beside ? b.x > a.x + a.width : b.y > a.y + a.height, `${width}`).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${width}`).toBe(true);
    // Every link and button in the list is at least 44 px tall on a phone (the touch target).
    if (!beside) {
      const heights = await main(page).getByTestId("home-since").locator("a, button").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
      expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
    }
  }
});

test("skip_goes_to_empty_agents", async ({ page }) => {
  await visit(page, "assistant=ready&theme=light");
  await main(page).getByRole("link", { name: "Skip for now" }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/agents");
  await expect(main(page).getByRole("heading", { name: "No agents yet" })).toBeVisible();
});

for (const [level, open] of [
  ["technical", true],
  ["non-technical", false],
] as const) {
  test(`technical_level_switches_default_views (${level})`, async ({ page }) => {
    await visit(page, `assistant=ready&onboarded&agent_builder&technical_level=${level}&theme=light`);
    await startWithAssistant(page, "Billing bot", "A bot for billing questions");
    // The steps are the builder log's (OpenAgenticFramework#600): words in both views, never the
    // tool id, and the technical view opens the raw call by default. The log is the builder's Steps
    // tab, opened from its last-step line (redesign C4b, oaf-ui#101).
    await main(page).getByTestId("builder-last-step").click();
    const step = page.getByRole("tabpanel", { name: "Steps" }).getByTestId("builder-log-line").filter({ hasText: "Created the agent" });
    await expect(step).toBeVisible();
    await expect(step).not.toContainText("agents.create");
    await expect(step.getByRole("button")).toHaveAttribute("aria-expanded", String(open));
    await expect(step.locator("pre")).toHaveCount(open ? 1 : 0);
  });
}

test("build_an_agent_from_home_opens_the_builder_where_its_requests_are_approved", async ({ page }) => {
  // oaf-ui#112: Home's own chat showed no approval cards, so the assistant's first request waited
  // for ever. "New agent" opens the New agent modal, and starting with the assistant opens the
  // agent builder, which shows them as they arrive.
  await visit(page, "assistant=ready&onboarded&agent_builder&theme=light");
  await startWithAssistant(page, "Refund answers", "Answer questions about our refund policy.");
  await expect(page).toHaveURL(/agents%2Fbuild%2F|\/agents\/build\//);
  // The builder's one panel holds the conversation, and the request arrives in it (redesign C4b).
  const card = page.getByRole("region", { name: "Builder panel" }).getByTestId("approval-card");
  // The fake assistant names the agent from the first message, which now starts with the name given.
  await expect(card).toContainText("Test Build an agent called “Refund answers”");
  await expect(card.getByRole("button", { name: "Approve" })).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (Home's assistant place, ${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    const scan = async (label: string) => {
      await inTheme(page, theme);
      await settled(page);
      expect(await axe(page), `${theme} ${label}`).toEqual([]);
    };

    await visit(page, `theme=${theme}`);
    await expect(main(page).getByRole("heading", { name: "Add a provider" })).toBeVisible();
    await scan("provider form");

    await visit(page, `providers&theme=${theme}`);
    await expect(main(page).getByRole("heading", { name: "Choose the assistant's model" })).toBeVisible();
    await scan("model picker");

    await visit(page, `assistant=tools_missing&theme=${theme}`);
    await expect(main(page).getByRole("heading", { name: "Pick another model" })).toBeVisible();
    await scan("model cannot use tools");

    await visit(page, `assistant=ready&theme=${theme}`);
    await expect(main(page).getByText(QUESTIONS[0])).toBeVisible();
    await scan("onboarding wizard");

    await visit(page, `assistant=ready&onboarded&suggestion=agent&theme=${theme}`);
    await expect(main(page).getByRole("button", { name: "Build this" })).toBeVisible();
    await scan("onboarding suggestion");

    // Home v2: the start and "Since your last visit" with rows, the 5-row cap, nothing new, and a role that may
    // build nothing (the approved Home mockup v2).
    await visit(page, `assistant=ready&onboarded&home_since=items&theme=${theme}`);
    await expect(main(page).getByRole("list", { name: "Runs" })).toBeVisible();
    await scan("home, since your last visit");
    await visit(page, `assistant=ready&onboarded&home_since=long&theme=${theme}`);
    await expect(main(page).getByText("Showing 5 of", { exact: false })).toBeVisible();
    await scan("home, long list");
    await visit(page, `assistant=ready&onboarded&theme=${theme}`);
    await expect(main(page).getByTestId("home-calm")).toBeVisible();
    await scan("home, nothing new");
    await visit(page, `assistant=ready&onboarded&home_since=items&role=viewer&theme=${theme}`);
    await expect(main(page).getByRole("heading", { name: "Welcome back" })).toBeVisible();
    await scan("home, no permission");

    await visit(page, `assistant=ready&onboarded&technical_level=technical&theme=${theme}`);
    await startWithAssistant(page, "Greeter", "Hello");
    await expect(main(page).getByTestId("assistant-steps")).toBeVisible();
    await scan("build conversation, technical view");
  });
}

test("keyboard: the wizard is answered and skipped without a pointer", async ({ page }) => {
  await visit(page, "assistant=ready&theme=light");
  await expect(main(page).getByText(QUESTIONS[0])).toBeVisible();
  await main(page).getByLabel("Your answer").focus();
  await page.keyboard.type("I run a bakery");
  await page.keyboard.press("Tab");
  await expect(main(page).getByRole("button", { name: "Send" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(main(page).getByText(QUESTIONS[1])).toBeVisible();
  await main(page).getByRole("link", { name: "Skip for now" }).focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/agents");
});

test("See runs since opens Runs since the last visit: the moment is named, the filter shown, and removed in one step", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const theme of ["light", "dark"] as const) {
    // `mixed` has a workflow run with a step run of its own and a test run: rows Runs lists and Home does not count.
    await visit(page, `assistant=ready&onboarded&home_since=mixed&theme=${theme}`);
    const link = main(page).getByTestId("home-see-all");
    // The link names the moment and carries no count, because Runs lists more rows than Home counts.
    await expect(link).toHaveText(/^See runs since \S/);
    await expect(link).not.toContainText(/\d+ runs/);
    await link.click();
    await expect(page).toHaveURL(/\/runs\?since=/);
    const table = main(page).getByRole("table", { name: "Runs" });
    await expect(table.getByRole("row").nth(1)).toBeVisible();
    await expect(main(page).getByRole("button", { name: /^Started: Since / })).toBeVisible();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /runs?since`).toEqual([]);
    const clear = main(page).getByRole("button", { name: /^Clear the filter Since / });
    // The way out is a control of the filter row's own size (44 px on touch and phones, the DS target rule).
    const started = (await main(page).getByRole("button", { name: /^Started: Since / }).boundingBox())!;
    expect((await clear.boundingBox())!.height).toBe(started.height);
    await clear.click();
    await expect(main(page).getByRole("button", { name: "Started: Any time" })).toBeVisible();
    await expect(main(page).getByRole("button", { name: "Started: Any time" })).toBeFocused();
    expect(new URL(page.url()).searchParams.has("since")).toBe(false);
  }
});

test("Runs since on a phone: Filters (1), the moment under it, Clear, and no sideways scroll", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page, "home_since=items&theme=light", `/runs?since=${encodeURIComponent(new Date(Date.now() - 86_400_000).toISOString())}`);
  await expect(main(page).getByTestId("phone-filters")).toHaveText(/Filters \(1\)/);
  await expect(main(page).getByTestId("runs-since-phone")).toHaveText(/^Since /);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await settled(page);
  expect(await axe(page), "390 /runs?since").toEqual([]);
  const clear = main(page).getByRole("button", { name: /^Clear/ });
  const clearBox = (await clear.boundingBox())!;
  expect(clearBox.height).toBeGreaterThanOrEqual(44);
  // Clear stays on the row of Filters: the moment's caption gives way to it.
  const filtersBox = (await main(page).getByTestId("phone-filters").boundingBox())!;
  expect(Math.abs(clearBox.y + clearBox.height / 2 - (filtersBox.y + filtersBox.height / 2))).toBeLessThan(4);
  await clear.click();
  await expect(main(page).getByTestId("runs-since-phone")).toHaveCount(0);
  expect(new URL(page.url()).searchParams.has("since")).toBe(false);
});
