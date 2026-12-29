// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What the browser specs share. Not collected as a suite: Playwright only picks up `*.spec.ts`.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";

export const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/**
 * Scans the page, or only an open modal layer: while a modal is open the rest is hidden on purpose.
 *
 * The node's own summary is included — a `color-contrast` violation without its ratio sends the
 * reader back to CI for another run, which is exactly what happened the first time this fired.
 */
export async function axe(page: Page, include?: string): Promise<string[]> {
  await holdTransitions(page, true);
  const builder = new AxeBuilder({ page }).withTags(WCAG);
  if (include) builder.include(include);
  const result = await builder.analyze().finally(() => holdTransitions(page, false));
  return result.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} [${(n.failureSummary ?? "").replace(/\s+/g, " ").trim()}]`).join(" | ")}`,
  );
}

/**
 * Brings every CSS transition on the page to its end state, **after a theme switch** (`axe` holds them for its scan).
 *
 * A filled button's colours transition (`transition-colors`, `duration-normal`). Switching the theme
 * mid-test starts those transitions on the next style recalculation, which can come after `settled`
 * looked and found nothing running; axe then measured a disabled button half way between its light and
 * dark fills, a ratio of no token pair (the m08 editor in dark, now and then). Forcing the recalculation
 * first, then finishing each transition, scans the colours that stay on screen: the end state is the
 * look the contrast pairs (`src/ds/contrast.ts`) check, so no real failure is hidden. Animations
 * (`CSSAnimation`, the spinner, a ring) are left alone: `settled` handles the finite ones, and an
 * endless one is its own steady state.
 */
/**
 * While `on`, no CSS transition runs: one already running jumps to its end, and a change of state during the scan
 * (a button enabled again when a save lands, under load in the middle of a long scan) takes its end colours at once.
 * axe skips a disabled control, so a button enabled again half way through its fade from the disabled fill was
 * measured at a blend of the two (2.21:1 in the m08 editor, dark). A constructed style sheet, so a strict CSP allows
 * it; taken off again after the scan. Animations are not touched.
 */
async function holdTransitions(page: Page, on: boolean): Promise<void> {
  await page.evaluate((hold) => {
    const held = window as unknown as { __oafNoTransitions?: CSSStyleSheet };
    if (hold && !held.__oafNoTransitions) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync("*, *::before, *::after { transition: none !important; }");
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      held.__oafNoTransitions = sheet;
    } else if (!hold && held.__oafNoTransitions) {
      const sheet = held.__oafNoTransitions;
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
      delete held.__oafNoTransitions;
    }
    // Reading a computed style applies it now, so nothing is left half way when the scan starts.
    void getComputedStyle(document.documentElement).color;
  }, on);
}

export async function finishTransitions(page: Page): Promise<void> {
  await page.evaluate(() => {
    // Reading a computed style flushes pending style changes, so a transition about to start has started.
    void getComputedStyle(document.documentElement).color;
    document.body?.getBoundingClientRect();
    for (const a of document.getAnimations()) if (a instanceof CSSTransition) a.finish();
  });
}

/** How long nothing finite may be animating before a page counts as settled. */
const QUIET_MS = 300;

/**
 * Waits until nothing that is *going to* finish drawing is still drawing, **before any axe scan.**
 *
 * A dialog fades and zooms in, so a scan that starts with the overlay half drawn measures the text
 * against a blend of two backgrounds and reports a contrast violation on every label in it — with
 * foreground and background colours that appear in no token, which is the tell. WebKit lost that
 * race where Chromium and Firefox won it, which was the whole of the difference between green on
 * one browser and red on another. `getAnimations` is the browser's own answer to "is it finished",
 * in all three.
 *
 * **The endless ones are excluded, and that is not a detail.** The running-state spinner animates
 * for as long as it is on screen, so a wait for *no* running animation could never end on the
 * gallery — a poll that is indistinguishable from one patiently working. An infinite iteration
 * count means "this is its steady state", so it counts as settled. The explicit timeout is the
 * second bound: if something finite really never finishes, this says so instead of hanging.
 *
 * **One idle instant is not settled.** A line that fades in again on each re-read (the agent
 * builder's "Filled in by the assistant") can be between two fades when it is asked, and the scan
 * then starts in the next one. So nothing may run for `QUIET_MS` in a row. A re-read still on its
 * way is not an animation: a test that knows one is coming waits for what it draws first.
 */
export async function settled(page: Page): Promise<void> {
  await page.waitForFunction(
    ({ quiet, asked }) => {
      // Kept on the page between the polls of this one call, and started over by the next call.
      const held = window as unknown as { __oafQuiet?: { asked: string; since: number | null } };
      if (held.__oafQuiet?.asked !== asked) held.__oafQuiet = { asked, since: null };
      const idle = document.getAnimations().every((a) => {
        if (a.playState !== "running") return true;
        return a.effect?.getTiming().iterations === Infinity;
      });
      if (!idle) held.__oafQuiet.since = null;
      else held.__oafQuiet.since ??= performance.now();
      return held.__oafQuiet.since !== null && performance.now() - held.__oafQuiet.since >= quiet;
    },
    { quiet: QUIET_MS, asked: crypto.randomUUID() },
    { timeout: 5_000 },
  );
}

/**
 * Puts the browser in `theme` and waits for the page to be drawn in it.
 *
 * **Both halves of this are a defect CI found and a developer machine could not.** `?theme=` only
 * reaches the application through the signed-in person's stored choice (`useStoredTheme`, the
 * shell's), so on a signed-out screen it does nothing at all and the "dark" pass was scanning the
 * light theme a second time. Before sign-in the theme follows the system, which is what
 * `emulateMedia` sets — the documented path rather than a prop added for a test.
 *
 * And the class is applied in an effect, so it arrives after the heading does. Scanning without
 * waiting for it measured one theme's text against the other theme's background, which reports a
 * contrast violation on every piece of text.
 */
export async function inTheme(page: Page, theme: "light" | "dark"): Promise<void> {
  await page.emulateMedia({ colorScheme: theme });
  await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark).*$/);
  // The colours of the old theme fade into the new one: finish that, so nothing reads a blend of two.
  await finishTransitions(page);
}

/**
 * The agent page since it became a canvas with one right panel (slice C3a): the former profile tabs
 * (Configuration, AI & Tools, Memory, Triggers & API, Tests) are sections of the panel's Edit tab, and
 * Unpublish, Copy, Delete and Export are in the panel head's ⋯ menu. These are the e2e twins of
 * `src/screens/m06/agentPageTest.ts`.
 *
 * Opens a tab of the panel (Chat, Edit, Runs, Versions) or a section of the Edit tab, choosing Edit
 * first when the list of sections is not on screen and going Back from another section.
 */
export async function openSection(page: Page, name: string): Promise<void> {
  const tab = page.getByRole("tab", { name, exact: true });
  if ((await tab.count()) > 0) {
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    return;
  }
  // A section of Edit (agent-detail-4): one grouped list whose rows push the section in the panel, under Back.
  const title = page.locator(".oaf-pushed-head").getByRole("heading", { level: 2, name, exact: true });
  if (await title.isVisible()) return;
  const list = page.getByRole("list", { name: "Edit sections" });
  const back = page.getByRole("button", { name: "Sections", exact: true });
  if (!(await list.isVisible()) && !(await back.isVisible())) await page.getByRole("tab", { name: "Edit", exact: true }).click();
  if (!(await list.isVisible())) await back.click();
  // Pressed again if the press did not land: what loads above the list moves the rows under the pointer (oaf-ui#344).
  await expect(async () => {
    if (!(await title.isVisible())) await list.getByRole("button", { name, exact: true }).click({ timeout: 2_000 });
    await expect(title).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
}

/**
 * Waits until the published chat is the one that stays. The page first draws a conversation, then puts another in its
 * place once it has read that this version keeps no memory, and a message typed before that is lost (oaf-ui#340).
 */
export async function chatReady(chat: Locator): Promise<void> {
  await expect(chat.getByTestId("chat-memory")).toBeVisible({ timeout: 15_000 });
}

/** Chooses an action of the ⋯ menu ("Copy", "Unpublish", "Delete", "Export"). */
export async function chooseAction(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}

/** The ⋯ menu's actions, read by opening it and closing it again; none when the page has no menu. */
export async function menuActions(page: Page): Promise<string[]> {
  const more = page.getByRole("button", { name: "More actions" });
  if ((await more.count()) === 0) return [];
  await more.click();
  const items = page.getByRole("menuitem");
  await expect(items.first()).toBeVisible();
  const names = (await items.allTextContents()).map((n) => n.trim());
  await page.keyboard.press("Escape");
  await expect(items).toHaveCount(0);
  return names;
}

/**
 * `inTheme` for a screen drawn **before the person's stored theme is known**: signed out, the setup
 * wizard, an approval link, the gate that refuses the first read.
 *
 * Before sign-in the theme follows the system (TOKENS.md › Themes: the default follows the device), so
 * this is `inTheme`: the class must match the emulated system, on the first paint and after the app
 * loads. Call it after every navigation: a new document paints again from the system.
 */
export async function inThemeBeforeSignIn(page: Page, theme: "light" | "dark"): Promise<void> {
  await inTheme(page, theme);
}

/**
 * The budget a **multi-screen axe sweep** gets, instead of Playwright's 30-second default.
 *
 * **The default is sized for one interaction, and these tests are not one interaction.** A sweep
 * loads the harness several times — each load is ~100 module requests to the one development server
 * every worker shares — and runs an axe scan on each screen and each open overlay. Measured with 16
 * workers over three browsers on a 10-core host (which is what a shared runner under another job's
 * load looks like): `connections` took 27.8s, 28.8s and then **33.1s twice, over the 30-second
 * default**, where Chromium took 12–16s for the same work. Firefox is about twice Chromium on axe,
 * so Firefox is where a sweep runs out of budget first — which is the whole of why this looked like
 * a browser-specific defect. Nothing was invisible and no scan found a violation: the page snapshot
 * on both failures shows the screen fully drawn.
 *
 * So the number is not patience bought to make a red test green. It is the measurement these sweeps
 * were always owed, and `runs`, `agents`, `ds` and `operator2` had already each bought their own ad
 * hoc version of it (90s to 240s) for the same reason. It stays a real bound: ~5× the worst
 * measured sweep, so a sweep that genuinely hangs still fails rather than running forever.
 *
 * **It is not a substitute for keeping a sweep small.** A sweep that loops over both themes is two
 * independent sweeps sharing one budget; split it into one test per theme (`setup.spec.ts` already
 * does) and each half gets its own budget and its own worker.
 */
export const AXE_SWEEP_BUDGET_MS = 90_000;

/**
 * Opens the workflow page's list of steps (the outline), which starts closed behind its button, as a
 * person does. A list already open (the choice is remembered) is left open.
 */
export async function showSteps(page: Page): Promise<void> {
  // The workflow page (oaf-ui#114): the canvas toolbar's "View as list" switch shows the list instead.
  const viewAsList = page.getByRole("switch", { name: "View as list" });
  if (await viewAsList.count()) {
    await viewAsList.check();
    await expect(viewAsList).toBeChecked();
    return;
  }
  const toggle = page.getByRole("button", { name: /^(Show steps as a list|Hide the list of steps)$/ });
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}

/**
 * The dash offset, in pixels, at the first and last keyframe of each line's CSS animation (null without one).
 *
 * `getKeyframes()` may give an offset back as written: Firefox answers `calc(1rem)` where the others answer `16px`.
 * So each value is resolved by the browser, on a plain path beside the line.
 */
export async function dashTravel(lines: Locator): Promise<{ from: number | null; to: number | null }[]> {
  return lines.evaluateAll((paths) =>
    paths.map((path) => {
      // The keyframe animation, not a colour transition running beside it.
      const animation = path.getAnimations().find((a) => "animationName" in a);
      const frames = (animation?.effect as KeyframeEffect | null | undefined)?.getKeyframes() ?? [];
      const plain = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.parentElement!.append(plain);
      const pixels = (frame: ComputedKeyframe | undefined) => {
        if (!frame) return null;
        plain.style.strokeDashoffset = String(frame.strokeDashoffset);
        return parseFloat(getComputedStyle(plain).strokeDashoffset);
      };
      const travel = { from: pixels(frames[0]), to: pixels(frames[frames.length - 1]) };
      plain.remove();
      return travel;
    }),
  );
}

/**
 * The invisible 44 px hit regions (TOKENS.md "Sizes"): an empty `::after` larger than its compact control. It is
 * not drawn content, but the browser counts any box that reaches past the control as scrollable overflow, so
 * `scrollWidth > clientWidth` on a 28 px button is true even when its text fits.
 */
const HIT_REGIONS = ".hit-target::after, .oaf-segmented__item::after, .oaf-canvas .react-flow__controls-button::after";

/**
 * Runs `measure` with the hit regions switched off, for checks that compare a control's scroll size with its box
 * ("its text stays in its button"). Text, icons and children still count; only the empty regions are left out.
 */
export async function withoutHitRegions<T>(page: Page, measure: () => Promise<T>): Promise<T> {
  const style = await page.addStyleTag({ content: `${HIT_REGIONS} { display: none !important; }` });
  try {
    return await measure();
  } finally {
    await style.evaluate((s) => (s as Element).remove());
  }
}
