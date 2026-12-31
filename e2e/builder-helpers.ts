// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Starting the agent builder in a real browser (redesign slice C4b): its own start form is retired, so a
 * build starts in the New agent modal, which `/agents/build` opens. The modal sends the name and the
 * description as the first message and goes to the builder's canvas.
 */
import { expect, type Locator, type Page } from "@playwright/test";

export const HARNESS = "/ds-gallery.html";

/** Loads the harness at `/agents/build` (the New agent modal) with the assistant ready to build agents. */
export async function visitNewAgent(page: Page, query = "theme=light") {
  await page.goto(`${HARNESS}?screens&assistant=ready&onboarded&agent_builder&${query}&at=${encodeURIComponent("/agents/build")}`);
  await expect(newAgentModal(page)).toBeVisible({ timeout: 15_000 });
}

export const newAgentModal = (page: Page) => page.getByRole("dialog", { name: "New agent" });

/** Fills the modal (it must be open) and starts with the assistant; resolves on the builder's canvas. */
export async function startAgentBuild(page: Page, description: string, name = "Refund answers") {
  const modal = newAgentModal(page);
  await modal.getByRole("textbox", { name: /^Name/ }).fill(name);
  await modal.getByRole("textbox", { name: /^Short description/ }).fill(description);
  await modal.getByRole("button", { name: "Start with the assistant" }).click();
  await expect(page.getByTestId("builder-canvas")).toBeVisible({ timeout: 15_000 });
}

/** The builder's one right panel (a bottom sheet on a phone). */
export const builderPanel = (page: Page) => page.getByRole("region", { name: "Builder panel" });
/** The conversation inside the panel's Assistant tab. */
export const builderChat = (page: Page) => builderPanel(page).getByRole("region", { name: "Conversation with the assistant" }).first();
/** Every API call the fake assistant's runs made. */
export const assistantCalls = (page: Page) =>
  page.evaluate(() => (window as unknown as { __oafAgentAssistantCalls(): { tool: string; operation: string; path: string }[] }).__oafAgentAssistantCalls());

/**
 * Every call the log accounts for, in order: a line of consecutive repeated calls stands for each.
 * Held to the **paths** the run called, because no event on its stream names the operation (oaf-ui#57).
 */
export const shownPaths = (lines: Locator) => lines.evaluateAll((els) => els.flatMap((el) => ((el as HTMLElement).dataset.paths ?? "").split(" ").filter(Boolean)));

/**
 * The Steps log is the run's calls, one to one, in order. Both are read in the same poll and compared
 * there: the run may still be calling (an approved test run reads its status), so a log that caught up
 * once can be a call behind by the next read.
 */
export async function expectLogMatchesCalls(lines: Locator, calls: () => Promise<{ path: string }[]>) {
  const same = "every call, in order";
  await expect
    .poll(
      async () => {
        const shown = await shownPaths(lines);
        const called = (await calls()).map((c) => c.path);
        return shown.length > 0 && shown.join(" ") === called.join(" ") ? same : { shown, called };
      },
      { message: "the log shows every call the run made, in order" },
    )
    .toBe(same);
}

/**
 * How much of an element a person can see where it stands: its box cut by every ancestor that clips it (the
 * sheet's scroll, the dock's) and by the window, in both dimensions, and whether a press inside what is left
 * lands on it (at its middle, or `at: "top"` a few pixels under its visible top, for text a sticky row may
 * cover lower down). `room` is the clipped area itself, element aside: what the screen can show at most.
 * A bounding box alone says nothing of the scroll containers around it (reviews of oaf-ui#349 and #360).
 */
export async function seenOf(target: Locator, { at = "middle" }: { at?: "middle" | "top" } = {}) {
  return target.evaluate((el, at) => {
    const r = el.getBoundingClientRect();
    let [cTop, cBottom, cLeft, cRight] = [0, window.innerHeight, 0, window.innerWidth];
    for (let a = el.parentElement; a; a = a.parentElement) {
      const style = getComputedStyle(a);
      if (style.overflowX === "visible" && style.overflowY === "visible") continue;
      const b = a.getBoundingClientRect();
      [cTop, cBottom, cLeft, cRight] = [Math.max(cTop, b.top), Math.min(cBottom, b.bottom), Math.max(cLeft, b.left), Math.min(cRight, b.right)];
    }
    const [top, bottom, left, right] = [Math.max(r.top, cTop), Math.min(r.bottom, cBottom), Math.max(r.left, cLeft), Math.min(r.right, cRight)];
    const [visibleHeight, visibleWidth] = [Math.max(0, bottom - top), Math.max(0, right - left)];
    const y = at === "top" ? top + Math.min(8, visibleHeight / 2) : (top + bottom) / 2;
    const hit = visibleHeight > 0 && visibleWidth > 0 ? document.elementFromPoint((left + right) / 2, y) : null;
    return {
      height: r.height,
      width: r.width,
      visibleHeight,
      visibleWidth,
      roomHeight: Math.max(0, cBottom - cTop),
      roomWidth: Math.max(0, cRight - cLeft),
      hit: hit !== null && el.contains(hit),
    };
  }, at);
}

/**
 * Scrolls what clips the element until it is whole, as a person scrolls the sheet: `scrollIntoView` misses
 * an element held by a sticky row (Approve and Reject at the dock's foot), which moves as the sheet does.
 */
async function reveal(target: Locator) {
  await target.evaluate((el) => {
    for (let tries = 0; tries < 6; tries++) {
      const r = el.getBoundingClientRect();
      let clipper: Element | null = null;
      let delta = 0;
      for (let a = el.parentElement; a; a = a.parentElement) {
        const style = getComputedStyle(a);
        if (!/(auto|scroll)/.test(style.overflowY)) continue;
        const b = a.getBoundingClientRect();
        const [top, bottom] = [Math.max(b.top, 0), Math.min(b.bottom, window.innerHeight)];
        if (r.top < top - 0.5) [clipper, delta] = [a, r.top - top - 2];
        else if (r.bottom > bottom + 0.5) [clipper, delta] = [a, r.bottom - bottom + 2];
      }
      if (!clipper) return;
      clipper.scrollTop += delta;
    }
  });
}

/**
 * The control is whole where a person sees it, in both dimensions, and a press on it reaches it. Where the
 * screen itself is smaller than the control (the sheet's content under its head at 200 % text: 83.5 px in
 * WebKit for an 88 px button, #352), as much of it as the screen can show.
 */
async function expectWhole(target: Locator, name: string) {
  const seen = await seenOf(target);
  expect(seen.visibleHeight, `${name} is whole, top to bottom, where it can be seen`).toBeGreaterThanOrEqual(Math.min(seen.height, seen.roomHeight) - 0.5);
  expect(seen.visibleWidth, `${name} is whole, side to side, where it can be seen`).toBeGreaterThanOrEqual(Math.min(seen.width, seen.roomWidth) - 0.5);
  expect(seen.hit, `a press on ${name} reaches it`).toBe(true);
}

/** Text a person can read where it stands: scrolled to its start, on screen, and not covered there. */
async function expectReadable(target: Locator, name: string) {
  await target.evaluate((el) => el.scrollIntoView({ block: "start" }));
  const seen = await seenOf(target, { at: "top" });
  expect(seen.visibleHeight, `${name}: at least a line shows`).toBeGreaterThanOrEqual(Math.min(16, seen.height));
  expect(seen.visibleWidth, `${name}: whole side to side`).toBeGreaterThanOrEqual(Math.min(seen.width, seen.roomWidth) - 0.5);
  expect(seen.hit, `${name}: not covered where it shows`).toBe(true);
}

/**
 * The request docked above the box can be read and answered where it stands (oaf-ui#326): the dock has the
 * room for its title and the start of its words above Approve and Reject, and both buttons are whole and can
 * be pressed, cut by no scroll around them, with no scrolling inside the dock. "Approve is in view" alone
 * passed on a 38 px strip that showed only the buttons' top edges. Measure once the sheet has stopped moving.
 * `minHeight` raises the dock's floor (large text), where a long title may run under the sticky actions
 * (`wholeTitle: false`) and the screen may hold one button at a time (`together: false`): each is then
 * scrolled to, as a person would, and the title and the request's words too.
 */
export async function expectRequestReadable(
  page: Page,
  { minHeight, wholeTitle = true, together = true }: { minHeight?: number; wholeTitle?: boolean; together?: boolean } = {},
) {
  const dock = builderPanel(page).getByTestId("builder-requests");
  const card = dock.getByTestId("approval-card");
  const [approveButton, rejectButton, heading] = [card.getByRole("button", { name: "Approve" }), card.getByRole("button", { name: "Reject" }), card.getByRole("heading").first()];
  // What the request says it will do: the line under its title.
  const words = card.getByTestId("approval-description");
  // With large text the panel scrolls: bring the dock's foot (its Approve and Reject) into view.
  if (minHeight === undefined) await dock.scrollIntoViewIfNeeded();
  else await dock.evaluate((el) => el.scrollIntoView({ block: "end" }));
  const [box, approve, reject, title] = await Promise.all([dock.boundingBox(), approveButton.boundingBox(), rejectButton.boundingBox(), heading.boundingBox()]);
  const view = page.viewportSize()!;
  expect(box && approve && reject && title, "the dock, its title and both buttons are drawn").toBeTruthy();
  // Room to read: at least 140 px of the card above its actions (its title, the Needs you line and the
  // first lines of its words), and the dock at least 180 px (or a fifth of the screen). On a phone the line
  // that stands in for the conversation takes about 40 px of what the dock had.
  expect(box!.height, "the dock's height").toBeGreaterThanOrEqual(minHeight ?? Math.min(180, view.height / 5));
  expect(approve!.y - box!.y, "the room above Approve and Reject").toBeGreaterThanOrEqual(140);
  expect(title!.y, "the title starts inside the dock").toBeGreaterThanOrEqual(box!.y);
  if (wholeTitle) expect(title!.y + title!.height, "the title ends above the actions").toBeLessThanOrEqual(approve!.y);
  for (const [name, b] of [["Approve", approve!], ["Reject", reject!]] as const) {
    expect(b.y + b.height, `${name} ends inside the dock`).toBeLessThanOrEqual(box!.y + box!.height + 0.5);
  }
  if (together) {
    for (const [name, button] of [["Approve", approveButton], ["Reject", rejectButton]] as const) await expectWhole(button, name);
    expect((await seenOf(heading)).hit, "the title can be seen above them").toBe(true);
    expect((await seenOf(words, { at: "top" })).hit, "the request's words start above them").toBe(true);
    return;
  }
  // One at a time: the screen is the sheet's head and a little of the dock. Each is reached by scrolling, and
  // so are the request's title and words.
  for (const [name, button] of [["Approve", approveButton], ["Reject", rejectButton]] as const) {
    await reveal(button);
    await expectWhole(button, name);
  }
  await expectReadable(heading, "the title");
  await expectReadable(words, "the request's words");
}

/**
 * On a short wide window (oaf-ui#352) the request is read and answered where it lands, with nothing scrolled by
 * hand: its title and the start of its words show, and Approve and Reject are whole and can be pressed. The dock
 * keeps its floor (12rem) or the whole card, whichever is less, never a strip.
 */
export async function expectRequestInView(page: Page) {
  const dock = builderPanel(page).getByTestId("builder-requests");
  const card = dock.getByTestId("approval-card");
  const [box, cardBox] = [(await dock.boundingBox())!, (await card.boundingBox())!];
  const rem = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  expect(box.height, "the dock's height").toBeGreaterThanOrEqual(Math.min(12 * rem, cardBox.height) - 0.5);
  expect((await seenOf(card.getByRole("heading").first())).hit, "the title can be seen").toBe(true);
  expect((await seenOf(card.getByTestId("approval-description"), { at: "top" })).hit, "the request's words start on screen").toBe(true);
  for (const name of ["Approve", "Reject"]) await expectWhole(card.getByRole("button", { name }), name);
  return { dock: Math.round(box.height), card: Math.round(cardBox.height) };
}
