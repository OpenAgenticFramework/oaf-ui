// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The document title (WCAG 2.4.2, oaf-ui#84): every routed screen is `<its heading> - OpenAgenticFramework`,
 * in the reader's language, so a run's page and the pending actions page can be told apart in tabs,
 * history and a screen reader's page announcement.
 *
 * Rendered through the real `Routes`, not screen by screen: the claim is about what a path reaches.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, expect, test } from "vitest";
import { Providers, Routes } from "./App";
import { FakeApi } from "./api/fake";
import { SessionHolder } from "./api/session";
import { i18n, type Language } from "./i18n";
import { navItems } from "./shell/nav";

const PRODUCT = "OpenAgenticFramework";

afterEach(async () => {
  await i18n.changeLanguage("en");
});

/** A workspace where every screen has something to show: publisher, operator, an agent, a run, an action. */
function seeded(signedIn = true) {
  const fake = new FakeApi({ signedIn, publisher: true });
  fake.me = { ...fake.me, is_operator: true, two_factor_enrolled: true };
  const agent = fake.publishAgent({ name: "Report bot" });
  const runId = fake.plantRun({ agentId: agent.id });
  const actionId = fake.plantPendingAction({ subject: "Send the weekly report" });
  return { fake, agentId: agent.id, runId, actionId };
}

async function visit(fake: FakeApi, path: string, lang: Language = "en") {
  // The shell follows the signed-in person's stored language, so that is where the reader's language is set.
  fake.me = { ...fake.me, language: lang };
  await i18n.changeLanguage(lang);
  document.title = PRODUCT;
  window.history.replaceState(null, "", path);
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  return render(
    <StrictMode>
      <Providers session={session}>
        <Routes session={session} apiBaseUrl={fake.baseUrl} />
      </Providers>
    </StrictMode>,
  );
}

/** The page's own `h1`, once it is drawn and the title has followed it. */
async function settledTitle(path: string): Promise<{ title: string; heading: string }> {
  // Only a page with sections at their own addresses may lead with a section (`Models - Workspace settings - ...`); the table
  // test below pins those exactly, so on every other screen a stray prefix fails here.
  const sectioned = /^\/(settings|connections)(\/|$)/.test(path);
  let heading = "";
  await waitFor(() => {
    const h1 = document.querySelector("h1");
    expect(h1?.textContent).toBeTruthy();
    heading = h1!.textContent!;
    const plain = document.title === `${heading} - ${PRODUCT}`;
    expect(plain || (sectioned && document.title.endsWith(` - ${heading} - ${PRODUCT}`))).toBe(true);
  });
  return { title: document.title, heading };
}

test.each([
  ["en", "/runs", "Runs - OpenAgenticFramework"],
  ["es", "/runs", "Ejecuciones - OpenAgenticFramework"],
  ["en", "/runs/pending", "Needs you - OpenAgenticFramework"],
  ["es", "/runs/pending", "Te necesita - OpenAgenticFramework"],
] as const)("test_title_names_the_page_%s_%s", async (lang, path, expected) => {
  const { fake } = seeded();
  await visit(fake, path, lang);
  await waitFor(() => expect(document.title).toBe(expected));
});

test.each(["en", "es"] as const)("test_title_of_a_run_page_names_the_run_%s", async (lang) => {
  const { fake, runId } = seeded();
  await visit(fake, `/runs/${runId}`, lang);
  // What ran, not its id (oaf-ui#116): its name, as the runs list names the row and the h1 reads to a screen reader.
  const title = lang === "en" ? "Run: Report bot" : "Ejecución: Report bot";
  await waitFor(() => expect(document.title).toBe(`${title} - ${PRODUCT}`));
});

/**
 * Every section of Settings and of Connections names itself in the document title, over the one h1 (oaf-ui#165):
 * two tabs of the same page, the history and a screen reader's page announcement can be told apart.
 */
test.each([
  ["en", "/settings", "General - Workspace settings - OpenAgenticFramework"],
  ["en", "/settings/models", "Models - Workspace settings - OpenAgenticFramework"],
  ["en", "/settings/runs", "Runs - Workspace settings - OpenAgenticFramework"],
  ["en", "/settings/web-access", "Web access - Workspace settings - OpenAgenticFramework"],
  ["en", "/settings/usage", "Usage - Workspace settings - OpenAgenticFramework"],
  ["en", "/settings/alerts", "Alerts - Workspace settings - OpenAgenticFramework"],
  ["en", "/settings/notifications", "Notifications - Workspace settings - OpenAgenticFramework"],
  ["en", "/settings/security", "Security - Workspace settings - OpenAgenticFramework"],
  ["en", "/settings/danger", "Delete workspace - Workspace settings - OpenAgenticFramework"],
  ["es", "/settings/models", "Modelos - Configuración del espacio de trabajo - OpenAgenticFramework"],
  ["es", "/settings/danger", "Eliminar el espacio de trabajo - Configuración del espacio de trabajo - OpenAgenticFramework"],
  ["en", "/connections", "AI providers - Connections - OpenAgenticFramework"],
  ["en", "/connections/services", "Services - Connections - OpenAgenticFramework"],
  ["en", "/connections/mcp", "MCP servers - Connections - OpenAgenticFramework"],
  ["en", "/connections/apis", "APIs - Connections - OpenAgenticFramework"],
  ["en", "/connections/oauth-apps", "OAuth apps - Connections - OpenAgenticFramework"],
  ["en", "/connections/extensions", "Extensions - Connections - OpenAgenticFramework"],
  ["es", "/connections", "Proveedores de IA - Conexiones - OpenAgenticFramework"],
  ["es", "/connections/extensions", "Extensiones - Conexiones - OpenAgenticFramework"],
] as const)("test_title_names_the_section_%s_%s", async (lang, path, expected) => {
  const { fake } = seeded();
  // The APIs section reads its two lists before it draws; the fake answers them empty only when told to.
  const empty = () => new Response(JSON.stringify({ items: [], next_cursor: null }), { status: 200, headers: { "content-type": "application/json" } });
  fake.on("GET", "/v1/openapi-imports", empty, 5);
  fake.on("GET", "/v1/api-catalogue", empty, 5);
  await visit(fake, path, lang);
  await waitFor(() => expect(document.title).toBe(expected));
  // The heading is still the page's one plain name: only the document title leads with the section.
  const heading = document.querySelector("h1")!.textContent!;
  expect(expected.endsWith(` - ${heading} - ${PRODUCT}`)).toBe(true);
  expect(document.querySelectorAll("h1")).toHaveLength(1);
});

test("test_section_titles_follow_the_section_when_it_changes", async () => {
  const { fake } = seeded();
  await visit(fake, "/settings/models");
  await waitFor(() => expect(document.title).toBe(`Models - Workspace settings - ${PRODUCT}`));
  const user = userEvent.setup();
  const sections = screen.getByRole("navigation", { name: "Settings sections" });
  await user.click(within(sections).getByRole("link", { name: "Runs" }));
  await waitFor(() => expect(document.title).toBe(`Runs - Workspace settings - ${PRODUCT}`));
});

test("test_title_follows_a_language_change_without_a_reload", async () => {
  const { fake } = seeded();
  await visit(fake, "/runs/pending");
  await waitFor(() => expect(document.title).toBe(`Needs you - ${PRODUCT}`));
  // As a person does it: the shell's language menu, which also stores the choice.
  const user = userEvent.setup();
  // Language lives in the account menu at the foot of the navigation drawer (no top bar).
  await user.click(screen.getByRole("button", { name: /your account$/ }));
  await user.click(await screen.findByRole("menuitemradio", { name: "Español" }));
  await waitFor(() => expect(document.title).toBe(`Te necesita - ${PRODUCT}`));
});

/**
 * Every path `Routes` answers with a screen of its own, plus every navigation entry (so a new area
 * is covered the day it is added). `/auth/callback` is left out: it is a redirect with a loading
 * line, never a page a person stays on.
 */
const SIGNED_IN_PATHS = (ids: { agentId: string; runId: string; actionId: string }) => [
  ...new Set([
    ...navItems(true, true).map((item) => item.path),
    "/account",
    "/account/notifications",
    // Every settings section (oaf-ui#109).
    "/settings/models",
    "/settings/runs",
    "/settings/web-access",
    "/settings/usage",
    "/settings/alerts",
    "/settings/notifications",
    "/settings/security",
    "/settings/danger",
    // Every section of Server (oaf-ui#127); the menu holds only its first, Health.
    "/operator/maintenance",
    "/operator/run-limits",
    "/operator/telemetry",
    "/operator/trust",
    "/operator/sign-up",
    "/operator/email",
    "/operator/workspaces",
    "/operator/users",
    "/operator/notifications",
    "/agents/new",
    `/agents/${ids.agentId}`,
    "/runs/pending",
    `/runs/pending/${ids.actionId}`,
    `/runs/${ids.runId}`,
    "/verify-email",
    "/reset-password",
    "/health",
    "/setup",
  ]),
];
const SIGNED_OUT_PATHS = ["/sign-in", "/sign-up", "/verify-email", "/reset-password"];

/**
 * Home with a ready assistant draws its own h1 (the start's "Start an agent or a workflow"), not a `PageHeader`,
 * so the title is set by the start itself: "Home", as it was before Home v2 (WCAG 2.4.2). The test above does
 * not reach it, because its assistant is not ready and "/" then draws the frame that still has a `PageHeader`.
 */
test.each([
  ["en", "Home - OpenAgenticFramework", "Start an agent or a workflow"],
  ["es", "Inicio - OpenAgenticFramework", "Empieza un agente o un flujo de trabajo"],
] as const)("test_ready_home_sets_its_title_%s", async (lang, expected, heading) => {
  const { fake } = seeded();
  fake.makeAssistantReady();
  fake.onboardingProfile().completed = true;
  await visit(fake, "/", lang);
  expect(await screen.findByRole("heading", { level: 1, name: heading })).toBeVisible();
  await waitFor(() => expect(document.title).toBe(expected));
});

test("test_every_routed_screen_sets_its_own_title", async () => {
  const ids = seeded();
  const paths = SIGNED_IN_PATHS(ids);
  expect(paths.length).toBeGreaterThan(15);
  for (const lang of ["en", "es"] as const) {
    for (const path of paths) {
      const { fake } = seeded();
      // The ids a fresh fake hands out are the same, so the paths built from the first one still resolve.
      const view = await visit(fake, path, lang);
      const { title } = await settledTitle(path).catch((e: unknown) => {
        throw new Error(`${lang} ${path}: ${String(e)}`);
      });
      expect(title, `${lang} ${path}`).not.toBe(PRODUCT);
      view.unmount();
    }
    for (const path of SIGNED_OUT_PATHS) {
      const { fake } = seeded(false);
      const view = await visit(fake, path, lang);
      const { title } = await settledTitle(path).catch((e: unknown) => {
        throw new Error(`${lang} ${path} (signed out): ${String(e)}`);
      });
      expect(title, `${lang} ${path}`).not.toBe(PRODUCT);
      view.unmount();
    }
  }
}, 60_000);
