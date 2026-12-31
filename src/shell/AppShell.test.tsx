// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The shell without a top bar (redesign slice C2): the navigation drawer is the shell. Docked from
 * 1024 px on ordinary pages (full or rail), an overlay opened by the floating menu button below that,
 * and on immersive routes an overlay opened by the left "Menu" ribbon. jsdom's viewport is 1024 px wide
 * (`test-setup.ts` answers width queries for it); a test narrows it with `viewport`.
 */
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode, Suspense } from "react";
import { afterEach, expect, test } from "vitest";
import { Providers } from "../App";
import { FAKE_STEP_UP_CODE, FakeApi } from "../api/fake";
import { reportReadFailure, reportReadSuccess, resetNetworkStatus } from "../api/networkStatus";
import { SessionHolder } from "../api/session";
import { useMyActions } from "../api/react";
import { AppShell } from "./AppShell";
import { isImmersive } from "./nav";
import { navigate, usePath } from "./router";

const WIDE = window.innerWidth;

function viewport(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
}

afterEach(() => {
  viewport(WIDE);
  window.localStorage.clear();
  resetNetworkStatus();
});

async function shell(fake: FakeApi, path: string) {
  window.history.replaceState(null, "", path);
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  expect(await session.resume()).toBe(true);
  render(
    <StrictMode>
      <Providers session={session}>
        <Suspense fallback={null}>
          <AppShell>
            <h1>Page</h1>
          </AppShell>
        </Suspense>
      </Providers>
    </StrictMode>,
  );
  await screen.findByRole("heading", { level: 1, name: "Page" });
}

test("there is no top bar: the drawer is docked on an ordinary wide page and holds what the bar held", async () => {
  await shell(new FakeApi(), "/agents");
  expect(screen.queryByRole("banner")).toBeNull();
  const drawer = await screen.findByRole("complementary", { name: "Main navigation" });
  // The brand, the workspace switcher, the main navigation and the account are all in it.
  expect(within(drawer).getByRole("link", { name: "OpenAgenticFramework" })).toHaveAttribute("href", "/");
  expect(within(drawer).getByRole("combobox", { name: "Workspace" })).toBeVisible();
  expect(within(drawer).getByRole("navigation", { name: "Main" })).toBeVisible();
  expect(within(drawer).getByRole("button", { name: /your account$/ })).toBeVisible();
  // Docked: no menu button and no ribbon.
  expect(screen.queryByRole("button", { name: "Open menu" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Menu" })).toBeNull();
  // The skip link and the one main landmark are kept.
  expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute("href", "#main");
  expect(screen.getByRole("main")).toHaveAttribute("id", "main");
});

test("the account menu holds the account page, theme, language and both sign-outs", async () => {
  const fake = new FakeApi();
  await shell(fake, "/agents");
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: `${fake.me.name}, your account` }));
  const menu = await screen.findByRole("menu");
  expect(within(menu).getByRole("menuitem", { name: "Your account" })).toBeVisible();
  expect(within(menu).getAllByRole("menuitemradio").map((item) => item.textContent)).toEqual(["Light", "Dark", "Follow the system", "English", "Español"]);
  expect(within(menu).getByRole("menuitem", { name: "Sign out" })).toBeVisible();
  expect(within(menu).getByRole("menuitem", { name: "Sign out everywhere" })).toBeVisible();

  await user.click(within(menu).getByRole("menuitem", { name: "Your account" }));
  expect(window.location.pathname).toBe("/account");
});

test("the collapse toggle turns the drawer into the rail and the choice is kept", async () => {
  await shell(new FakeApi(), "/agents");
  const user = userEvent.setup();
  const collapse = screen.getByRole("button", { name: "Collapse navigation" });
  expect(collapse).toHaveAttribute("aria-expanded", "true");
  await user.click(collapse);
  const expand = screen.getByRole("button", { name: "Expand navigation" });
  expect(expand).toHaveAttribute("aria-expanded", "false");
  expect(window.localStorage.getItem("oaf.shell")).toBe("rail");
  // On the rail every entry keeps its label as its accessible name.
  const nav = screen.getByRole("navigation", { name: "Main" });
  expect(within(nav).getByRole("link", { name: "Agents" })).toBeVisible();
  await user.click(expand);
  expect(window.localStorage.getItem("oaf.shell")).toBe("expanded");
});

test("below 1024 px the floating menu button opens the drawer as a dialog, and a link closes it", async () => {
  viewport(800);
  await shell(new FakeApi(), "/agents");
  const user = userEvent.setup();
  expect(screen.queryByRole("complementary", { name: "Main navigation" })).toBeNull();
  const open = screen.getByRole("button", { name: "Open menu" });
  expect(open).toHaveAttribute("aria-expanded", "false");
  await user.click(open);
  const dialog = await screen.findByRole("dialog", { name: "Main navigation" });
  expect(within(dialog).getByRole("button", { name: "Close menu" })).toHaveFocus();
  expect(within(dialog).getByRole("combobox", { name: "Workspace" })).toBeVisible();

  await user.click(within(dialog).getByRole("link", { name: "Runs" }));
  expect(window.location.pathname).toBe("/runs");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  // A followed link is a route change: the new page has the focus, not the button that opened the drawer (oaf-ui#95;
  // that the heading takes it is `routeFocus.test.tsx`, whose pages have a heading each).
  await new Promise((r) => setTimeout(r, 50));
  expect(screen.getByRole("button", { name: "Open menu" })).not.toHaveFocus();
});

test("below 1024 px closing the drawer without following a link puts the focus back on the button that opened it", async () => {
  viewport(800);
  await shell(new FakeApi(), "/agents");
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Open menu" }));
  await screen.findByRole("dialog", { name: "Main navigation" });
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(screen.getByRole("button", { name: "Open menu" })).toHaveFocus());
});

test("an immersive route has no docked drawer at any width, only the left Menu ribbon", async () => {
  await shell(new FakeApi(), "/workflows/wf_1");
  const user = userEvent.setup();
  expect(screen.queryByRole("complementary", { name: "Main navigation" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Open menu" })).toBeNull();
  const ribbon = screen.getByRole("button", { name: "Menu" });
  expect(ribbon).toHaveAttribute("data-side", "left");
  await user.click(ribbon);
  const dialog = await screen.findByRole("dialog", { name: "Main navigation" });
  expect(within(dialog).getByRole("link", { name: "Workflows" })).toHaveAttribute("aria-current", "page");
  // No rail toggle in an overlay.
  expect(within(dialog).queryByRole("button", { name: "Collapse navigation" })).toBeNull();
});

test("the drawer offers no New agent or New workflow entry: the Agents and Workflows pages' own button creates them", async () => {
  const fake = new FakeApi();
  await shell(fake, "/runs");
  const nav = screen.getByRole("navigation", { name: "Main" });
  // Expanded, as a docked drawer: the main navigation holds only links, and nothing else creates.
  expect(within(nav).getByRole("link", { name: "Agents" })).toBeVisible();
  expect(within(nav).getByRole("link", { name: "Workflows" })).toBeVisible();
  const noCreateEntries = () => {
    expect(screen.queryByRole("button", { name: /^New (agent|workflow)/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "New agent or workflow" })).toBeNull();
  };
  noCreateEntries();

  // Collapsed to the rail: no "+" either.
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Collapse navigation" }));
  await screen.findByRole("button", { name: "Expand navigation" });
  noCreateEntries();
});

test("the phone drawer offers no New agent or New workflow entry either", async () => {
  viewport(800);
  await shell(new FakeApi(), "/agents");
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Open menu" }));
  const dialog = await screen.findByRole("dialog", { name: "Main navigation" });
  expect(within(dialog).getByRole("link", { name: "Agents" })).toBeVisible();
  expect(within(dialog).queryByRole("button", { name: /^New / })).toBeNull();
});

test("immersive routes are the canvas pages and split views, not the pages beside them", () => {
  expect(isImmersive("/workflows/wf_1")).toBe(true);
  expect(isImmersive("/agents/agt_1")).toBe(true);
  expect(isImmersive("/workflows/build/conv_1")).toBe(true);
  expect(isImmersive("/agents/build/conv_1")).toBe(true);
  for (const path of ["/", "/agents", "/agents/new", "/agents/export", "/agents/import", "/agents/export/agt_1", "/agents/build", "/workflows", "/workflows/build", "/workflows/export", "/workflows/import", "/workflows/export/wf_1", "/runs/run_1"])
    expect(isImmersive(path), path).toBe(false);
});

test("the shell carries the one offline banner, mounted always: shown while reads reach nobody, then a Back online toast", async () => {
  await shell(new FakeApi(), "/agents");
  // Mounted from the start and drawing nothing while all is well: an empty live region with no status
  // role, so the page's own status is still the one `getByRole("status")` finds.
  const holder = screen.getByTestId("offline-banner");
  expect(holder).toHaveAttribute("data-phase", "hidden");
  expect(screen.getByTestId("offline-live")).toBeEmptyDOMElement();
  expect(screen.getByTestId("offline-live")).not.toHaveAttribute("role");
  expect(within(holder).queryByRole("note")).toBeNull();
  expect(within(holder).queryByRole("status")).toBeNull();

  act(() => reportReadFailure());
  expect(holder).toHaveAttribute("data-phase", "offline");
  expect(within(holder).getAllByText("You're offline").length).toBeGreaterThan(0);
  expect(within(holder).getByRole("button", { name: "Try now" })).toBeVisible();
  // Once, inside the page's main area, above the page.
  expect(screen.getAllByTestId("offline-banner")).toHaveLength(1);
  expect(screen.getByRole("main")).toContainElement(holder);
  expect(screen.getByRole("main").firstElementChild).toBe(holder);

  // Back online is a success toast (d-state offline A), and the banner's part is over at once.
  act(() => reportReadSuccess());
  expect(holder).toHaveAttribute("data-phase", "hidden");
  const back = await screen.findByText("Back online", { selector: "[data-tone] *" });
  expect(back.closest("[data-tone]")).toHaveAttribute("data-tone", "success");
});

test("the step-up Confirm is busy while the code is checked, and the dialog stays until the answer", async () => {
  const fake = new FakeApi();
  fake.failNext("GET", "/v1/tenant", 403, "auth.step_up_required");
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    if (request.url.endsWith("/v1/auth/step-up")) await held;
    return fake.fetch(request);
  };
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch, channel: null });
  await session.resume();
  render(
    <Providers session={session}>
      <AppShell>
        <h1>Page</h1>
      </AppShell>
    </Providers>,
  );
  const dialog = await screen.findByRole("dialog", { name: "Confirm it's you" });
  await userEvent.type(within(dialog).getByLabelText("Code"), FAKE_STEP_UP_CODE);
  await userEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));

  const confirm = within(dialog).getByRole("button", { name: /Checking/ });
  expect(confirm).toHaveAttribute("aria-busy", "true");
  expect(confirm).toHaveAttribute("aria-disabled", "true");
  expect(screen.getByRole("dialog", { name: "Confirm it's you" })).toBeVisible();

  release();
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Confirm it's you" })).toBeNull());
  expect(await screen.findByRole("heading", { level: 1, name: "Page" })).toBeVisible();
});

test("a wrong code asks again with Confirm ready, not busy", async () => {
  const fake = new FakeApi();
  fake.failNext("GET", "/v1/tenant", 403, "auth.step_up_required");
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  render(
    <Providers session={session}>
      <AppShell>
        <h1>Page</h1>
      </AppShell>
    </Providers>,
  );
  const dialog = await screen.findByRole("dialog", { name: "Confirm it's you" });
  await userEvent.type(within(dialog).getByLabelText("Code"), "000000");
  await userEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));
  const again = await screen.findByRole("dialog", { name: "Confirm it's you" });
  expect(await within(again).findByText("That code is not valid. Try again.")).toBeVisible();
  expect(within(again).getByRole("button", { name: "Confirm" })).not.toHaveAttribute("aria-busy");
});

// ---- a page's failed first read stays in the page area (approved 2026-12-22) ---------------------------

/** A page that reads the role's actions first (a suspense read of `/v1/roles`), as the Agents list does. */
function ReadsRoles() {
  const actions = useMyActions();
  return <h1>Roles read: {actions.size}</h1>;
}

/** The shell over a page chosen by the address: `/agents` reads the role's actions, any other is plain. */
async function shellWithPages(fake: FakeApi, path: string, fetch: typeof fake.fetch = fake.fetch) {
  window.history.replaceState(null, "", path);
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch, channel: null });
  expect(await session.resume()).toBe(true);
  function Pages() {
    const at = usePath();
    return at === "/agents" ? <ReadsRoles /> : <h1>Page</h1>;
  }
  render(
    <StrictMode>
      <Providers session={session}>
        <Suspense fallback={null}>
          <AppShell>
            <Pages />
          </AppShell>
        </Suspense>
      </Providers>
    </StrictMode>,
  );
  await screen.findByRole("heading", { level: 1, name: "Page" });
}

test("a page whose first read fails offline shows the error in the page area, with the drawer still there", async () => {
  const fake = new FakeApi();
  await shellWithPages(fake, "/connections");
  // The shell has read what it needs; the network goes before any page has read the role's actions.
  fake.setNetworkDown(true);
  act(() => navigate("/agents"));
  const main = screen.getByRole("main");
  const again = await within(main).findByRole("button", { name: "Try again" });
  expect(within(main).getByRole("alert")).toBeVisible();
  // The shell stays: the one main landmark, the drawer and its navigation, the skip link.
  expect(screen.getAllByRole("main")).toEqual([main]);
  expect(main).toHaveAttribute("id", "main");
  const drawer = screen.getByRole("complementary", { name: "Main navigation" });
  expect(within(drawer).getByRole("navigation", { name: "Main" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Skip to content" })).toBeVisible();

  // Try again reads again, and with the network back the page is drawn.
  fake.setNetworkDown(false);
  await userEvent.click(again);
  expect(await within(main).findByRole("heading", { level: 1, name: /^Roles read: / })).toBeVisible();
  expect(within(main).queryByRole("alert")).toBeNull();
});

test("below the dock width the drawer still opens offline over a page whose first read failed", async () => {
  viewport(360);
  const fake = new FakeApi();
  await shellWithPages(fake, "/connections");
  fake.setNetworkDown(true);
  act(() => navigate("/agents"));
  const main = screen.getByRole("main");
  await within(main).findByRole("button", { name: "Try again" });
  // The drawer is drawn only when opened; what it reads was read with the shell, so it opens.
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Open menu" }));
  const dialog = await screen.findByRole("dialog", { name: "Main navigation" });
  expect(within(dialog).getByRole("combobox", { name: "Workspace" })).toBeVisible();
  expect(within(dialog).getByRole("navigation", { name: "Main" })).toBeVisible();
  // The page's error is still there behind the open (modal) drawer.
  expect(within(main).getByTestId("page-read-error")).toBeInTheDocument();
  await user.click(within(dialog).getByRole("link", { name: "Connections" }));
  expect(await within(main).findByRole("heading", { level: 1, name: "Page" })).toBeVisible();
  expect(within(main).queryByRole("button", { name: "Try again" })).toBeNull();
});

test("going to another page from a page whose first read failed leaves the error behind", async () => {
  const fake = new FakeApi();
  await shellWithPages(fake, "/connections");
  fake.setNetworkDown(true);
  act(() => navigate("/agents"));
  const main = screen.getByRole("main");
  await within(main).findByRole("button", { name: "Try again" });
  // The person uses the drawer to go elsewhere: that page is drawn, not the error.
  const drawer = screen.getByRole("complementary", { name: "Main navigation" });
  await userEvent.click(within(drawer).getByRole("link", { name: "Connections" }));
  expect(await within(main).findByRole("heading", { level: 1, name: "Page" })).toBeVisible();
  expect(within(main).queryByRole("button", { name: "Try again" })).toBeNull();
});

// ---- back online, the page reads again by itself; Try again leaves the focus on the page area ----------

/** The shell with its `/agents` page's first read failed offline; returns the page area. */
async function pageErrorOffline(fake: FakeApi, fetch?: typeof fake.fetch) {
  await shellWithPages(fake, "/connections", fetch);
  fake.setNetworkDown(true);
  act(() => navigate("/agents"));
  const main = screen.getByRole("main");
  await within(main).findByRole("button", { name: "Try again" });
  return main;
}

test("when the browser is back online, a page whose first read failed reads again by itself", async () => {
  const fake = new FakeApi();
  const main = await pageErrorOffline(fake);
  fake.setNetworkDown(false);
  act(() => void window.dispatchEvent(new Event("online")));
  expect(await within(main).findByRole("heading", { level: 1, name: /^Roles read: / })).toBeVisible();
  expect(within(main).queryByTestId("page-read-error")).toBeNull();
});

test("the offline notice's Try now reads the failed page again, not only the shell's reads", async () => {
  const fake = new FakeApi();
  const main = await pageErrorOffline(fake);
  fake.setNetworkDown(false);
  await userEvent.click(screen.getByRole("button", { name: "Try now" }));
  expect(await within(main).findByRole("heading", { level: 1, name: /^Roles read: / })).toBeVisible();
  expect(within(main).queryByTestId("page-read-error")).toBeNull();
});

test("while the service is still out of reach, the page is read again once on the online event, not in a loop", async () => {
  const fake = new FakeApi();
  let roleReads = 0;
  const counting: typeof fake.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (new URL(url, "http://x").pathname.endsWith("/v1/roles")) roleReads += 1;
    return fake.fetch(input, init);
  };
  const main = await pageErrorOffline(fake, counting);
  const before = roleReads;
  // The browser says online, but the service still cannot be reached: one read, which fails, and the error stays.
  act(() => void window.dispatchEvent(new Event("online")));
  await waitFor(() => expect(roleReads).toBeGreaterThan(before));
  expect(await within(main).findByTestId("page-read-error")).toBeInTheDocument();
  const after = roleReads;
  await new Promise((r) => setTimeout(r, 300));
  expect(roleReads).toBe(after);
  expect(within(main).getByTestId("page-read-error")).toBeInTheDocument();
});

test("after Try again the focus is on the page area, whether the read failed again or the page is drawn", async () => {
  const fake = new FakeApi();
  const main = await pageErrorOffline(fake);
  const user = userEvent.setup();
  // Still offline: the error is drawn again, and the focus is on the page area, not lost to the body.
  await user.click(within(main).getByRole("button", { name: "Try again" }));
  await within(main).findByRole("button", { name: "Try again" });
  expect(document.activeElement).toBe(main);
  // Back: the page is drawn, and the focus is still on the page area.
  fake.setNetworkDown(false);
  await user.click(within(main).getByRole("button", { name: "Try again" }));
  expect(await within(main).findByRole("heading", { level: 1, name: /^Roles read: / })).toBeVisible();
  expect(document.activeElement).toBe(main);
});

// ---- only a network failure is read again when the network is back; the focus stays where the person put it ----

/** The shell with its `/agents` page's read refused by the service with `status`; returns the page area and the read count. */
async function pageRefused(fake: FakeApi, status: 403 | 500) {
  const reads = { roles: 0 };
  const refusing: typeof fake.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!new URL(url, "http://x").pathname.endsWith("/v1/roles")) return fake.fetch(input, init);
    reads.roles += 1;
    const code = status === 403 ? "auth.forbidden" : "internal.error";
    const body = { error: { code, message: "refused", message_key: `errors.${code}`, request_id: "req_1" } };
    return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
  };
  await shellWithPages(fake, "/connections", refusing);
  act(() => navigate("/agents"));
  const main = screen.getByRole("main");
  await within(main).findByRole("button", { name: "Try again" });
  return { main, reads };
}

test.each([403, 500] as const)("a page refused with %i is not read again when the network comes back", async (status) => {
  const { main, reads } = await pageRefused(new FakeApi(), status);
  const before = reads.roles;
  // The browser goes offline and back, twice; then another read fails to reach the service and one succeeds.
  for (let i = 0; i < 2; i += 1) {
    act(() => void window.dispatchEvent(new Event("offline")));
    act(() => void window.dispatchEvent(new Event("online")));
  }
  act(() => reportReadFailure());
  act(() => reportReadSuccess());
  await new Promise((r) => setTimeout(r, 300));
  expect(reads.roles).toBe(before);
  expect(within(main).getByTestId("page-read-error")).toBeInTheDocument();
});

test("when the network is back, the page reads again and the focus stays on what the person focused outside the error", async () => {
  const fake = new FakeApi();
  const main = await pageErrorOffline(fake);
  const workspace = within(screen.getByRole("complementary", { name: "Main navigation" })).getByRole("combobox", { name: "Workspace" });
  act(() => workspace.focus());
  fake.setNetworkDown(false);
  act(() => void window.dispatchEvent(new Event("online")));
  expect(await within(main).findByRole("heading", { level: 1, name: /^Roles read: / })).toBeVisible();
  expect(document.activeElement).toBe(workspace);
});

test("the offline notice's Try now leaves the focus outside the page error", async () => {
  const fake = new FakeApi();
  const main = await pageErrorOffline(fake);
  fake.setNetworkDown(false);
  const tryNow = screen.getByRole("button", { name: "Try now" });
  await userEvent.click(tryNow);
  expect(await within(main).findByRole("heading", { level: 1, name: /^Roles read: / })).toBeVisible();
  expect(main.contains(document.activeElement)).toBe(false);
  expect(document.activeElement).not.toBe(main);
});
