// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Run, always in sight** (the user's ask, 2026-12-29: "agents have no Run button, only Publish"), against `FakeApi`
 * through the development harness:
 *
 * - A published agent the role may run has Run in the panel's head, named "Run <agent>", beside the line saying which
 *   version runs. Without an input form it opens Chat on the published version, the message box focused, its hint
 *   saying a message runs it; with a form it says "Run…" and opens the form, and Cancel gives focus back to Run.
 * - A role without `agent.run` has no Run; a never-published draft has no Run but Try (Chat on the draft) beside
 *   Publish, and the line says what Try does. Never a dead button.
 * - The agents list has Run on published cards (a pointer shortcut: the card stays one control and one Tab stop,
 *   oaf-ui#334), and Home's runs rows "Run again": both open the agent's page as Run does there.
 * - On a phone Run spans the sheet's peek at the 44 px touch size, with Edit before it for whoever may edit.
 * - oaf-ui#344: the Edit section list does not move while the head's late buttons load.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function visit(page: Page, query: string, at = "/agents") {
  await page.goto(`${HARNESS}?screens&providers&${query}&at=${encodeURIComponent(at)}`);
  await expect(page.locator("#main")).toBeVisible();
}

async function openAgent(page: Page, query: string, name: string) {
  await visit(page, query);
  await page.locator("#main").getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

/** The panel's head (its `<header>` inside a region is not a banner landmark in a browser). */
const head = (page: Page) => page.locator(".oaf-panel-head");
const publishedBox = (page: Page) => page.getByTestId("chat-published").getByRole("textbox");
const draftBox = (page: Page) => page.getByTestId("chat-draft").getByRole("textbox");

test("a published agent: Run in the head, by keyboard, opens Chat with its box focused (en and es)", async ({ page }) => {
  await openAgent(page, "run", "Digest bot");
  await expect(head(page).getByTestId("run-line")).toHaveText("Runs Published v1");
  const run = head(page).getByRole("button", { name: "Run Digest bot", exact: true });
  await expect(run).toHaveText("Run");
  await page.getByRole("tab", { name: "Runs", exact: true }).click();
  await run.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("tab", { name: "Chat", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(publishedBox(page)).toBeFocused();
  await expect(publishedBox(page)).toHaveAttribute("placeholder", "Write a message to run Published v1");

  await openAgent(page, "run&lang=es", "Digest bot");
  await expect(head(page).getByTestId("run-line")).toHaveText("Ejecuta Publicado v1");
  const ejecutar = head(page).getByRole("button", { name: "Ejecutar Digest bot", exact: true });
  await expect(ejecutar).toHaveText("Ejecutar");
  await ejecutar.click();
  await expect(publishedBox(page)).toBeFocused();
  await expect(publishedBox(page)).toHaveAttribute("placeholder", "Escribe un mensaje para ejecutar Publicado v1");
});

test("an agent with an input form: Run… opens the form, and Cancel gives focus back to Run", async ({ page }) => {
  await openAgent(page, "run", "Feed reader");
  const run = head(page).getByRole("button", { name: "Run Feed reader", exact: true });
  await expect(run).toHaveText("Run…");
  await run.click();
  const dialog = page.getByRole("dialog", { name: "Run Feed reader" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(run).toBeFocused();
});

test("a role without run has no Run; the head still says which version runs", async ({ page }) => {
  await openAgent(page, "run&role=viewer", "Digest bot");
  await expect(head(page).getByTestId("run-line")).toHaveText("Runs Published v1");
  await expect(page.getByRole("button", { name: /^Run/ })).toHaveCount(0);
});

test("a never-published draft: no Run, Try beside Publish, and Try opens Chat on the draft (en and es)", async ({ page }) => {
  await openAgent(page, "profile&theme=light", "Open draft");
  await expect(head(page).getByTestId("save-state")).toHaveText("Not published. Try runs the draft.");
  await expect(head(page).getByRole("button", { name: /^Run/ })).toHaveCount(0);
  await expect(head(page).getByRole("button", { name: "Publish", exact: true })).toBeVisible();
  await head(page).getByRole("button", { name: "Try the Open draft draft", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Chat", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(draftBox(page)).toBeFocused();

  await openAgent(page, "profile&lang=es&theme=light", "Open draft");
  await expect(head(page).getByTestId("save-state")).toHaveText("Sin publicar. Probar ejecuta el borrador.");
  await expect(head(page).getByRole("button", { name: "Probar el borrador de Open draft", exact: true })).toHaveText("Probar");
});

test("the agents list: Run on published cards only, a pointer shortcut that keeps the card one Tab stop (oaf-ui#334)", async ({ page }) => {
  await visit(page, "profile&theme=light");
  const card = (name: string) => page.locator("#main li").filter({ has: page.getByRole("link", { name, exact: true }) });
  const run = (name: string) => card(name).getByTestId("agent-card-run");
  await expect(run("Triage bot")).toHaveText("Run");
  for (const draft of ["Open draft", "Invoice reader"]) await expect(run(draft)).toHaveCount(0);
  // One control per card: Run is out of the Tab order and the accessibility tree; Tab goes card to card.
  await expect(card("Triage bot").getByRole("link")).toHaveCount(1);
  await expect(run("Triage bot")).toHaveAttribute("tabindex", "-1");
  const box = (await run("Triage bot").boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(24);
  await run("Triage bot").click();
  await expect(page.getByRole("heading", { level: 1, name: "Triage bot" })).toBeVisible();
  await expect(publishedBox(page)).toBeFocused();
  // Read once: a reload does not run it again.
  expect(new URL(page.url()).searchParams.has("start")).toBe(false);

  // An agent with a form: its form opens.
  await visit(page, "run&theme=light");
  await run("Feed reader").click();
  await expect(page.getByRole("dialog", { name: "Run Feed reader" })).toBeVisible();

  await visit(page, "profile&role=viewer&theme=light");
  await expect(card("Triage bot")).toBeVisible();
  await expect(page.getByTestId("agent-card-run")).toHaveCount(0);
});

test("Home: Run again on an agent's runs row opens its page as Run does", async ({ page }) => {
  await visit(page, "assistant=ready&onboarded&home_since=items&theme=light", "/");
  const runs = page.locator("#main").getByRole("list", { name: "Runs" });
  const again = runs.getByRole("link", { name: "Run again: Meeting notes" });
  await expect(again).toHaveText("Run again");
  await again.click();
  await expect(page.getByRole("heading", { level: 1, name: "Meeting notes" })).toBeVisible();
  await expect(publishedBox(page)).toBeFocused();

  await visit(page, "assistant=ready&onboarded&home_since=items&lang=es&theme=light", "/");
  await expect(page.locator("#main").getByRole("link", { name: "Ejecutar de nuevo: Meeting notes", exact: true })).toBeVisible();

  await visit(page, "assistant=ready&onboarded&home_since=items&role=viewer&theme=light", "/");
  await expect(page.locator("#main").getByRole("list", { name: "Runs" })).toBeVisible();
  await expect(page.getByTestId("home-run-again")).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("Run spans the sheet's peek (with Edit) at the touch size, and a tap raises Chat with its box focused", async ({ page }) => {
    await openAgent(page, "run&theme=light", "Digest bot");
    const run = page.getByRole("button", { name: "Run Digest bot", exact: true });
    await expect(run).toBeVisible();
    const box = (await run.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    // To the edge but the head's own inset (16 px), under the open/close toggle; Edit shares the row before it
    // for whoever may edit (agent-edit-button.spec.ts).
    expect(box.x + box.width).toBeCloseTo(390 - 16, 0);
    const edit = (await page.getByRole("button", { name: "Edit Digest bot", exact: true }).boundingBox())!;
    expect(edit.x).toBeCloseTo(16, 0);
    // The line steps aside on the phone: the badge says the version.
    await expect(page.getByTestId("run-line")).toBeHidden();
    await run.tap();
    await expect(publishedBox(page)).toBeFocused();
    await expect(publishedBox(page)).toBeInViewport();
  });
});

for (const theme of ["light", "dark"] as const) {
  test(`axe on the head with Run, and on the draft's Try and Publish (${theme})`, async ({ page }) => {
    await openAgent(page, `run&theme=${theme}`, "Digest bot");
    await inTheme(page, theme);
    await expect(head(page).getByRole("button", { name: "Run Digest bot" })).toBeEnabled();
    expect(await axe(page, ".oaf-panel-head"), `${theme} published head`).toEqual([]);
    await openAgent(page, `profile&theme=${theme}`, "Open draft");
    await inTheme(page, theme);
    await expect(head(page).getByRole("button", { name: "Publish", exact: true })).toBeVisible();
    expect(await axe(page, ".oaf-panel-head"), `${theme} draft head`).toEqual([]);
  });
}

test("oaf-ui#344: the Edit section list does not move while the head's late buttons load", async ({ page }) => {
  // The buttons above the list load their code late (Publish, Change with the assistant): held here so the list is
  // measured before and after they arrive, every time, rather than only when the machine is slow.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  for (const module of ["**/src/screens/m06/DraftActions.tsx*", "**/src/screens/m15/ChangeWithAssistant.tsx*"])
    await page.route(module, async (route) => {
      await held;
      await route.continue();
    });
  await visit(page, "profile&assistant=ready&theme=light");
  await page.locator("#main").getByRole("link", { name: "Open draft", exact: true }).click();
  const list = page.getByRole("list", { name: "Edit sections" });
  await expect(list).toBeVisible();
  await expect(page.getByRole("button", { name: "Change with the assistant" })).toHaveCount(0);
  const before = (await list.boundingBox())!;
  release();
  await expect(page.getByRole("button", { name: "Change with the assistant" })).toBeVisible();
  await expect(head(page).getByRole("button", { name: "Publish", exact: true })).toBeVisible();
  const after = (await list.boundingBox())!;
  expect(after.y).toBe(before.y);
  expect(after.x).toBe(before.x);
});
