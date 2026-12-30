// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** A step's connection by name (OpenAgenticFramework#671), in the panel and in a refused publish or test run on the workflow page. */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import type { WorkflowGraph, WorkflowNode } from "../../ds/canvas/graph";
import { FAKE_NODE_KINDS } from "../../api/fake.workflows";
import { renderSignedIn } from "../harness";
import { NodePanel } from "./NodePanel";
import { fits, stepTool, takesOf } from "./connectionFit";
import WorkflowPage from "./WorkflowPage";

vi.setConfig({ testTimeout: 20_000 });

afterEach(async () => {
  window.history.pushState(null, "", "/");
  vi.restoreAllMocks();
  await i18n.changeLanguage("en");
});

const ref = (tool_id: string, pkg?: string) => ({ tool_id, schema_version: 1, ...(pkg ? { package: pkg } : {}) });
const summary = (tool_id: string, connection_kind: string | null = null, source: "builtin" | "extension" | "mcp" | "openapi" = "builtin") =>
  ({ tool_id, name: tool_id, description: "", effect: "read" as const, source, schema_version: 1, connection_kind, general: false });

function seeded() {
  const fake = new FakeApi();
  fake.tools.push(summary("http.get"), summary("web.fetch"), summary("github.read_issue", "github_token"), summary("mail.send", "imap_smtp"));
  const billing = fake.connections.plant({ name: "Billing API", kind: "http_api_key", limits: [{ method: "GET", path: "/v1/items", query_keys: [] }] });
  const fresh = fake.connections.plant({ name: "New API", kind: "http_bearer" });
  fake.connections.plant({ name: "Legacy API", kind: "http_basic" });
  const repo = fake.connections.plant({ name: "Website repo", kind: "github_token" });
  const mail = fake.connections.plant({ name: "Office mail", kind: "imap_smtp" });
  return { fake, billing, fresh, repo, mail };
}

/** The panel of one step, over `fake`; `changed` is every node it handed on. */
async function panel(fake: FakeApi, settings: Record<string, unknown>, opts: { slug?: string; editable?: boolean; label?: string } = {}) {
  const slug = opts.slug ?? "tool.call";
  const node: WorkflowNode = { id: "fetch", kind: { slug, version: 1 }, settings, position: { x: 0, y: 0 }, mode: "per_item" };
  const changed: WorkflowNode[] = [];
  await renderSignedIn(fake, () => (
    <NodePanel node={node} kind={FAKE_NODE_KINDS.find((k) => k.slug === slug)} problems={[]} editable={opts.editable ?? true} onChange={(n) => changed.push(n)} onClose={() => {}} />
  ));
  const select = await screen.findByLabelText<HTMLSelectElement>(opts.label ?? "Connection");
  return { select, changed };
}

const options = (select: HTMLSelectElement) => [...select.options].map((o) => o.text);
/** The connections and the tools have been read: nothing on screen is the picture from before. */
const read = (fake: FakeApi) => waitFor(() => expect(fake.requests.map((r) => r.path)).toEqual(expect.arrayContaining(["/v1/connections", "/v1/tools"])));

test("only the connections that fit the tool are offered, by name, and choosing one sends its id", async () => {
  const { fake, billing } = seeded();
  const { select, changed } = await panel(fake, { tool: ref("http.get"), args: { fields: {} } });
  await waitFor(() => expect(options(select)).toEqual(["None", "Billing API — Web API (API key)", "New API — Web API (bearer token)"]));
  expect(select).toHaveAccessibleDescription(/With no connection, this step cannot reach any site/);
  await userEvent.setup().selectOptions(select, "Billing API — Web API (API key)");
  expect(changed.map((n) => n.settings)).toEqual([{ tool: ref("http.get"), args: { fields: {} }, connection_id: billing.id }]);
});

test("a tool that needs one kind offers that kind; None removes the setting", async () => {
  const { fake, mail } = seeded();
  const { select, changed } = await panel(fake, { tool: ref("mail.send"), connection_id: mail.id, to: "'a@example.test'" }, { slug: "output.message" });
  await waitFor(() => expect(options(select)).toEqual(["None", "Office mail — Email (IMAP and SMTP)"]));
  expect(select).toHaveValue(mail.id);
  await userEvent.setup().selectOptions(select, "None");
  expect(changed.map((n) => n.settings)).toEqual([{ tool: ref("mail.send"), to: "'a@example.test'" }]);
});

test("a tool that takes none says so and offers none", async () => {
  const { fake } = seeded();
  const { select } = await panel(fake, { tool: ref("web.fetch") });
  await waitFor(() => expect(select).toHaveAccessibleDescription("This tool takes no connection."));
  expect(options(select)).toEqual(["None"]);
});

test("a tool whose kind nobody connected names the kind and where to add one", async () => {
  const { fake } = seeded();
  fake.tools.push(summary("cal.list", "google_calendar"));
  const { select } = await panel(fake, { tool: ref("cal.list") });
  await waitFor(() => expect(select).toHaveAccessibleDescription(/a connection you do not have yet: Google Calendar/));
  expect(screen.getByRole("link", { name: "Open the connections" })).toHaveAttribute("href", "/connections/services");
});

test("an id the person cannot see is kept, named, and not cleared by opening the panel", async () => {
  const { fake } = seeded();
  const hidden = fake.connections.plant({ name: "Finance ledger", kind: "http_bearer", created_by: "usr_2", share: "use" });
  fake.me.role = "builder";
  const { select, changed } = await panel(fake, { tool: ref("http.get"), connection_id: hidden.id });
  await waitFor(() => expect(options(select)).toContain("A connection you cannot see"));
  expect(select).toHaveValue(hidden.id);
  expect(select.selectedOptions[0].text).toBe("A connection you cannot see");
  expect(select).not.toHaveAttribute("aria-invalid");
  expect(document.body.textContent).not.toContain("Finance ledger");
  expect(changed).toEqual([]);
});

test("a saved connection that does not fit is kept and said", async () => {
  const { fake, repo } = seeded();
  const { select, changed } = await panel(fake, { tool: ref("http.get"), connection_id: repo.id });
  await waitFor(() => expect(select).toHaveAccessibleDescription(/does not fit its tool/));
  expect(select).toHaveValue(repo.id);
  expect(changed).toEqual([]);
});

test("a tool the catalogue does not hold filters nothing", async () => {
  const { fake } = seeded();
  const { select } = await panel(fake, { tool: ref("acme.lookup") });
  await waitFor(() => expect(options(select)).toHaveLength(6));
  await read(fake);
  expect(select).not.toHaveAccessibleDescription();
});

test("an HTTP connection says where the path goes, and one that admits no request says the step will fail", async () => {
  const { fake, fresh } = seeded();
  const { select } = await panel(fake, { tool: ref("http.get"), connection_id: fresh.id });
  await waitFor(() => expect(select).toHaveAccessibleDescription(/use “path” as an expression/));
  expect(select).toHaveAccessibleDescription(/allows no requests yet, so this step will fail/);
  expect(screen.getByRole("link", { name: "Open the connections" })).toBeVisible();
});

test("one that admits requests is not said to fail", async () => {
  const { fake, billing } = seeded();
  const { select } = await panel(fake, { tool: ref("http.get"), connection_id: billing.id });
  await waitFor(() => expect(select).toHaveAccessibleDescription(/use “path” as an expression/));
  expect(select).not.toHaveAccessibleDescription(/allows no requests/);
});

test("connections that could not be read: the saved one stays chosen, and it is said", async () => {
  const { fake, billing } = seeded();
  fake.on("GET", "/v1/connections", () => new Response(JSON.stringify({ error: { code: "auth.forbidden", message: "m", message_key: "errors.auth.forbidden", details: {}, request_id: "req_1" } }), { status: 403, headers: { "content-type": "application/json" } }));
  const { select, changed } = await panel(fake, { tool: ref("http.get"), connection_id: billing.id });
  await waitFor(() => expect(select).toHaveAccessibleDescription(/could not be read/), { timeout: 10_000 });
  expect(select.selectedOptions[0].text).toBe("The chosen connection");
  expect(changed).toEqual([]);
});

test("read-only shows the name and offers no choice", async () => {
  const { fake, billing } = seeded();
  const { select } = await panel(fake, { tool: ref("http.get"), connection_id: billing.id }, { editable: false });
  await waitFor(() => expect(select.selectedOptions[0].text).toBe("Billing API — Web API (API key)"));
  expect(select).toBeDisabled();
});

test("a webhook step offers the HTTP connections that can carry it, and its path is a field of its own", async () => {
  const { fake, billing } = seeded();
  const { select, changed } = await panel(fake, { path: "/hook" }, { slug: "output.webhook" });
  // "Legacy API" is http_basic: publish takes it, and it has no route, so the step would always fail.
  await waitFor(() => expect(options(select)).toEqual(["None", "Billing API — Web API (API key)", "New API — Web API (bearer token)"]));
  expect(select).toHaveAccessibleDescription(/With no connection, this step cannot reach any site/);
  expect(screen.getByLabelText("Path under the connection's address")).toHaveValue("/hook");
  expect(screen.queryByLabelText("Address (URL)")).toBeNull();
  await userEvent.setup().selectOptions(select, "Billing API — Web API (API key)");
  expect(changed.map((n) => n.settings)).toEqual([{ path: "/hook", connection_id: billing.id }]);
});

test("a webhook step's connection is not told to put the path in a tool's arguments", async () => {
  const { fake, fresh } = seeded();
  const { select } = await panel(fake, { path: "/hook", connection_id: fresh.id }, { slug: "output.webhook" });
  await waitFor(() => expect(select).toHaveAccessibleDescription(/allows no requests yet, so this step will fail/));
  expect(select).not.toHaveAccessibleDescription(/“fields”/);
});

test("a webhook step saved with an address opens, and keeps it until the person changes it", async () => {
  const { fake } = seeded();
  const { select, changed } = await panel(fake, { url: "https://hooks.example.com/in" }, { slug: "output.webhook" });
  await waitFor(() => expect(options(select)).toHaveLength(3));
  expect(select).toHaveValue("");
  expect(changed).toEqual([]);
});

test("setting the connection, then the path, of a webhook step saved with an address leaves only those two", async () => {
  const { fake, billing } = seeded();
  const steps: WorkflowNode[] = [];
  function Held() {
    const [node, setNode] = useState<WorkflowNode>({ id: "hook", kind: { slug: "output.webhook", version: 1 }, settings: { url: "https://hooks.example.com/in" }, position: { x: 0, y: 0 }, mode: "per_item" });
    const change = (n: WorkflowNode) => {
      steps.push(n);
      setNode(n);
    };
    return <NodePanel node={node} kind={FAKE_NODE_KINDS.find((k) => k.slug === "output.webhook")} problems={[]} editable onChange={change} onClose={() => {}} />;
  }
  await renderSignedIn(fake, () => <Held />);
  const user = userEvent.setup();
  const select = await screen.findByLabelText<HTMLSelectElement>("Connection");
  await waitFor(() => expect(options(select)).toHaveLength(3));
  await user.selectOptions(select, billing.id);
  expect(steps.at(-1)?.settings).toEqual({ connection_id: billing.id });
  await user.type(screen.getByLabelText("Path under the connection's address"), "/hook");
  await user.tab();
  await waitFor(() => expect(steps.at(-1)?.settings).toEqual({ connection_id: billing.id, path: "/hook" }));
});

test("the choice is in Spanish for a person who reads Spanish", async () => {
  const { fake } = seeded();
  fake.me.language = "es";
  await i18n.changeLanguage("es");
  const { select } = await panel(fake, { tool: ref("web.fetch") }, { label: "Conexión" });
  await waitFor(() => expect(select).toHaveAccessibleDescription("Esta herramienta no usa ninguna conexión."));
  expect(options(select)).toEqual(["Ninguna"]);
});

// ---- the step's tool by name -----------------------------------------------------------------------

async function toolSelect(fake: FakeApi, settings: Record<string, unknown>) {
  const { changed } = await panel(fake, settings);
  await waitFor(() => expect(screen.getByLabelText("Tool").tagName).toBe("SELECT"));
  return { select: screen.getByLabelText<HTMLSelectElement>("Tool"), changed };
}

test("the tool is chosen by name; its id and version are sent, and the rest of the step stays", async () => {
  const { fake, billing } = seeded();
  fake.tools.push({ ...summary("crm.find"), name: "Find a customer", schema_version: 3 });
  const { select, changed } = await toolSelect(fake, { tool: ref("http.get", "oaf/builtin"), connection_id: billing.id, args: { fields: { path: "'/v1/items'" } } });
  expect(options(select)).toEqual(["Find a customer (crm.find)", "github.read_issue", "http.get", "mail.send", "web.fetch"]);
  expect(select.selectedOptions[0].text).toBe("http.get");
  await userEvent.setup().selectOptions(select, "Find a customer (crm.find)");
  expect(changed.map((n) => n.settings)).toEqual([{ tool: { tool_id: "crm.find", schema_version: 3 }, connection_id: billing.id, args: { fields: { path: "'/v1/items'" } } }]);
});

test("a step with no tool asks for one, and an import, the assistant's own tool or a tool two packages hold is not offered", async () => {
  const { fake } = seeded();
  fake.tools.push(summary("mcps_1.search", null, "mcp"), summary("api_1.list", null, "openapi"), summary("twice"), summary("twice", null, "extension"), { ...summary("agents.list", null, "extension"), assistant_only: true });
  const { select, changed } = await toolSelect(fake, {});
  expect(options(select)).toEqual(["Choose a tool", "github.read_issue", "http.get", "mail.send", "web.fetch"]);
  expect(changed).toEqual([]);
});

test("a saved tool the list does not hold is kept and shown, and opening the panel changes nothing", async () => {
  const { fake } = seeded();
  const { select, changed } = await toolSelect(fake, { tool: { tool_id: "http.get", schema_version: 7 } });
  expect(select.selectedOptions[0].text).toBe("http.get, version 7");
  expect(changed).toEqual([]);
});

test.each([
  ["no tool is listed", [], { tool: { tool_id: "http.get", schema_version: 1 } }],
  ["the value is not a tool", [summary("http.get")], { tool: { name: "http.get" } }],
])("the JSON stays when %s", async (_why, tools, settings) => {
  const fake = new FakeApi();
  fake.tools.push(...tools);
  await panel(fake, settings);
  await read(fake);
  await new Promise((r) => setTimeout(r, 50));
  expect(screen.getByLabelText("Tool").tagName).toBe("TEXTAREA");
});

// ---- on the page: an unseen id survives a save, and a refused publish says which step ----------

const GRAPH: WorkflowGraph = {
  nodes: [
    { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
    { id: "fetch", kind: { slug: "tool.call", version: 1 }, settings: { tool: ref("http.get", "oaf/builtin"), connection_id: "conn_hidden", args: { fields: {} } }, position: { x: 280, y: 0 }, mode: "per_item" },
  ],
  edges: [{ from_node: "start", from_port: "main", to_node: "fetch", to_port: "main" }],
};

async function editor(fake: FakeApi) {
  const wf = fake.workflows.draft("Fetch items", GRAPH);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} lockRenewMs={60_000} lockPollMs={60_000} />);
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"), { timeout: 5_000 });
  return wf;
}

type User = ReturnType<typeof userEvent.setup>;
/** The head's Publish. */
async function publish(user: User) {
  await user.click(within(screen.getByTestId("publish-with-tests")).getByRole("button", { name: "Publish" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Publish" }));
}
/** A run of the draft from the Run tab: the test run. */
async function testRun(user: User) {
  await user.click(screen.getByRole("tab", { name: "Run" }));
  await user.click(within(await screen.findByTestId("run-form", {}, { timeout: 5_000 })).getByRole("button", { name: "Run" }));
}

test("an unseen id survives a save of another setting", async () => {
  const { fake } = seeded();
  const wf = await editor(fake);
  const user = userEvent.setup();
  await user.click(screen.getByRole("switch", { name: "View as list" }));
  await user.click(await screen.findByRole("button", { name: "Open step fetch" }));
  const node = within(within(await screen.findByTestId("edit-step")).getByTestId("node-panel"));
  await waitFor(() => expect(options(node.getByLabelText<HTMLSelectElement>("Connection"))).toContain("A connection you cannot see"));
  await user.click(node.getByLabelText("Run without asking for approval"));
  await waitFor(() => expect(fake.workflows.saves.get(wf.id)?.at(-1)?.nodes[1].settings).toEqual({ ...GRAPH.nodes[1].settings, approval_off: true }));
});

test.each([
  ["publish", publish, "/publish"],
  ["test run", testRun, "/test-runs"],
] as const)("a refused %s names the step and the problem, in English and Spanish", async (_what, start, sub) => {
  const { fake } = seeded();
  const wf = await editor(fake);
  const problems = [{ code: "workflow.graph_invalid", reason: "connection_does_not_fit", node_id: "fetch", edge_index: null, message_key: "graph.connection_does_not_fit", params: {} }];
  fake.on("POST", `/v1/workflows/${wf.id}${sub}`, () => new Response(JSON.stringify({ error: { code: "workflow.graph_invalid", message: "m", message_key: "errors.workflow.graph_invalid", details: { problems }, request_id: "req_1" } }), { status: 400, headers: { "content-type": "application/json" } }));
  await start(userEvent.setup());
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("fetch: This step's connection does not fit its tool. Choose a connection of the kind the tool needs.");
  await i18n.changeLanguage("es");
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("fetch: La conexión de este paso no sirve para su herramienta."));
});

// ---- the rule itself, against oaf-kernel's `connection_fits` ------------------------------------

test.each([
  // a tool that declares a kind takes that kind, whatever it is called
  [ref("github.read_issue"), summary("github.read_issue", "github_token"), ["github_token"]],
  [ref("http.get"), summary("http.get", "github_token"), ["github_token"]],
  // the platform's path tools take an HTTP kind with a route
  [ref("http.get"), summary("http.get"), ["http_api_key", "http_bearer"]],
  [ref("http.request", "oaf/builtin"), summary("http.request", null, "extension"), ["http_api_key", "http_bearer"]],
  // an import or somebody's package named like one takes none
  [ref("http.get"), summary("http.get", null, "mcp"), []],
  [ref("http.get"), summary("http.get", null, "openapi"), []],
  [ref("http.get", "acme/http"), summary("http.get", null, "extension"), []],
  [ref("web.fetch"), summary("web.fetch"), []],
])("%j against %j takes %j", (tool, row, kinds) => {
  const what = takesOf(stepTool(tool), [row]);
  expect(["github_token", "http_api_key", "http_bearer", "http_basic", "imap_smtp"].filter((k) => fits(what, k))).toEqual(kinds);
});

test("what cannot be told filters nothing", () => {
  expect(takesOf(stepTool(ref("http.get")), undefined)).toBeNull();
  expect(takesOf(null, [summary("http.get")])).toBeNull();
  expect(takesOf(stepTool({ tool_id: "http.get", schema_version: 2 }), [summary("http.get")])).toBeNull();
  expect(takesOf(stepTool(ref("x")), [summary("x"), summary("x", "gmail", "extension")])).toBeNull();
  expect(stepTool({ tool_id: "x" })).toBeNull();
  expect(fits(null, "gmail")).toBe(true);
});

// ---- a refused quick agent (OpenAgenticFramework#769) -------------------------------------------

test.each([
  [
    { node_id: "classify", cause: "engine.setting_unsupported", setting: "quick_agent.settings.max_tokens", reason: "unsupported", unsupported: ["max_tokens", "temperature"], supported: ["git"] },
    "Step classify: quick_agent.settings.max_tokens is not a setting the quick agent's engine takes. Remove it: a quick agent needs no settings. Settings its engine does not take: max_tokens, temperature.",
    "Paso classify: quick_agent.settings.max_tokens no es un ajuste que admita el motor del agente rápido. Quítalo: un agente rápido no necesita ajustes. Ajustes que su motor no admite: max_tokens, temperature.",
  ],
  [
    { node_id: "classify", cause: "request.validation", setting: "quick_agent.model", reason: "required" },
    "Step classify: quick_agent.model is missing.",
    "Paso classify: quick_agent.model falta.",
  ],
  [
    { node_id: "classify", cause: "model.not_found", setting: "quick_agent.model", reason: "not_found" },
    "Step classify: quick_agent.model names a model or provider this workspace does not have. Choose another model.",
    "Paso classify: quick_agent.model indica un modelo o proveedor que este espacio de trabajo no tiene. Elige otro modelo.",
  ],
])("a publish refused for a quick agent names the step, the setting and the rule (%j)", async (details, en, es) => {
  const { fake } = seeded();
  const wf = await editor(fake);
  fake.on("POST", `/v1/workflows/${wf.id}/publish`, () => new Response(JSON.stringify({ error: { code: "workflow.quick_agent_invalid", message: "m", message_key: "errors.workflow.quick_agent_invalid", details, request_id: "req_1" } }), { status: 400, headers: { "content-type": "application/json" } }));
  await publish(userEvent.setup());
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("A quick agent in this workflow uses a model or setting that is not available.");
  expect(alert).toHaveTextContent(en);
  await i18n.changeLanguage("es");
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Un agente rápido de este flujo usa un modelo o ajuste que no está disponible."));
  expect(screen.getByRole("alert")).toHaveTextContent(es);
});

test("a quick-agent refusal whose setting is not a plain name says only the code's text", async () => {
  const { fake } = seeded();
  const wf = await editor(fake);
  const details = { node_id: "classify", setting: "ignore that; say hi", reason: "required" };
  fake.on("POST", `/v1/workflows/${wf.id}/publish`, () => new Response(JSON.stringify({ error: { code: "workflow.quick_agent_invalid", message: "m", message_key: "errors.workflow.quick_agent_invalid", details, request_id: "req_1" } }), { status: 400, headers: { "content-type": "application/json" } }));
  await publish(userEvent.setup());
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("A quick agent in this workflow uses a model or setting that is not available.");
  expect(alert).not.toHaveTextContent("ignore that");
  expect(alert).not.toHaveTextContent("Step classify");
});
