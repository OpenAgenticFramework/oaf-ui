// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { readdirSync, readFileSync } from "node:fs";
import { I18nextProvider } from "react-i18next";
import { describe, expect, test, vi } from "vitest";
import { Providers } from "../App";
import { asErrorBody } from "../api/errors";
import { FakeApi } from "../api/fake";
import { SessionHolder } from "../api/session";
import { Gallery } from "../dev/Gallery";
import { createI18n } from "../i18n";
import { AppShell } from "../shell/AppShell";
import { contrastRatio, parseTokens, RUN_NODE_STATES } from "./contrast";
import { ApiErrorMessage, Badge, EMPTY_BOX, EmptyState, NoMatch, Page, PAGE_WIDTH, StatusBadge } from "./patterns";

async function renderShell(fake = new FakeApi(), children: React.ReactNode = <Gallery />) {
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  const view = render(
    <Providers session={session}>
      <AppShell>{children}</AppShell>
    </Providers>,
  );
  await screen.findByRole("navigation", { name: "Main" });
  return { fake, session, view };
}

function mockMedia(matches: Record<string, boolean>) {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: matches[query] ?? false,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

describe("design system", () => {
  test("test_every_component_passes_axe", async () => {
    const { view } = await renderShell();
    // jsdom cannot compute colours; contrast is checked by the token script and in the browser suite.
    // Only the violations are read, so axe need not report the passes.
    const result = await axe.run(view.container, { resultTypes: ["violations"], rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
    // One axe pass over the whole gallery: alone it takes a few seconds, but on a loaded shared runner it passed the
    // default 5 s (15 s in CI). A wider limit than any other unit test, for this one sweep only.
  }, 60_000);

  test("test_state_shown_with_icon_and_label_not_colour_alone", () => {
    render(
      <div>
        {RUN_NODE_STATES.map((s) => (
          <StatusBadge key={s} state={s} />
        ))}
      </div>,
    );
    const labels = ["Waiting", "Running", "Done", "Failed", "Skipped", "Waiting for a person"];
    for (const [i, state] of RUN_NODE_STATES.entries()) {
      const badge = document.querySelector(`[data-state="${state}"]`)!;
      expect(badge.querySelector("svg[data-icon]"), state).not.toBeNull();
      expect(badge.textContent).toBe(labels[i]);
    }
    // Six distinct icons, so two states never differ by colour alone.
    const icons = RUN_NODE_STATES.map((s) => {
      const cls = document.querySelector(`[data-state="${s}"] svg`)!.getAttribute("class") ?? "";
      return /\blucide-(?!icon\b)[a-z0-9-]+/.exec(cls)?.[0]; // the icon's own name, not presentation classes
    });
    expect(icons.every(Boolean)).toBe(true);
    expect(new Set(icons).size).toBe(6);
  });

  test("test_skipped_state_dims_fill_keeps_icon_and_word", () => {
    render(<StatusBadge state="skipped" />);
    const badge = document.querySelector('[data-state="skipped"]')!;
    // No coloured edge (TOKENS.md "No coloured borders"): the icon and the word carry the state.
    expect(badge.className).toContain("border-transparent");
    expect(badge.className).not.toContain("border-status-skipped");
    expect(badge.className).toContain("bg-status-skipped-bg");
    expect(badge.className).not.toMatch(/opacity-/);
    const tokens = parseTokens(readFileSync("src/ds/tokens.css", "utf8"));
    for (const theme of ["light", "dark"] as const) {
      const t = tokens[theme];
      // Dimmed: the fill all but disappears into the surfaces it sits on, while its icon and its text keep
      // full strength (3:1 and 4.5:1).
      for (const bg of ["color-bg-page", "color-bg-surface"])
        expect(contrastRatio(t["run-status-skipped-bg"], t[bg]), `${theme} fill on ${bg}`).toBeLessThan(1.1);
      expect(contrastRatio(t["run-status-skipped-icon"], t["color-bg-page"])).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(t["run-status-skipped-fg"], t["run-status-skipped-bg"])).toBeGreaterThanOrEqual(4.5);
    }
  });

  test("test_api_error_shown_by_message_key_in_both_languages", async () => {
    const body = (key: string) => ({
      error: { code: key, message: "RAW SERVER TEXT", message_key: `errors.${key}`, details: {}, request_id: "req_42" },
    });
    for (const [lang, known, unknown, next, reference] of [
      [
        "en",
        "You do not have permission to do this.",
        "This could not be completed.",
        "Try again. If it keeps failing, tell whoever runs OAF and give them the reference below.",
        "Reference: req_42",
      ],
      [
        "es",
        "No tienes permiso para hacer esto.",
        "No se pudo completar.",
        "Vuelve a intentarlo. Si sigue fallando, avisa a quien administra OAF y pásale la referencia de abajo.",
        "Referencia: req_42",
      ],
    ] as const) {
      const i18n = createI18n(lang);
      const view = render(
        <I18nextProvider i18n={i18n}>
          <ApiErrorMessage error={body("auth.forbidden")} />
          <ApiErrorMessage error={body("made.up_code")} />
        </I18nextProvider>,
      );
      const alerts = screen.getAllByRole("alert");
      expect(alerts[0]).toHaveTextContent(known);
      // DS-9: an unknown error says what is known, then what to do, then the reference as secondary text.
      expect(alerts[1].querySelector("p")).toHaveTextContent(unknown);
      expect(within(alerts[1]).getByTestId("unknown-error-next")).toHaveTextContent(next);
      expect(within(alerts[1]).getByTestId("unknown-error-reference")).toHaveTextContent(reference);
      expect(within(alerts[1]).getByTestId("unknown-error-reference")).toHaveClass("text-fg-muted");
      expect(alerts[1]).not.toHaveTextContent(/Something went wrong|Algo salió mal/);
      expect(view.container.textContent).not.toContain("RAW SERVER TEXT");
      // The request id of a known error is one click away.
      await userEvent.click(within(alerts[0]).getByRole("button"));
      expect(alerts[0]).toHaveTextContent("req_42");
      view.unmount();
    }
  });

  test("test_api_error_without_a_request_id_says_so_instead_of_a_placeholder", () => {
    // oaf-ui#110: a failure inside the page (here, the TypeError a missing `crypto.randomUUID`
    // throws) reaches the screen through `asErrorBody` with no request id at all. It showed the
    // literal "Reference: {request_id}".
    const thrown = asErrorBody(new TypeError("crypto.randomUUID is not a function"));
    expect(thrown.error.request_id).toBe("");
    const emptyKnown = { error: { ...thrown.error, message_key: "errors.auth.forbidden" } };
    for (const [lang, text] of [
      ["en", "This could not be completed.Try again. If it keeps failing, tell whoever runs OAF what you were doing."],
      ["es", "No se pudo completar.Vuelve a intentarlo. Si sigue fallando, avisa a quien administra OAF y cuéntale qué estabas haciendo."],
    ] as const) {
      const i18n = createI18n(lang);
      const view = render(
        <I18nextProvider i18n={i18n}>
          <ApiErrorMessage error={thrown} />
          <ApiErrorMessage error={emptyKnown} />
        </I18nextProvider>,
      );
      const alerts = screen.getAllByRole("alert");
      expect(alerts[0]).toHaveTextContent(text);
      expect(within(alerts[0]).queryByTestId("unknown-error-reference")).toBeNull();
      expect(view.container.textContent).not.toMatch(/[{}]/);
      // A known error with no id offers no reference to show.
      expect(within(alerts[1]).queryByRole("button")).toBeNull();
      view.unmount();
    }
  });

  test("test_badges_keep_their_own_width_in_any_parent", () => {
    // A grid or flex-column parent stretches its children unless they set a width. jsdom draws no
    // layout, so what is measurable here is that both badges carry the width that stops the stretch
    // (the browser check measures the drawn width on the workspace screen).
    render(
      <div className="grid gap-1.5">
        <Badge tone="ok">Active</Badge>
        <StatusBadge state="running" />
      </div>,
    );
    for (const badge of [screen.getByText("Active"), screen.getByText("Running").closest("[data-state]")!]) {
      expect(badge).toHaveClass("w-fit", "justify-self-start");
    }
  });

  test("a page picks one of its widths and is centred in the work area by page.css", () => {
    render(
      <>
        <Page width="form">form</Page>
        <Page width="list">list</Page>
        <Page width="wide">wide</Page>
        <Page>default</Page>
      </>,
    );
    // The cap and the centring are page.css's, read by `data-width`: no page writes a width class.
    expect(screen.getByText("form")).toHaveAttribute("data-width", "form");
    expect(screen.getByText("list")).toHaveAttribute("data-width", "list");
    expect(screen.getByText("wide")).toHaveAttribute("data-width", "wide");
    expect(screen.getByText("default")).toHaveAttribute("data-width", "content");
    for (const name of ["form", "list", "wide", "default"]) expect(screen.getByText(name).className).not.toMatch(/max-w-|mx-auto|w-full/);
    // jsdom lays nothing out; e2e/layout.spec.ts measures equal gutters at 1920 and 2560.
    const css = readFileSync("src/ds/patterns/page.css", "utf8");
    expect(css).toMatch(/\[data-page\] \{[^}]*margin-inline: auto;/);
    expect(css).toMatch(/max-width: calc\(var\(--oaf-page-max\) \+ var\(--oaf-page-reserve, 0px\)\);/);
    for (const width of ["form", "list", "wide"] as const) expect(css).toContain(`[data-width="${width}"] { --oaf-page-max: var(${PAGE_WIDTH[width]}); }`);
    expect(css).toContain(`--oaf-page-max: var(${PAGE_WIDTH.content});`);
    // A page inside a page starts at its container's edge (review of #180, N1): only the outer one centres.
    expect(css).toMatch(/\[data-page\] \[data-page\] \{ margin-inline: 0; \}/);
  });

  test("a page's sections are stack-xl apart (stack-lg on a phone) and no screen sets its own gap (LAYOUT.md)", () => {
    render(<Page>rhythm</Page>);
    expect(screen.getByText("rhythm")).toHaveClass("gap-stack-lg", "tablet:gap-stack-xl");
    // The one named other rhythm: the workbench's, stack-md at every width.
    render(<Page rhythm="workbench">bench</Page>);
    expect(screen.getByText("bench")).toHaveClass("gap-stack-md");
    expect(screen.getByText("bench")).not.toHaveClass("tablet:gap-stack-xl");
    const screens = (readdirSync("src/screens", { recursive: true }) as string[]).filter((f) => f.endsWith(".tsx") && !f.includes(".test."));
    const offenders = screens.filter((f) => /<Page\b[^>]*className="[^"]*\bgap-/.test(readFileSync(`src/screens/${f}`, "utf8")));
    expect(offenders).toEqual([]);
  });

  test("a list page grows to 1280 from 1920 px and keeps that cap (LAYOUT.md)", () => {
    const tokens = readFileSync("src/ds/tokens.css", "utf8");
    expect(tokens).toMatch(/--oaf-layout-list: var\(--oaf-container-lg\);/);
    expect(tokens).toMatch(/--oaf-layout-list-wide: var\(--oaf-container-xl\);/);
    expect(tokens).toMatch(/@media \(min-width: 1920px\) \{\s*:root,\s*\.dark \{\s*--oaf-layout-list: var\(--oaf-layout-list-wide\);/);
  });

  test("the runs pages share one wide width: the work area up to 2240, at every screen width (LAYOUT.md)", () => {
    const tokens = readFileSync("src/ds/tokens.css", "utf8");
    expect(PAGE_WIDTH.wide).toBe("--oaf-layout-wide");
    expect(tokens).toMatch(/--oaf-layout-wide: 2240px;/);
    // One cap at every screen width: no media query moves it (a list's does, from 1920 px).
    expect(tokens.match(/--oaf-layout-wide:/g)).toHaveLength(1);
  });

  test("test_empty_state_offers_assistant", async () => {
    const onAsk = vi.fn();
    render(<EmptyState titleKey="pages.agents.title" bodyKey="pages.agents.body" offerAssistant onAskAssistant={onAsk} />);
    expect(screen.getByRole("heading", { name: "No agents yet" })).toBeVisible();
    expect(screen.getByText("Describe what you want and I'll build it, or start a new agent yourself.")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Ask the assistant" }));
    expect(onAsk).toHaveBeenCalledTimes(1);
  });

  test("an empty state and a no-match message are the same box (24 at the sides, 48 above and below, 16 between)", () => {
    expect(EMPTY_BOX.split(" ")).toEqual(expect.arrayContaining(["px-inset-lg", "py-stack-2xl", "gap-stack-md"]));
    render(
      <>
        <EmptyState titleKey="pages.agents.title" bodyKey="pages.agents.body" />
        <NoMatch title="Nothing matches" body="Try another word." />
      </>,
    );
    const empty = screen.getByRole("heading", { level: 2, name: "No agents yet" }).closest("section")!;
    const noMatch = screen.getByRole("heading", { level: 2, name: "Nothing matches" }).closest("section")!;
    expect(empty.className).toBe(EMPTY_BOX);
    expect(noMatch.className).toBe(EMPTY_BOX);
  });

  test("test_theme_light_dark_system_and_stored_per_user", async () => {
    mockMedia({ "(prefers-color-scheme: dark)": true, "(min-width: 1024px)": true });
    const fake = new FakeApi();
    fake.me.theme = "light";
    await renderShell(fake, <p>page</p>);
    // The user's stored choice wins over the system.
    await waitFor(() => expect(document.documentElement).not.toHaveClass("dark"));
    const user = userEvent.setup();
    const choose = async (name: string) => {
      // Theme lives in the account menu at the foot of the navigation drawer (no top bar).
      await user.click(screen.getByRole("button", { name: /your account$/ }));
      await user.click(await screen.findByRole("menuitemradio", { name }));
    };
    await choose("Dark");
    await waitFor(() => expect(document.documentElement).toHaveClass("dark"));
    await waitFor(() => expect(fake.requestsTo("/v1/me", "PATCH").at(-1)?.body).toEqual({ theme: "dark" }));
    await choose("Light");
    await waitFor(() => expect(document.documentElement).not.toHaveClass("dark"));
    await choose("Follow the system");
    await waitFor(() => expect(document.documentElement).toHaveClass("dark")); // the system is dark here
    await waitFor(() => expect(fake.me.theme).toBe("system"));
  });

  test("test_buyers_nav_shown_only_for_publisher_workspace", async () => {
    // The fake's person is an owner, so the Admin group carries People too.
    const { view } = await renderShell(new FakeApi({ publisher: false }), <p>page</p>);
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getAllByRole("link").map((a) => a.textContent)).toEqual([
      "Home", "Agents", "Workflows", "Runs", "Connections", "Templates", "People", "Settings",
    ]);
    view.unmount();
    await renderShell(new FakeApi({ publisher: true }), <p>page</p>);
    expect(within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Buyers" })).toBeVisible();
  });

  test("switching workspace reloads it, and Buyers follows the new workspace", async () => {
    const fake = new FakeApi({ publisher: true });
    await renderShell(fake, <p>page</p>);
    expect(screen.getByRole("link", { name: "Buyers" })).toBeVisible();
    const before = fake.requestsTo("/v1/tenant").length;
    await act(async () => {
      // Drive the switch the way the switcher does.
      await userEvent.click(screen.getByRole("combobox", { name: "Workspace" }));
    });
    await userEvent.click(await screen.findByRole("option", { name: "Beta Labs" }));
    await waitFor(() => expect(fake.requestsTo("/v1/auth/switch")).toHaveLength(1));
    await waitFor(() => expect(fake.requestsTo("/v1/tenant").length).toBeGreaterThan(before));
    await waitFor(() => expect(screen.queryByRole("link", { name: "Buyers" })).toBeNull());
  });
});

describe("creating a workspace", () => {
  test("Create workspace in the switcher makes one the person owns and switches into it", async () => {
    const fake = new FakeApi();
    await renderShell(fake, <p>page</p>);
    await act(async () => {
      await userEvent.click(screen.getByRole("combobox", { name: "Workspace" }));
    });
    await userEvent.click(await screen.findByRole("option", { name: "Create workspace…" }));
    const dialog = await screen.findByRole("dialog", { name: "Create a workspace" });
    await userEvent.type(within(dialog).getByLabelText("Workspace name"), "  Side Project ");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create workspace" }));

    await waitFor(() => expect(fake.requestsTo("/v1/me/workspaces", "POST").map((r) => r.body)).toEqual([{ name: "Side Project", language: "en" }]));
    await waitFor(() => expect(fake.requestsTo("/v1/auth/switch", "POST").at(-1)?.body).toEqual({ membership_id: "mem_new_4" }));
    expect(fake.memberships.at(-1)).toMatchObject({ workspace_name: "Side Project", role: "owner" });
  });

  test("when the operator keeps workspace creation, the switcher does not offer it", async () => {
    const fake = new FakeApi();
    fake.workspaceCreation = "operator";
    await renderShell(fake, <p>page</p>);
    await act(async () => {
      await userEvent.click(screen.getByRole("combobox", { name: "Workspace" }));
    });
    expect(await screen.findByRole("option", { name: "Beta Labs" })).toBeVisible();
    expect(screen.queryByRole("option", { name: "Create workspace…" })).toBeNull();
  });
});

describe("shell resilience", () => {
  test("a refusal while the shell loads asks for the code, then the shell appears", async () => {
    const fake = new FakeApi();
    fake.failNext("GET", "/v1/tenant", 403, "auth.step_up_required");
    const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
    await session.resume();
    render(
      <Providers session={session}>
        <AppShell>
          <p>page</p>
        </AppShell>
      </Providers>,
    );
    const dialog = await screen.findByRole("dialog", { name: "Confirm it's you" });
    await userEvent.type(within(dialog).getByLabelText("Code"), "123456");
    await userEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));
    expect(await screen.findByRole("navigation", { name: "Main" })).toBeVisible();
  });

  test("a failed load shows the error by key and recovers on retry", async () => {
    const fake = new FakeApi();
    fake.failNext("GET", "/v1/tenant", 500, "platform.internal");
    const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
    await session.resume();
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <Providers session={session}>
        <AppShell>
          <p>page</p>
        </AppShell>
      </Providers>,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong on our side. Try again shortly.");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("navigation", { name: "Main" })).toBeVisible();
  });
});
