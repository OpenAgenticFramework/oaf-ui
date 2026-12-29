// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** Templates (oaf-ui#68): the list, and one template's form, over `FakeApi`. */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { FAKE_NEWSLETTER } from "../../api/fake.starters";
import { FLOW_HOST } from "../../ds/patterns/flowTrioSlugs";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import { TEMPLATE_TRIOS, trioOf } from "./starters";
import Templates from "./Templates";
import { UseStarter } from "./UseStarter";

const SLOW = { timeout: 5_000 };
const USE = "/v1/starters/newsletter/use";

afterEach(async () => {
  await i18n.changeLanguage("en");
  window.history.pushState(null, "", "/");
});

function withAccount() {
  const fake = new FakeApi();
  fake.connections.plant({ name: "News mailbox", kind: "gmail" });
  fake.connections.plant({ name: "Code", kind: "github_token" });
  return fake;
}

/** Fills everything the form leaves blank. */
async function fill(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByLabelText(/^RSS feeds/, {}, SLOW));
  await user.paste("https://a.example/rss\n\n  https://b.example/feed  ");
  await user.click(screen.getByLabelText(/^Send to/));
  await user.paste("ana@example.com");
  await user.click(await screen.findByRole("combobox", { name: /^Email account/ }));
  await user.click(await screen.findByRole("option", { name: "News mailbox" }));
}

test("lists the templates, each with its kind, and the whole card is one way to use it", async () => {
  await renderSignedIn(new FakeApi(), () => <Templates path="/templates" />);
  const card = (await screen.findByRole("article", { name: "Newsletter" }, SLOW)) as HTMLElement;
  expect(within(card).getByText("Reads your RSS feeds daily and emails you an issue.")).toBeVisible();
  expect(within(card).getByText(/^Workflow/)).toBeVisible();
  // A workflow template opens its own form: its title is the card's one control, named by the template alone.
  expect(within(card).getByRole("link", { name: "Newsletter" })).toHaveAttribute("href", "/templates/newsletter");
  // No "Use" button any more, and nothing else in the card takes the focus (the strip adds no stop).
  expect(within(card).queryByRole("button")).toBeNull();
  expect(card.querySelectorAll("a, button, [tabindex]")).toHaveLength(1);
  // Its note, said in the card's last line too, since a tap on the strip opens the card.
  expect(within(card).getByText((_, el) => el?.tagName === "P" && el.textContent === "Workflow · can ask for approval")).toBeVisible();
  // Seen, not read twice: the strip's name already says it.
  expect(within(card).getByText("· can ask for approval", { exact: false, selector: "span" })).toHaveAttribute("aria-hidden", "true");
  const agent = screen.getByRole("article", { name: "Answers from my documents" });
  const choose = within(agent).getByRole("button", { name: "Answers from my documents" });
  expect(choose).toHaveAttribute("aria-haspopup", "dialog");
  expect(agent.querySelectorAll("a, button, [tabindex]")).toHaveLength(1);
  expect(within(screen.getByRole("article", { name: "Lead finder" })).getByText("Workflow · needs your own Maps key")).toBeVisible();
  expect(within(screen.getByRole("article", { name: "Answers from my documents" })).getByText("Agent")).toBeVisible();
});

test("the list shows agents or workflows alone", async () => {
  const user = userEvent.setup();
  await renderSignedIn(new FakeApi(), () => <Templates path="/templates" />);
  await screen.findByRole("article", { name: "Newsletter" }, SLOW);
  const show = screen.getByRole("radiogroup", { name: "Show" });
  await user.click(within(show).getByRole("radio", { name: "Agents" }));
  expect(screen.getAllByRole("article").map((a) => a.querySelector("h3")?.textContent)).toEqual(["Answers from my documents"]);
  await user.click(within(show).getByRole("radio", { name: "Workflows" }));
  expect(screen.getAllByRole("article").map((a) => a.querySelector("h3")?.textContent)).toEqual(["Newsletter", "Lead finder"]);
  await user.click(within(show).getByRole("radio", { name: "All" }));
  expect(screen.getAllByRole("article")).toHaveLength(3);
});

test("an agent template opens New agent with it chosen and its name filled in", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Templates path="/templates" />);
  const card = (await screen.findByRole("article", { name: "Answers from my documents" }, SLOW)) as HTMLElement;
  // Anywhere on the card: the control's box covers it (a click lands on the control).
  await user.click(within(card).getByRole("button", { name: "Answers from my documents" }));
  const dialog = await screen.findByRole("dialog", {}, SLOW);
  expect(within(dialog).getByRole("radio", { name: "From a template" })).toBeChecked();
  expect(within(dialog).getByRole("textbox", { name: /Name/ })).toHaveValue("Answers from my documents");
  const templates = within(dialog).getByRole("group", { name: "Template" });
  expect(within(templates).getByRole("radio", { name: /Answers from my documents/ })).toBeChecked();
  await user.click(within(dialog).getByRole("button", { name: "Create from template" }));
  await waitFor(() => expect(window.location.pathname).toBe(`/agents/${fake.agents.at(-1)!.id}`));
  expect(fake.requestsTo("/v1/starters/answers-from-documents/use", "POST")[0].body).toEqual({ values: { name: "Answers from my documents" }, avatar_seed: expect.any(String) });
});

test("somebody who cannot edit workflows sees the templates and is not offered to use one", async () => {
  const fake = new FakeApi();
  fake.me.role = "viewer";
  await renderSignedIn(fake, () => <Templates path="/templates" />);
  expect(await screen.findByRole("heading", { name: "Newsletter" }, SLOW)).toBeVisible();
  expect(screen.getByText(/Someone who can edit both/)).toBeVisible();
  // Text only: no link or button in any card, and no hover answer.
  for (const card of screen.getAllByRole("article")) {
    expect(card.querySelectorAll("a, button")).toHaveLength(0);
    expect(card.className).not.toMatch(/hover:/);
  }
});

test("somebody who cannot edit workflows gets no form from its address either", async () => {
  const fake = new FakeApi();
  fake.me.role = "viewer";
  await renderSignedIn(fake, () => <Templates path="/templates/newsletter" />);
  const note = await screen.findByText(/Someone who can edit both/, {}, SLOW);
  expect(note).toBeVisible();
  // The blocked look: its lock beside the reason.
  expect(note.querySelector("svg.text-blocked")).not.toBeNull();
  expect(screen.queryByRole("button", { name: /^Create/ })).toBeNull();
});

test("Create waits for every required field, sends lists as lists, and ends on the next steps", async () => {
  const user = userEvent.setup();
  const fake = withAccount();
  await renderSignedIn(fake, () => <UseStarter slug="newsletter" />);
  expect(await screen.findByLabelText(/^Name/, {}, SLOW)).toHaveValue("Newsletter");
  expect(screen.getByRole("button", { name: "Create workflow" })).toHaveAttribute("aria-disabled", "true");
  // Why, under it (the DisabledReason rule).
  expect(screen.getByRole("button", { name: "Create workflow" })).toHaveAccessibleDescription("Fill in every required field first.");
  await fill(user);
  await user.click(screen.getByRole("button", { name: "Create workflow" }));

  const next = await screen.findByRole("region", { name: "What was made" });
  const reader = fake.agents.at(-1)!;
  expect(within(next).getByRole("link", { name: "Newsletter: feed reader" })).toHaveAttribute("href", `/agents/${reader.id}`);
  expect(within(next).getByText("Newsletter is ready as a draft.")).toBeVisible();
  // Done in the success look: its tone, and the check drawn in.
  const done = within(next).getByRole("status");
  expect(done).toHaveAttribute("data-tone", "success");
  expect(done.querySelector("[data-draw-icon]")).not.toBeNull();
  const readerRow = within(next).getByRole("link", { name: "Newsletter: feed reader" }).closest("li")!;
  expect(within(readerRow).getByText("Draft")).toBeVisible();
  const made = fake.workflows.rows.at(-1)!;
  expect(made.name).toBe("Newsletter");
  const account = fake.connections.connections.find((c) => c.name === "News mailbox")!;
  expect(fake.requestsTo(USE, "POST")).toHaveLength(1);
  expect(fake.requestsTo(USE, "POST")[0].body).toEqual({
    values: {
      name: "Newsletter",
      feeds: ["https://a.example/rss", "https://b.example/feed"],
      send_at: "08:00",
      time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      to: ["ana@example.com"],
      connection_id: account.id,
      auto_send: false,
    },
  });

  // One button publishes the agent and opens the workflow.
  await user.click(within(next).getByRole("button", { name: "Publish the agent and open the workflow" }));
  await waitFor(() => expect(window.location.pathname).toBe(`/workflows/${made.id}`));
  expect(reader.state).toBe("published");
  expect(fake.requestsTo(`/v1/agents/${reader.id}/lock`, "DELETE")).toHaveLength(1);
});

async function useNewsletter(fake: FakeApi) {
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <UseStarter slug="newsletter" />);
  await fill(user);
  await user.click(screen.getByRole("button", { name: "Create workflow" }));
  return { user, next: within(await screen.findByRole("region", { name: "What was made" })) };
}

test("an agent that was there and is published is named, and the workflow is the only step", async () => {
  const fake = withAccount();
  const mine = fake.publishAgent({ name: "Old news: feed reader" });
  fake.starters.existing = mine;
  const { user, next } = await useNewsletter(fake);
  const row = next.getByRole("link", { name: "Old news: feed reader" }).closest("li")!;
  expect(within(row).getByText("Agent · you already had it, so it is used again")).toBeVisible();
  expect(within(row).getByText("Published")).toBeVisible();
  expect(next.queryByRole("button", { name: /Publish/ })).toBeNull();
  await user.click(next.getByRole("button", { name: "Open the workflow" }));
  expect(window.location.pathname).toBe(`/workflows/${fake.workflows.rows.at(-1)!.id}`);
  expect(fake.requestsTo(`/v1/agents/${mine.id}/publish`, "POST")).toHaveLength(0);
});

test("an agent that cannot be published says why and stays on the page", async () => {
  const fake = withAccount();
  const { user, next } = await useNewsletter(fake);
  const reader = fake.agents.at(-1)!;
  fake.agents.splice(fake.agents.indexOf(reader), 1);
  await user.click(next.getByRole("button", { name: "Publish the agent and open the workflow" }));
  expect(await next.findByRole("alert")).toBeVisible();
  expect(window.location.pathname).toBe("/");
  expect(next.getByRole("button", { name: "Publish the agent and open the workflow" })).toBeEnabled();
});

test("a template that makes only an agent says what to do before publishing it", async () => {
  const user = userEvent.setup();
  await renderSignedIn(new FakeApi(), () => <UseStarter slug="answers-from-documents" />);
  await user.click(await screen.findByRole("button", { name: "Create agent" }, SLOW));
  const next = await screen.findByRole("region", { name: "What was made" });
  expect(within(next).getByText("Add your files under Knowledge first.")).toBeVisible();
  expect(within(next).getAllByRole("button").map((b) => b.textContent)).toEqual(["Open the agent"]);
});

test("only accounts the template can use are offered", async () => {
  const user = userEvent.setup();
  await renderSignedIn(withAccount(), () => <UseStarter slug="newsletter" />);
  await user.click(await screen.findByRole("combobox", { name: /^Email account/ }, SLOW));
  expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["News mailbox"]);
});

test("with no account that fits, the form points at Connections", async () => {
  await renderSignedIn(new FakeApi(), () => <UseStarter slug="newsletter" />);
  expect(await screen.findByRole("link", { name: "Add one in Connections" }, SLOW)).toHaveAttribute("href", "/connections/services");
  expect(screen.getByRole("button", { name: "Create workflow" })).toHaveAttribute("aria-disabled", "true");
});

test("a refused value is said under its field, and what was typed is kept", async () => {
  const user = userEvent.setup();
  const fake = withAccount();
  await renderSignedIn(fake, () => <UseStarter slug="newsletter" />);
  await fill(user);
  fake.starters.refuseNext = { field: "feeds", reason: "url" };
  await user.click(screen.getByRole("button", { name: "Create workflow" }));
  const feeds = screen.getByLabelText(/^RSS feeds/);
  expect(await screen.findByText(/not a web address we can read/)).toBeVisible();
  expect(feeds).toHaveAccessibleDescription(/not a web address we can read/);
  expect((feeds as HTMLTextAreaElement).value).toContain("https://a.example/rss");
  expect(screen.queryByRole("alert")).toBeNull();
  await user.click(feeds);
  await user.paste("\n");
  expect(screen.queryByText(/not a web address we can read/)).toBeNull();
});

test("no default model sends the person to Settings", async () => {
  const user = userEvent.setup();
  const fake = withAccount();
  await renderSignedIn(fake, () => <UseStarter slug="newsletter" />);
  await fill(user);
  fake.starters.refuseNext = { field: "model", reason: "no_default_model" };
  await user.click(screen.getByRole("button", { name: "Create workflow" }));
  expect(within(await screen.findByRole("alert")).getByRole("link", { name: "Choose one in Settings" })).toHaveAttribute("href", "/settings");
});

test("the page and the request follow the language chosen here", async () => {
  const user = userEvent.setup();
  const fake = withAccount();
  await i18n.changeLanguage("es");
  await renderSignedIn(fake, () => <UseStarter slug="newsletter" />);
  await user.click(await screen.findByLabelText(/^Fuentes RSS/, {}, SLOW));
  await user.paste("https://a.example/rss");
  expect(screen.getByLabelText(/^Nombre/)).toHaveValue("Boletín");
  await user.click(screen.getByLabelText(/^Enviar a/));
  await user.paste("ana@example.com");
  await user.click(screen.getByRole("combobox", { name: /^Cuenta de correo/ }));
  await user.click(await screen.findByRole("option", { name: "News mailbox" }));
  await user.click(screen.getByRole("button", { name: "Crear flujo de trabajo" }));
  expect(await screen.findByRole("heading", { name: "Lo que se creó" })).toBeVisible();
  expect(fake.requestsTo(USE, "POST")[0].headers.get("accept-language")).toBe("es");
});

test("an address that names no template says so", async () => {
  await renderSignedIn(new FakeApi(), () => <Templates path="/templates/%E0%A4%A" />);
  expect(await screen.findByText("There is no such template.", {}, SLOW)).toBeVisible();
});

const LEADS_USE = "/v1/starters/lead-finder/use";

async function pasteKey(user: ReturnType<typeof userEvent.setup>, key: string) {
  await user.click(await screen.findByLabelText(/^Maps key/, {}, SLOW));
  await user.paste(key);
}

test("a template for an outside service asks for the key alone and makes the connection", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.connections.plant({ name: "Weather", kind: "http_api_key" });
  await renderSignedIn(fake, () => <UseStarter slug="lead-finder" />);
  expect(await screen.findByRole("link", { name: "Get a key from Maps" }, SLOW)).toHaveAttribute("href", "https://maps.example/keys");
  expect(screen.getByLabelText(/^Maps key/)).toHaveAccessibleDescription(/Your own key.*never shown again/);
  expect(screen.getByRole("button", { name: "Save key" })).toHaveAccessibleDescription(/Paste the key first/);
  await pasteKey(user, " k-good ");
  await user.click(screen.getByRole("button", { name: "Save key" }));
  // The other service's connection was never offered, and the new one is already picked.
  const picker = await screen.findByRole("combobox", { name: /^Maps key/ });
  expect(picker).toHaveTextContent("Maps");
  const made = fake.connections.connections.find((c) => c.name === "Maps")!;
  expect(fake.connections.storedSecrets.get(made.id)).toEqual({ api_key: "k-good" });
  expect(made).toMatchObject({ kind: "http_api_key", status: "ok", settings: { base_url: "https://public.maps.example", header_name: "x-api-key" } });
  expect(made.limits?.map((l) => l.path)).toEqual(["/v1/me", "/v1/places"]);
  expect(document.body.innerHTML).not.toContain("k-good");

  await user.click(screen.getByRole("button", { name: "Create workflow" }));
  const next = await screen.findByRole("region", { name: "What was made" });
  expect(within(next).getAllByRole("listitem").map((li) => li.querySelector("a")?.textContent)).toEqual(["Lead finder"]);
  expect(within(next).getAllByRole("button").map((b) => b.textContent)).toEqual(["Open the workflow"]);
  expect(fake.requestsTo(LEADS_USE, "POST")[0].body).toEqual({ values: { name: "Lead finder", connection_id: made.id } });
});

test("a service with a kind of its own needs the key and nothing else", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const [, , leads] = fake.starters.items;
  const key = leads.fields.find((f) => f.key_connection)!;
  const own = { service: "SerpApi", key_url: "https://serpapi.com/manage-api-key", kind: "serpapi", base_url: null, header_name: null, limits: [] };
  fake.starters.items = [{ ...leads, fields: [{ ...key, connection_kinds: ["serpapi"], key_connection: own }] }];
  await renderSignedIn(fake, () => <UseStarter slug="lead-finder" />);
  await pasteKey(user, "k-good");
  await user.click(screen.getByRole("button", { name: "Save key" }));
  expect(await screen.findByRole("combobox", { name: /^Maps key/ })).toHaveTextContent("SerpApi");
  const [made] = fake.connections.connections;
  expect(made).toMatchObject({ kind: "serpapi", status: "ok" });
  expect(fake.requestsTo("/v1/connections", "POST")[0].body).toEqual({ name: "SerpApi", kind: "serpapi", secret: { api_key: "k-good" }, settings: {} });
  expect(fake.requestsTo(`/v1/connections/${made.id}`, "PATCH")).toHaveLength(0);
});

test("a key the service refuses is said at once and leaves no connection behind", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <UseStarter slug="lead-finder" />);
  await pasteKey(user, "wrong");
  // Enter saves the key; it does not send the template's form.
  await user.keyboard("{Enter}");
  expect(await screen.findByRole("alert")).toBeVisible();
  await waitFor(() => expect(fake.connections.connections).toHaveLength(0));
  expect(screen.getByLabelText(/^Maps key/)).toBeVisible();
  expect(fake.requestsTo(LEADS_USE, "POST")).toHaveLength(0);
});

test("with a key already saved, it is offered, and another can be added or not", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const settings = { repository: null, base_url: "https://public.maps.example", header_name: "x-api-key", imap_host: null, smtp_host: null, sender: null };
  fake.connections.plant({ name: "Team maps", kind: "http_api_key", settings });
  await renderSignedIn(fake, () => <UseStarter slug="lead-finder" />);
  await user.click(await screen.findByRole("button", { name: "Use another key" }, SLOW));
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  await user.click(screen.getByRole("combobox", { name: /^Maps key/ }));
  expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Team maps"]);
});

test("a template's form opened by the New agent modal has the name it was given (?name=)", async () => {
  window.history.pushState(null, "", "/templates/newsletter?name=Morning%20issue");
  await renderSignedIn(withAccount(), () => <UseStarter slug="newsletter" />);
  expect(await screen.findByRole("textbox", { name: /^Name/ }, SLOW)).toHaveValue("Morning issue");
});

test("a workflow template's card shows what it takes, does and gives; an agent template's card does not", async () => {
  await renderSignedIn(new FakeApi(), () => <Templates path="/templates" />);
  const newsletter = (await screen.findByRole("article", { name: "Newsletter" }, SLOW)) as HTMLElement;
  expect(within(newsletter).getByRole("img", { name: "Schedule, then Human approval, then Notice. Can ask for approval." })).toBeVisible();
  const leads = screen.getByRole("article", { name: "Lead finder" });
  expect(within(leads).getByRole("img", { name: "Manual start, then Agent, then Document." })).toBeVisible();
  // On a card that can be used, no header is a stop of the keyboard, not even one with a note.
  expect(within(leads).getByRole("img")).not.toHaveAttribute("tabindex");
  expect(within(newsletter).getByRole("img")).not.toHaveAttribute("tabindex");
  // Agent templates wait for a decision (morph plan Q5): their card is as it was.
  const agent = screen.getByRole("article", { name: "Answers from my documents" });
  expect(within(agent).queryByRole("img")).toBeNull();
  // It keeps the strip's space, empty and hidden from assistive technology, so its title lines up with the others.
  expect(agent.firstElementChild).toHaveAttribute("data-flow-space");
  expect(agent.firstElementChild).toHaveAttribute("aria-hidden", "true");
  expect(agent.firstElementChild).toBeEmptyDOMElement();
  // The card's own heading stays its name; the header moves while the card is hovered or holds the focus.
  expect(newsletter).toHaveClass(FLOW_HOST);
  expect(screen.getByRole("article", { name: "Answers from my documents" })).not.toHaveClass(FLOW_HOST);
});

test("a template the table does not know keeps its card unchanged", async () => {
  const fake = new FakeApi();
  fake.starters.items = [...fake.starters.items, { ...FAKE_NEWSLETTER, slug: "brand-new", title: { en: "Brand new", es: "Nuevo" } }];
  await renderSignedIn(fake, () => <Templates path="/templates" />);
  const card = (await screen.findByRole("article", { name: "Brand new" }, SLOW)) as HTMLElement;
  expect(within(card).queryByRole("img")).toBeNull();
  expect(card).not.toHaveClass(FLOW_HOST);
});

test("the fixed trios cover the six workflow templates the service ships, and the Spanish header follows", async () => {
  expect(Object.keys(TEMPLATE_TRIOS).sort()).toEqual(["competitor-watch", "lead-finder", "lead-research", "market-research", "newsletter", "website-to-csv"]);
  expect(trioOf("seo-check")).toBeNull();
  expect(trioOf("answers-from-documents")).toBeNull();
  expect(trioOf("toString")).toBeNull();
  await i18n.changeLanguage("es");
  await renderSignedIn(new FakeApi(), () => <Templates path="/templates" />);
  const card = (await screen.findByRole("article", { name: "Boletín" }, SLOW)) as HTMLElement;
  expect(within(card).getByRole("img", { name: "Horario, luego Aprobación humana, luego Aviso. Puede pedir aprobación." })).toBeVisible();
});

test("a template that can send without asking says, on its header, that it can ask for approval", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  // The same template without the switch: approval always, so no note.
  fake.starters.items = [{ ...FAKE_NEWSLETTER, fields: FAKE_NEWSLETTER.fields.filter((f) => f.name !== "auto_send") }];
  const { unmount } = await renderSignedIn(fake, () => <Templates path="/templates" />);
  const plain = (await screen.findByRole("article", { name: "Newsletter" }, SLOW)) as HTMLElement;
  expect(within(plain).getByRole("img", { name: "Schedule, then Human approval, then Notice." })).toBeVisible();
  unmount();
  await renderSignedIn(new FakeApi(), () => <Templates path="/templates" />);
  const card = (await screen.findByRole("article", { name: "Newsletter" }, SLOW)) as HTMLElement;
  expect(within(card).getByRole("img", { name: /Can ask for approval\.$/ })).toBeVisible();
  // The card's one control: its keyboard focus shows the whole sentence with the note.
  const open = within(card).getByRole("link", { name: "Newsletter" });
  for (let i = 0; i < 40 && document.activeElement !== open; i++) await user.tab();
  expect(open).toHaveFocus();
  expect((await screen.findAllByText(/Can ask for approval\./, {}, SLOW)).length).toBeGreaterThan(0);
});
