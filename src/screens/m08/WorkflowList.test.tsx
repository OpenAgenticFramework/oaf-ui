// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The workflows list (oaf-ui#24, oaf-ui#121) over `FakeApi`. */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, expectTypeOf, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { ROLES_KEY, createQueryClient } from "../../api/react";
import type { components } from "../../api/schema";
import { FLOW_HOST, type Trio } from "../../ds/patterns/flowTrioSlugs";
import { i18n } from "../../i18n";
import { provideQueryClient, renderSignedIn } from "../harness";
import WorkflowList, { trioOf } from "./WorkflowList";
import { FINE_POINTER_QUERY } from "../shared/cardFacts";
import type { WorkflowSummary } from "./workflows";

type WorkflowTrio = components["schemas"]["WorkflowTrio"];

afterEach(() => {
  window.history.pushState(null, "", "/");
  vi.restoreAllMocks();
});

/** A mouse (`FINE_POINTER_QUERY` matches) or not: jsdom answers every pointer query false, as a touch screen would. */
function mouse(on: boolean) {
  const real = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query: string) =>
    query === FINE_POINTER_QUERY ? ({ ...real(query), matches: on, media: query } as MediaQueryList) : real(query),
  );
}


test("no workflows at all is the teaching empty state; its Ask the assistant opens New workflow on the assistant", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.makeAssistantReady();
  await renderSignedIn(fake, () => <WorkflowList />);
  expect(await screen.findByRole("heading", { name: "No workflows yet" }, { timeout: 5_000 })).toBeVisible();
  // One way in (decision 27): New workflow, and no separate builder link.
  expect(screen.getByRole("button", { name: "New workflow" })).toBeVisible();
  expect(screen.queryByRole("link", { name: "Build with the assistant" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Ask the assistant" }));
  const dialog = await screen.findByRole("dialog", { name: "New workflow" });
  await waitFor(() => expect(within(dialog).getByRole("radio", { name: "With the assistant" })).toBeChecked());
});

test("the header keeps New workflow as its one button; Export and Import are in the ⋯ menu", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.workflows.draft("Support intake");
  await renderSignedIn(fake, () => <WorkflowList />);
  await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 });
  expect(screen.queryByRole("link", { name: "Export" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Import" })).toBeNull();
  await user.click(await screen.findByRole("button", { name: "More actions" }));
  const menu = await screen.findByRole("menu");
  expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Export", "Import"]);
  await user.click(within(menu).getByRole("menuitem", { name: "Import" }));
  expect(window.location.pathname).toBe("/workflows/import");
});

test("New workflow opens the modal over the list, and ?new=1 opens it once and leaves the address", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.workflows.draft("Support intake");
  window.history.pushState(null, "", "/workflows?new=1");
  await renderSignedIn(fake, () => <WorkflowList />);
  expect(await screen.findByRole("dialog", { name: "New workflow" }, { timeout: 5_000 })).toBeVisible();
  expect(window.location.search).toBe("");
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await user.click(screen.getByRole("button", { name: "New workflow" }));
  expect(await screen.findByRole("dialog", { name: "New workflow" })).toBeVisible();
});

test("a role with workflow.edit and no assistant.converse is offered New workflow, with the assistant disabled in it", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const client = createQueryClient();
  client.setQueryData(ROLES_KEY, [{ role: fake.me.role, actions: ["workflow.read", "workflow.edit"] }]);
  provideQueryClient(fake, client);
  await renderSignedIn(fake, () => <WorkflowList />);
  expect(await screen.findByRole("heading", { name: "No workflows yet" }, { timeout: 5_000 })).toBeVisible();
  expect(screen.getByRole("button", { name: "Ask the assistant" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "New workflow" }));
  const dialog = await screen.findByRole("dialog", { name: "New workflow" });
  expect(within(dialog).getByRole("radio", { name: "With the assistant" })).toBeDisabled();
  expect(within(dialog).getByRole("radio", { name: "Blank" })).toBeChecked();
});

test("lists workflows with their state, and the search is the service's", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.workflows.draft("Support intake");
  const published = fake.workflows.draft("Order sync");
  fake.workflows.publishAsSomebody(published.id);
  await renderSignedIn(fake, () => <WorkflowList />);
  const list = await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 });
  expect(within(list).getByRole("link", { name: "Order sync" })).toHaveAttribute("href", `/workflows/${published.id}`);
  expect(within(list).getByText("Published")).toBeVisible();
  expect(within(list).getByText("Draft")).toBeVisible();
  await user.type(screen.getByRole("searchbox", { name: "Search workflows" }), "order");
  await waitFor(() => expect(fake.requestsTo("/v1/workflows", "GET").at(-1)!.query.get("q")).toBe("order"));
  await waitFor(() => expect(within(screen.getByRole("list", { name: "Workflows" })).queryByRole("link", { name: "Support intake" })).toBeNull());
});

test("each card is one link to its workflow and shows its last run, read once with a page of one", async () => {
  mouse(true);
  const fake = new FakeApi();
  const ran = fake.workflows.draft("Order sync");
  const intake = fake.workflows.draft("Support intake");
  fake.plantWorkflowRun({ workflowId: ran.id, version: null, script: [{ status: "failed", events: [{ type: "run.run.failed", payload: {} }] }], advance: true });
  await renderSignedIn(fake, () => <WorkflowList />);
  const list = await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 });
  const card = (name: string) => within(list).getAllByRole("listitem").find((item) => within(item).queryByRole("link", { name }))!;
  const sync = card("Order sync");
  expect(within(sync).getByText("Last run")).toBeVisible();
  expect(await within(sync).findByText("Failed")).toBeVisible();
  // The workflow's link is the card's one control: with a mouse, the last run's date is a pointer shortcut to that
  // run, out of the Tab order and the accessibility tree (oaf-ui#104).
  expect(within(sync).getAllByRole("link")).toHaveLength(1);
  expect(within(sync).getByRole("link")).toHaveAttribute("href", `/workflows/${ran.id}`);
  const shortcut = within(sync).getByTestId("last-run-link");
  expect(shortcut.getAttribute("href")).toMatch(/^\/runs\/.+/);
  expect(shortcut).toHaveAttribute("tabindex", "-1");
  expect(shortcut).toHaveAttribute("aria-hidden", "true");
  expect(within(sync).getByRole("heading", { level: 2, name: "Order sync" })).toBeVisible();
  expect(await within(card("Support intake")).findByText("No runs yet")).toBeVisible();
  // One read a card, a page of one, filtered by the workflow: never the whole run list.
  const reads = fake.requestsTo("/v1/runs", "GET");
  expect(reads).toHaveLength(2);
  expect(reads.map((r) => r.query.get("limit"))).toEqual(["1", "1"]);
  expect(reads.map((r) => r.query.get("workflow_id")).sort()).toEqual([ran.id, intake.id].sort());
});

test("oaf-ui#104: on a touch screen the last run's date is text, so nothing but the card takes a tap", async () => {
  mouse(false);
  const fake = new FakeApi();
  const ran = fake.workflows.draft("Order sync");
  fake.plantWorkflowRun({ workflowId: ran.id, version: null, script: [{ status: "failed", events: [{ type: "run.run.failed", payload: {} }] }], advance: true });
  await renderSignedIn(fake, () => <WorkflowList />);
  const list = await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 });
  const sync = within(list).getAllByRole("listitem")[0];
  expect(await within(sync).findByText("Failed")).toBeVisible();
  expect(within(sync).queryByTestId("last-run-link")).toBeNull();
  const dates = (within(sync).getByText("Last run").nextElementSibling as HTMLElement).querySelectorAll("time");
  expect(dates).toHaveLength(1);
  expect(dates[0].closest("a")).toBeNull();
  // jsdom lays out no stretched link: that a tap there opens the card is e2e/card-facts.spec.ts.
});

test("oaf-ui#104: each card says who made it: You, the member's name, or A member", async () => {
  const fake = new FakeApi();
  fake.members.push({ user_id: "usr_marta", membership_id: "mem_marta", name: "Marta Gil", email: "marta@example.com", role: "builder", language: "en" });
  fake.workflows.draft("Order sync");
  fake.workflows.row(fake.workflows.draft("Lead routing").id)!.created_by = "usr_marta";
  fake.workflows.row(fake.workflows.draft("Invoice intake").id)!.created_by = "usr_gone";
  await renderSignedIn(fake, () => <WorkflowList />);
  const list = await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 });
  const card = (name: string) => within(list).getAllByRole("listitem").find((item) => within(item).queryByRole("link", { name }))!;
  const authorOf = (name: string) => within(card(name)).getByText("Created by").nextElementSibling;
  // The same three facts as an agent's card, in the same words and order.
  expect([...card("Order sync").querySelectorAll("dt")].map((dt) => dt.textContent)).toEqual(["Created by", "Last run", "Last changed"]);
  expect(authorOf("Order sync")).toHaveTextContent("You");
  await waitFor(() => expect(authorOf("Lead routing")).toHaveTextContent("Marta Gil"));
  expect(authorOf("Invoice intake")).toHaveTextContent("A member");
  expect(card("Invoice intake")).not.toHaveTextContent("usr_gone");
});

test("oaf-ui#104: the facts read in Spanish", async () => {
  await i18n.changeLanguage("es");
  try {
    const fake = new FakeApi();
    fake.workflows.draft("Alta de clientes");
    await renderSignedIn(fake, () => <WorkflowList />);
    const list = await screen.findByRole("list", { name: "Flujos de trabajo" }, { timeout: 5_000 });
    const card = within(list).getAllByRole("listitem")[0];
    expect([...card.querySelectorAll("dt")].map((dt) => dt.textContent)).toEqual(["Creado por", "Última ejecución", "Último cambio"]);
    expect(within(card).getByText("Creado por").nextElementSibling).toHaveTextContent("Tú");
    expect(await within(card).findByText("Aún sin ejecuciones")).toBeVisible();
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("a role without workflow.edit is not offered New workflow", async () => {
  const fake = new FakeApi();
  fake.me.role = "viewer";
  fake.workflows.draft("Support intake");
  await renderSignedIn(fake, () => <WorkflowList />);
  await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 });
  expect(screen.queryByRole("button", { name: "New workflow" })).toBeNull();
  expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
});

test("a search that matches nothing says so once, politely, and Clear search brings the list back", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.workflows.draft("Support intake");
  await renderSignedIn(fake, () => <WorkflowList />);
  await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 });
  const said = screen.getByTestId("no-match-status");
  expect(said).toHaveTextContent("");
  await user.type(screen.getByRole("searchbox", { name: "Search workflows" }), "zzqx");
  expect(await screen.findByRole("heading", { name: "No workflows match" }, { timeout: 5_000 })).toBeVisible();
  await waitFor(() => expect(said).toHaveTextContent('Nothing matches "zzqx".'), { timeout: 3_000 });
  await user.click(screen.getByRole("button", { name: "Clear search" }));
  expect(screen.getByRole("searchbox", { name: "Search workflows" })).toHaveValue("");
  expect(await within(await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 })).findByRole("link", { name: "Support intake" })).toBeVisible();
});

test("while the first page is read the list shows the loading bar, label and card skeletons, busy", async () => {
  const fake = new FakeApi();
  fake.workflows.draft("Support intake");
  let answer: () => void = () => {};
  const gate = new Promise<void>((resolve) => (answer = resolve));
  fake.on("GET", "/v1/workflows", async (req) => {
    await gate;
    return fake.answerUnheld(req);
  });
  await renderSignedIn(fake, () => <WorkflowList />);
  const loading = await screen.findByTestId("workflows-loading", {}, { timeout: 5_000 });
  await waitFor(() => expect(within(loading).getByRole("status")).toHaveTextContent("Loading workflows"));
  // Its status is spoken: not inside the busy placeholder.
  expect(within(loading).getByRole("status").closest("[aria-busy]")).toBeNull();
  expect(loading.querySelector("[aria-busy=true]")).not.toBeNull();
  expect(loading.querySelectorAll("[data-skeleton]")).toHaveLength(6);
  answer();
  expect(await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 })).toBeVisible();
  expect(screen.queryByTestId("workflows-loading")).toBeNull();
});

// ---- the flow drawing (morph plan S4, oaf-api#164; LED, user 2026-12-29) ---------------------------

const cardOf = (list: HTMLElement, name: string) => within(list).getAllByRole("listitem").find((item) => within(item).queryByRole("link", { name }))!;

/** The card's flow drawing (`FlowStrip`): the one LED drawing laid out from the trio. */
const drawingOf = (card: HTMLElement) => card.querySelector<HTMLElement>('[data-illustration="flow"]');

test("a card starts with its trio's LED drawing, decorative, and says the trio in words after its title", async () => {
  const fake = new FakeApi();
  const digest = fake.workflows.draft("Morning digest");
  fake.workflows.plantTrio(digest.id, { input: "schedule", process: "approval", output: "notify" });
  await renderSignedIn(fake, () => <WorkflowList />);
  const list = await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 });
  const card = cardOf(list, "Morning digest");
  const drawing = drawingOf(card)!;
  // The Illustration component's drawing, first in the card, the strip size, a workflow's tint; its card moves it.
  expect(card.firstElementChild).toBe(drawing);
  expect(drawing).toHaveClass("oaf-illustration");
  expect(drawing).toHaveAttribute("data-size", "strip");
  expect(drawing).toHaveAttribute("data-tint", "line");
  expect(card).toHaveClass(FLOW_HOST);
  // Laid out from the trio: input, one step of the process kind, output. Still at rest (no draw-in).
  expect([...drawing.querySelectorAll("[data-flow-step]")].map((g) => g.getAttribute("data-flow-step"))).toEqual(["approval"]);
  expect(drawing.querySelector("[data-draw]")).toBeNull();
  // Decoration: hidden, no image role, no stop; the card is still one link, its title.
  expect(drawing).toHaveAttribute("aria-hidden", "true");
  expect(within(card).queryByRole("img")).toBeNull();
  expect(card.querySelector("[tabindex]")).toBeNull();
  expect(within(card).getAllByRole("link")).toHaveLength(1);
  // The words, once, right after the title row, for a screen reader only.
  const sentence = within(card).getByText("Schedule, then Human approval, then Notice.");
  expect(sentence).toHaveClass("sr-only");
  expect(sentence.previousElementSibling!.querySelector("h2")).toHaveTextContent("Morning digest");
  // No icon strip any more: no sprite, no symbol references.
  expect(document.querySelector(".oaf-flow-sprite")).toBeNull();
  expect(card.querySelector('use[href^="#oaf-flow-"]')).toBeNull();
});

test("no trio, a null trio or a slug this build does not know: no drawing, no words, and the card starts at its title", async () => {
  const fake = new FakeApi();
  fake.workflows.draft("Old service");
  const empty = fake.workflows.draft("Null trio");
  fake.workflows.plantTrio(empty.id, null);
  const newer = fake.workflows.draft("Newer slug");
  fake.workflows.plantTrio(newer.id, { input: "telepathy", process: "agent", output: "notify" } as unknown as WorkflowTrio);
  await renderSignedIn(fake, () => <WorkflowList />);
  const list = await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 });
  for (const name of ["Old service", "Null trio", "Newer slug"]) {
    const card = cardOf(list, name);
    expect(drawingOf(card), name).toBeNull();
    expect(within(card).queryByText(/, then /), name).toBeNull();
    expect(card, name).not.toHaveClass(FLOW_HOST);
    // Nothing held for it: the first thing in the card is the title's row.
    expect(card.firstElementChild!.querySelector("h2"), name).toHaveTextContent(name);
  }
});

test("beside a card with a drawing, a card without one keeps the strip's space, empty and out of the accessibility tree", async () => {
  const fake = new FakeApi();
  fake.workflows.plantTrio(fake.workflows.draft("Lead finder").id, { input: "manual", process: "agent", output: "document" });
  fake.workflows.draft("Old service");
  await renderSignedIn(fake, () => <WorkflowList />);
  const list = await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 });
  const plain = cardOf(list, "Old service");
  const space = plain.firstElementChild!;
  expect(space).toHaveAttribute("data-flow-space");
  expect(space).toHaveClass("oaf-illustration-space");
  expect(space).toHaveAttribute("aria-hidden", "true");
  expect(space).toBeEmptyDOMElement();
  // Nothing to read, nothing to reach: one link, its title.
  expect(drawingOf(plain)).toBeNull();
  expect(within(plain).getAllByRole("link")).toHaveLength(1);
  expect(plain).not.toHaveClass(FLOW_HOST);
  // The card with a drawing has the drawing, not the space.
  expect(cardOf(list, "Lead finder").querySelector("[data-flow-space]")).toBeNull();
});

test("the trio comes with the list: no read per card beyond its last run", async () => {
  const fake = new FakeApi();
  const names = ["One", "Two", "Three"];
  for (const name of names) fake.workflows.plantTrio(fake.workflows.draft(name).id, { input: "manual", process: "agent", output: "document" });
  await renderSignedIn(fake, () => <WorkflowList />);
  const list = await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 });
  await waitFor(() => expect(within(list).getAllByText("Manual start, then Agent, then Document.")).toHaveLength(3));
  expect(list.querySelectorAll('[data-illustration="flow"]')).toHaveLength(3);
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "GET")).toHaveLength(names.length));
  expect(fake.requestsTo("/v1/workflows", "GET")).toHaveLength(1);
  expect(fake.requests.filter((r) => r.path.startsWith("/v1/workflows/"))).toEqual([]);
});

test("a published workflow draws the trio its live version was published with, not its draft's", async () => {
  const fake = new FakeApi();
  const sync = fake.workflows.draft("Order sync");
  fake.workflows.plantTrio(sync.id, { input: "api", process: "tool", output: "record" });
  fake.workflows.publishAsSomebody(sync.id);
  // The draft changes after publish: the list still shows what is live.
  fake.workflows.plantTrio(sync.id, { input: "email", process: "approval", output: "notify" });
  await renderSignedIn(fake, () => <WorkflowList />);
  const list = await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 });
  const card = cardOf(list, "Order sync");
  expect(within(card).getByText("Published")).toBeVisible();
  expect(within(card).getByText("API call, then Tool, then Record.")).toBeInTheDocument();
  expect(drawingOf(card)!.querySelector("[data-flow-step]")).toHaveAttribute("data-flow-step", "tool");
});

test("a draft whose trio has an unclassified slot shows the incomplete draft state: dim, under construction", async () => {
  const fake = new FakeApi();
  fake.workflows.plantTrio(fake.workflows.draft("Blank hooks").id, { input: "manual", process: "unclassified", output: "unclassified" });
  await renderSignedIn(fake, () => <WorkflowList />);
  const list = await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 });
  const card = cardOf(list, "Blank hooks");
  expect(within(card).getByText("Incomplete draft. Manual start, then Under construction, then Under construction.")).toHaveClass("sr-only");
  const step = drawingOf(card)!.querySelector("[data-flow-step]")!;
  expect(step).toHaveAttribute("data-flow-step", "unclassified");
  expect(step).toHaveAttribute("opacity", "0.4");
  // The output slot: dim, the dashed "under construction" ring.
  expect(drawingOf(card)!.querySelector('g[opacity="0.4"] circle[stroke-dasharray="3 3"]')).not.toBeNull();
});

test("a published workflow whose stored trio still holds unclassified (old data) keeps the generic symbol, not dim", async () => {
  const fake = new FakeApi();
  const old = fake.workflows.draft("Old import");
  fake.workflows.plantTrio(old.id, { input: "api", process: "tool", output: "unclassified" });
  fake.workflows.publishAsSomebody(old.id);
  await renderSignedIn(fake, () => <WorkflowList />);
  const list = await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 });
  const card = cardOf(list, "Old import");
  expect(within(card).getByText("API call, then Tool, then Not classified.")).toBeInTheDocument();
  expect(drawingOf(card)!.querySelector('[opacity="0.4"]')).toBeNull();
  expect(drawingOf(card)!.querySelector('circle[stroke-dasharray="3 3"]')).toBeNull();
});

test("the trio is said in Spanish too", async () => {
  await i18n.changeLanguage("es");
  try {
    const fake = new FakeApi();
    const digest = fake.workflows.draft("Resumen");
    fake.workflows.plantTrio(digest.id, { input: "schedule", process: "approval", output: "notify" });
    await renderSignedIn(fake, () => <WorkflowList />);
    const list = await screen.findByRole("list", { name: "Flujos de trabajo" }, { timeout: 5_000 });
    expect(within(cardOf(list, "Resumen")).getByText("Horario, luego Aprobación humana, luego Aviso.")).toBeInTheDocument();
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("the contract's trio slugs and the header's closed sets are the same", () => {
  expectTypeOf<WorkflowTrio>().toEqualTypeOf<Trio>();
  expect(trioOf({ trio: { input: "form", process: "wait", output: "handoff" } } as WorkflowSummary)).toEqual({ input: "form", process: "wait", output: "handoff" });
  expect(trioOf({ trio: null } as WorkflowSummary)).toBeNull();
  expect(trioOf({} as WorkflowSummary)).toBeNull();
});
