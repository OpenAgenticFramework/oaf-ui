// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agent page as a canvas** (slice C3a), over `FakeApi`: the diagram beside ONE right panel whose
 * head is the page header, the tabs each role gets, a node opening its field (or its details), Esc and
 * focus, the shortcuts, the address, the ribbon's flags and "View as list".
 */
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { sectionSummary } from "./AgentCanvasPage";
import type { AgentDiagramData } from "./agentDiagramModel";
import { allSaved, AUTOSAVE, fillIn, savedChange, openSection } from "./agentPageTest";

afterEach(() => window.history.pushState(null, "", "/"));

const FAST = { pollMs: 5, ...AUTOSAVE };
const tabNames = () => within(screen.getByRole("tablist", { name: "Agent views" })).getAllByRole("tab").map((tab) => tab.textContent);
const panel = () => screen.getByRole("region", { name: "Agent panel" });

test("a published agent opens on Chat beside its diagram, and the panel's head is the page header", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const heading = await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  expect(heading).toHaveAttribute("title", "Triage bot");
  expect(within(within(panel()).getByRole("banner")).getByText("Published v1")).toBeVisible();
  expect(tabNames()).toEqual(["Chat", "Edit", "Runs", "Versions"]);
  expect(screen.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");
  // Nothing to publish: no second row, no Publish.
  expect(screen.queryByRole("button", { name: "Publish" })).toBeNull();
  // The diagram: its four stages, and the agent's own parts.
  const diagram = screen.getByRole("region", { name: "Agent diagram" });
  for (const stage of ["Inputs", "Agent", "Capabilities", "Output"]) expect(within(diagram).getByRole("heading", { level: 2, name: new RegExp(`^${stage}`) })).toBeVisible();
  expect(within(diagram).getByRole("button", { name: /^Model/ })).toHaveTextContent("model-1");
});

test("a draft opens on Edit with its save state and Publish as the head's one primary, and saves on its own", async () => {
  const fake = new FakeApi();
  const draft = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={draft.id} {...FAST} />);
  await openSection(userEvent.setup(), "Configuration");
  await screen.findByRole("heading", { level: 1, name: "Open draft" });
  expect(screen.getByRole("tab", { name: "Edit" })).toHaveAttribute("aria-selected", "true");
  // Never published: no Run (nothing to run), Try beside Publish, and the line says what Try does.
  expect(screen.getByTestId("save-state")).toHaveTextContent("Not published. Try runs the draft.");
  const publish = await screen.findByRole("button", { name: "Publish" });
  expect(within(panel()).getByRole("banner")).toContainElement(publish);
  expect(within(within(panel()).getByRole("banner")).getByRole("button", { name: "Try the Open draft draft" })).toHaveTextContent(/^Try$/);
  expect(screen.queryByRole("button", { name: /^Run/ })).toBeNull();
  // No Edit, Save or Done: the fields take typing, and nothing is locked until the first change.
  for (const gone of ["Edit", "Save changes", "Done", "Test"]) expect(screen.queryByRole("button", { name: gone })).toBeNull();
  expect(screen.getByLabelText("Instructions")).not.toHaveAttribute("readonly");
  expect(fake.lockCalls.acquire).toBe(0);

  const user = userEvent.setup();
  await fillIn(user, screen.getByLabelText("Instructions"), "Answer briefly.");
  // The diagram follows what is on screen.
  expect(screen.getByRole("button", { name: /^Instructions/ })).toHaveTextContent("Answer briefly.");
  await allSaved();
  expect(screen.getByTestId("save-state")).toHaveTextContent("All changes saved");
  // The first change took the lock, once; the write named the revision it was read at.
  expect(fake.lockCalls.acquire).toBe(1);
  expect(savedChange(fake, draft.id)).toEqual({ prompt: "Answer briefly." });
  expect(fake.requestsTo(`/v1/agents/${draft.id}`, "PATCH").every((r) => r.headers.get("if-match"))).toBe(true);
  expect(screen.getByLabelText("Instructions")).toHaveValue("Answer briefly.");
});

test("a node opens Edit at its field, and Esc from that field closes the panel and goes back to the node", async () => {
  const fake = new FakeApi();
  const draft = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={draft.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Open draft" });
  const user = userEvent.setup();
  await user.click(screen.getByRole("tab", { name: "Runs" }));

  const instructions = screen.getByRole("button", { name: /^Instructions/ });
  await user.click(instructions);
  expect(screen.getByRole("tab", { name: "Edit" })).toHaveAttribute("aria-selected", "true");
  // The node's section is pushed in the panel (the Edit sections are a list, agent-detail-4).
  expect(screen.getByRole("region", { name: "Configuration" })).toBeVisible();
  await waitFor(() => expect(screen.getByLabelText("Instructions")).toHaveFocus());
  expect(instructions).toHaveAttribute("aria-current", "true");

  await user.keyboard("{Escape}");
  await waitFor(() => expect(panel()).toHaveAttribute("data-state", "closed"));
  await waitFor(() => expect(instructions).toHaveFocus());
  expect(instructions).not.toHaveAttribute("aria-current");
  // Closed, the ribbon reopens it and keeps what must not hide: not published, and no model.
  const ribbon = screen.getByRole("button", { name: "Edit (Not published yet) (No model chosen)" });
  expect(ribbon).toHaveAttribute("aria-expanded", "false");
  // The h1 stays for screen readers.
  expect(screen.getByRole("heading", { level: 1, name: "Open draft" })).toBeInTheDocument();
  await user.click(ribbon);
  await waitFor(() => expect(panel()).toHaveAttribute("data-state", "open"));
});

test("a viewer sees Chat and Runs only, and a node opens its read-only details", async () => {
  const fake = new FakeApi();
  fake.me.role = "viewer";
  const agent = fake.publishAgent({ name: "Triage bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  expect(tabNames()).toEqual(["Chat", "Runs"]);
  expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();

  const user = userEvent.setup();
  await user.click(screen.getByRole("tab", { name: "Runs" }));
  await user.click(screen.getByRole("button", { name: "Conversation" }));
  expect(screen.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");
  const details = await screen.findByTestId("node-details");
  expect(details).toHaveTextContent("Conversation");
  expect(within(details).getByRole("heading", { name: "About this part" })).toHaveFocus();
  await user.click(within(details).getByRole("button", { name: "Back to the conversation" }));
  expect(screen.queryByTestId("node-details")).toBeNull();
});

test("the address names the tab, and Alt+Shift+letter opens the panel on another", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  window.history.pushState(null, "", `/agents/${agent.id}?tab=runs`);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  expect(screen.getByRole("tab", { name: "Runs" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("tab", { name: "Versions" })).toHaveAttribute("aria-keyshortcuts", "Alt+Shift+V");

  act(() => void fireEvent.keyDown(document.body, { key: "V", code: "KeyV", altKey: true, shiftKey: true }));
  await waitFor(() => expect(screen.getByRole("tab", { name: "Versions" })).toHaveAttribute("aria-selected", "true"));
  expect(new URLSearchParams(window.location.search).get("tab")).toBe("versions");
});

test("View as list shows the same parts as four lists, saying the order first", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  const showAs = screen.getByRole("radiogroup", { name: "Show the agent as" });
  // The diagram first, at every width.
  expect(within(showAs).getByRole("radio", { name: "Diagram" })).toBeChecked();
  await userEvent.setup().click(within(showAs).getByRole("radio", { name: "View as list" }));
  const diagram = screen.getByRole("region", { name: "Agent diagram" });
  expect(within(diagram).getByText(/The flow goes in this order/)).toBeVisible();
  for (const stage of ["Inputs", "Agent", "Capabilities", "Output"]) expect(within(diagram).getByRole("region", { name: new RegExp(`^${stage}`) })).toBeVisible();
  expect(within(diagram).getByRole("button", { name: "Conversation" })).toBeVisible();
});

test("the diagram's sub-agents take name and picture from the agent directory; one the viewer cannot read is named in words, not by id", async () => {
  const fake = new FakeApi();
  const parent = fake.publishAgent({ name: "Coordinator" });
  // Readable but never published: its name and uploaded picture are in the directory only.
  const helper = fake.draftAgent("Draft helper");
  fake.plantAgentPicture(helper.id);
  const hidden = "agt_0123456789abcdef0123456789abcdef";
  parent.child_agents = [helper.id, hidden];
  await renderSignedIn(fake, () => <AgentProfile agentId={parent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Coordinator" });
  const diagram = screen.getByRole("region", { name: "Agent diagram" });
  const nodeOf = (id: string) => diagram.querySelector<HTMLElement>(`[data-node-id="cap-child-${id}"]`)!;

  await within(diagram).findByRole("button", { name: /^Draft helper/ }, { timeout: 8_000 });
  expect(within(nodeOf(helper.id)).getByTestId("agent-avatar-picture")).toBeInTheDocument();

  const unreadable = nodeOf(hidden);
  expect(within(unreadable).getByRole("button", { name: /^An agent you can't see/ })).toBeVisible();
  expect(unreadable).not.toHaveTextContent(hidden);
  expect(within(unreadable).getByTestId("agent-avatar")).toBeInTheDocument();
}, 20_000);

test("Edit's sections are one list with a summary each; a row pushes its section and Back returns to the row", async () => {
  const fake = new FakeApi();
  const draft = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={draft.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Open draft" });
  const user = userEvent.setup();
  const list = await screen.findByRole("list", { name: "Edit sections" });
  // No row of tabs that wraps (agent-detail-4): a list of buttons, each with its one-line summary.
  expect(screen.queryByRole("tablist", { name: "Edit sections" })).toBeNull();
  const config = within(list).getByRole("button", { name: "Configuration" });
  expect(config).toHaveAccessibleDescription("Name, description, instructions");
  expect(within(list).getByRole("button", { name: "Memory" })).toHaveAccessibleDescription(/memory/i);
  await user.click(within(list).getByRole("button", { name: "AI & Tools" }));
  const section = screen.getByRole("region", { name: "AI & Tools" });
  expect(within(section).getByRole("heading", { level: 2, name: "AI & Tools" })).toHaveFocus();
  // Pushed in the panel, never a modal.
  expect(screen.queryByRole("dialog")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Sections" }));
  expect(within(screen.getByRole("list", { name: "Edit sections" })).getByRole("button", { name: "AI & Tools" })).toHaveFocus();
});

test("each Edit section's summary is read from the diagram", () => {
  const t = (key: string, values?: Record<string, unknown>) => (values ? `${key}:${JSON.stringify(values)}` : key);
  const node = (id: string, title: string) => ({ id, title }) as AgentDiagramData["inputs"][number];
  const diagram = {
    inputs: [node("in-chat", "Conversation"), node("in-api", "From code")],
    agent: { facets: [{ id: "model", value: "lfm3:latest" }, { id: "memory", value: "No memory" }] },
    capabilities: [node("a", "web.fetch"), node("b", "email.send"), node("c", "Handbook")],
    outputs: [],
  } as unknown as AgentDiagramData;
  expect(sectionSummary("ai_tools", diagram, t)).toBe('lfm3:latest · web.fetch · email.send · agent_page.sections.more:{"count":1}');
  expect(sectionSummary("memory", diagram, t)).toBe("No memory");
  expect(sectionSummary("triggers_api", diagram, t)).toBe("Conversation · From code");
  expect(sectionSummary("triggers_api", { ...diagram, inputs: [] }, t)).toBe("agent_page.sections.triggers_none");
  expect(sectionSummary("configuration", diagram, t)).toBe("agent_page.sections.configuration");
  expect(sectionSummary("something_else", diagram, t)).toBeUndefined();
});

