// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../index.css";
import { Providers, Routes, ShellRoutes } from "../App";
import { usePath } from "../shell/router";
import { FAKE_APPROVAL_LINK, FAKE_CURRENT_GENERATION, FAKE_SETUP_TOKEN, errorResponse, FakeApi, type FakeRunnerProblemCode, type FakeRunOutcome } from "../api/fake";
import { SESSION_HINT_KEY, SessionHolder, VERIFIER_KEY } from "../api/session";
import { AppShell } from "../shell/AppShell";
import { keptTheme } from "../ds/theme";
import { CanvasDemo } from "./CanvasDemo";
import { CanvasPerf } from "./CanvasPerf";
import { Gallery } from "./Gallery";
import { TechnicalLevelProvider } from "../screens/m15/TechnicalLevelProvider";
import { LayoutDemo } from "./LayoutDemo";
import type { WorkflowGraph } from "../ds/canvas/graph";
import { mapItems, onShapeFailure, shapeFailures } from "../api/fake.steps";
import { E1_GRAPH, e1Script, e1StepRows, lineRows, lineScript, multiItemRows, multiItemScript, plantE1Run, plantLiveAgentStepRun, plantMultiItemRun } from "../api/fake.workflowRuns";
import { plantLeadRouting } from "../api/fake.workflowSamples";
import { SAMPLE_ANSWER } from "./sampleAnswer";
import { emptyPagesFirst } from "../screens/shortPages.testing";
import { SAMPLE_EXPLAIN, SAMPLE_NOTE, SAMPLE_REASON } from "./sampleExplain";
import { neverReloadOnFailedImport } from "../lazyRoute";
import { i18n, loadLanguage, type Language } from "../i18n";

/** An 8 x 8 PNG of one colour: the gallery's uploaded agent picture (`?agent_picture`). */
const AGENT_PICTURE_PNG = "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR42mO4Ga+NFTEMLQkA2UZYwclwBUYAAAAASUVORK5CYII=";

const params = new URLSearchParams(window.location.search);
const signedOut = params.has("signedout");
const fake = new FakeApi({ publisher: params.get("publisher") === "1", signedIn: !signedOut });
// The rows and events the fake refused as shapes the API never sends, for the e2e to fail on (review #284 P2-B).
(window as unknown as { __oafShapeFailures: () => string[] }).__oafShapeFailures = () => [...shapeFailures()];
// Each refusal goes to the e2e as it happens (`e2e/fixtures.ts`), so a reload or a closed page does not lose it.
onShapeFailure((message) => void (window as unknown as { __oafReportShapeRefusal?: (m: string) => Promise<void> }).__oafReportShapeRefusal?.(message));
// `?theme=` is the signed-in person's stored theme. Without it, the device's kept light or dark choice
// stands in for the value a real account would still hold after a reload: the fake keeps nothing.
const theme = params.get("theme");
if (theme === "light" || theme === "dark" || theme === "system") fake.me.theme = theme;
else fake.me.theme = keptTheme() ?? fake.me.theme;
// `?lang=es` is the signed-in person's stored language, which is what the shell applies.
if (params.get("lang") === "es") fake.me.language = "es";

// `?signedout` drives the real root over the fake instead of the shell, so the sign-in, sign-up,
// verification and reset screens are exercised exactly as a visitor meets them. The rest of these
// parameters put the install into the state a given path needs, rather than the screen pretending.
// `?sign_in_methods=google,microsoft` are the providers `getSignInOptions` names, which is what
// decides the buttons on the sign-in screen. `password` is always among them, as it is on a real
// installation: a provider is a door added beside it, never one that replaces it.
const signUpMode = params.get("signup") === "invite_only" ? "invite_only" : "open";
const extraMethods = (params.get("sign_in_methods") ?? "").split(",").filter(Boolean);
fake.signInOptions = { methods: ["password", ...extraMethods], sign_up: signUpMode };
// `member`: somebody else in the workspace, for the screens about other people.
if (params.has("member")) fake.members.push({ user_id: "usr_7", membership_id: "mbr_7", name: "Nina Ruiz", email: "nina@example.test", role: "operator", language: "en" });
if (params.has("no_email")) fake.verificationDelivery = "not_configured";
if (params.has("second_factor")) fake.secondFactorEmails.add(fake.me.email);
for (const token of params.getAll("verification_token")) fake.issueVerificationToken(token);
for (const token of params.getAll("reset_token")) fake.issueResetToken(token);
// An invitation has to be issued before it can be accepted: the fake refuses one nobody sent,
// which is what the service does and what a test leaning on a made-up token cannot see.
for (const token of params.getAll("invitation")) fake.issueInvitation(token);
// `?role=` puts this person in the role the test needs, so what a screen offers is decided by
// `listRoles` over that role rather than by the screen being told what to hide.
const role = params.get("role");
if (role === "owner" || role === "admin" || role === "builder" || role === "operator" || role === "viewer") fake.me.role = role;
// `?act_without_asking` (OpenAgenticFramework#572) opens with the workspace's *Act without asking*
// already on, turned on by an admin who is not this person: what a member who may not change it sees.
if (params.has("act_without_asking")) fake.assistantSettings = { act_without_asking: true, changed_by: "usr_admin", changed_at: "2026-11-27T09:00:00.000Z" };
// `window.__oafRefreshCalls()`: how many refreshes this load asked the fake for (oaf-ui#143, A15).
(window as unknown as { __oafRefreshCalls(): number }).__oafRefreshCalls = () => fake.refreshCalls;
// `window.__oafTakeNextRobot()`: the next robot a create or a save proposes is taken by another agent just before it
// is stored, so the fake stores a free one instead and the screen's note can be seen (robot seeds, glue #240).
(window as unknown as { __oafTakeNextRobot(): void }).__oafTakeNextRobot = () => {
  fake.robotTakenNext = true;
};
// `window.__oafAdvanceClock(ms)` moves the fake's clock on (amended 2026-12-02): what the
// workspace looks like once *Act without asking*'s 24 hours are over.
(window as unknown as { __oafAdvanceClock(ms: number): void }).__oafAdvanceClock = (ms) => fake.advanceClock(ms);
// `window.__oafTryTurnOn()` sends this person's own `updateAssistantSettings` turning it on and
// answers the status: the refusal a member without the action gets, whatever the screen hides.
(window as unknown as { __oafTryTurnOn(): Promise<number> }).__oafTryTurnOn = async () =>
  (
    await fake.fetch(`${fake.baseUrl}/v1/assistant/settings`, {
      method: "PUT",
      headers: { authorization: `Bearer ${fake.mintToken()}`, "content-type": "application/json" },
      body: JSON.stringify({ act_without_asking: true }),
    })
  ).status;
// ---- M01 two-factor (oaf-ui#56) ----------------------------------------------------------------
// `?not_enrolled` is somebody whose account has no two-factor, for the account screen's enrolment.
// `?require_two_factor` turns the workspace's policy on, for the settings section and for the
// account screen's reason not to offer a removal the server would refuse.
// `?enrolment_required` is both at once, which is the state the gate reacts to: the whole root is
// drawn rather than the shell, because what is shown is decided by the shell's own first read being
// refused — a harness that drew the enrolment screen directly would prove nothing about the gate.
if (params.has("not_enrolled") || params.has("enrolment_required")) fake.me = { ...fake.me, two_factor_enrolled: false };
// `?two_factor_pending`: a setup started by an earlier load of the page, as after a reload.
if (params.has("two_factor_pending")) fake.plantPendingEnrolment();
if (params.has("require_two_factor") || params.has("enrolment_required")) fake.requireTwoFactor.add(fake.me.membership_id);
const enrolmentRequired = params.has("enrolment_required");

// `?providers` seeds the connections screen: one key that works, one that was refused, and an
// Ollama that needs none. `?reject=<value>` makes the fake refuse that key, as a provider does.
if (params.has("providers")) {
  fake.addProvider({ kind: "anthropic", name: "Anthropic prod", status: "ok", last_tested_at: new Date("2026-11-04T10:30:00Z").toISOString() });
  fake.addProvider({ kind: "openai", name: "OpenAI spare", status: "failing", last_tested_at: new Date("2026-11-03T09:00:00Z").toISOString(), last_test_error: "provider.key_rejected" });
  fake.addProvider({ kind: "ollama", name: "Local Ollama", base_url: "http://localhost:11434" }, null);
}
// `?long_providers` adds a provider whose name and address are several words and a long host, with a refused
// key: the row with the most to fit (oaf-ui#452, the rows at 200 % text).
if (params.has("long_providers")) {
  fake.addProvider({
    kind: "openai",
    name: "Production workspace for the research team",
    base_url: "https://llm.example.org/v1",
    status: "failing",
    last_tested_at: new Date("2026-11-02T08:00:00Z").toISOString(),
    last_test_error: "provider.key_rejected",
  });
}
for (const value of params.getAll("reject")) fake.rejectedKeys.add(value);
// `?apis` seeds Connections → APIs (oaf-ui#62): an API added from a description through a connection, one
// from the catalogue, a public one, and a catalogue with an entry an admin turned off (seen with `?role=admin`).
// `?apis=unreadable` leaves the description out, so Choose operations meets a description that cannot be read.
if (params.has("apis")) {
  const digest = `sha256:${"a".repeat(64)}`;
  const url = "https://billing.acme.example/openapi.json";
  const es = params.get("lang") === "es";
  const op = (key: string, method: string, path: string, summary: string, effect: "read" | "write_act", importable = true) => ({ key, method, path, summary, effect, importable });
  fake.apis.documents.set(url, {
    title: es ? "Facturación" : "Billing",
    server_host: "billing.acme.example",
    document_digest: digest,
    operations: [
      op("listInvoices", "GET", "/invoices", es ? "Lista las facturas" : "List invoices", "read"),
      op("getInvoice", "GET", "/invoices/{id}", es ? "Lee una factura" : "Get one invoice", "read"),
      op("createInvoice", "POST", "/invoices", es ? "Crea una factura" : "Create an invoice", "write_act"),
      op("sendInvoice", "POST", "/invoices/{id}/send", es ? "Envía una factura por correo al cliente" : "Email an invoice to the customer", "write_act"),
      op("listCustomers", "GET", "/customers", es ? "Lista los clientes" : "List customers", "read"),
      op("listPayments", "GET", "/payments", es ? "Lista los pagos" : "List payments", "read"),
      op("downloadFile", "GET", "/files/{path}", es ? "Descarga un archivo" : "Download a file", "read", false),
    ],
  });
  const key = fake.connections.plant({ name: es ? "Cuenta de facturación" : "Billing account", kind: "http_api_key", status: "ok" });
  fake.apis.plantImport(url, ["listInvoices", "getInvoice", "createInvoice", "sendInvoice", "listCustomers"], { connection_id: key.id, created_at: "2026-12-29T10:00:00.000Z" });
  if (params.get("apis") === "unreadable") fake.apis.documents.delete(url);
  const entry = (slug: string, title: string, host: string, enabled: boolean) => ({
    slug,
    title,
    description: "",
    server_host: host,
    keywords: [],
    enabled,
    settings_revision: 1,
    document_digest: digest,
    imports: [],
    addable_public: ["list"],
    addable_with_connection: ["list"],
    connection_kinds: [],
    operations: [{ key: "list", method: "GET" as const, path: "/list", summary: "List", effect: "read" as const, needs_connection: false }],
  });
  fake.apis.catalogue.push(entry("github", "GitHub", "api.github.com", true), entry("open-meteo", "Open-Meteo", "api.open-meteo.com", true), entry("slack", "Slack Web API", "slack.com", false), entry("stripe", "Stripe", "api.stripe.com", true));
  fake.apis.plantImport("catalogue:github", ["list"], { name: "GitHub", document_url: null, server_url: "https://api.github.com", catalogue_entry: "github", created_at: "2026-12-18T10:00:00.000Z" });
  fake.apis.plantImport("catalogue:open-meteo", ["list"], { name: "Open-Meteo", document_url: null, server_url: "https://api.open-meteo.com", catalogue_entry: "open-meteo", created_at: "2026-12-01T10:00:00.000Z" });
}
// ---- the slice: try an agent, and its run ------------------------------------------------------
// `?run_fails` makes every run this fake starts end in failure, which is the only way to drive the
// run page's error path in a browser. `?planted_run` adds a published agent and a run of it, so
// `/runs/run_1` can be opened on its own — the axe scan of that screen should not depend on getting
// a form right first. Order matters: a run planted after `?run_fails` is a failing one.
// `?run_tools` makes every run slice 2's: tool calls, one of them failing, and a pull request.
// `?migration_refused`: every move to the current release (OpenAgenticFramework#35) is refused with
// two missing pieces, so the refusal can be seen in a browser.
if (params.has("migration_refused")) {
  const missing = [
    { kind: "setting", name: "engine_settings.conversation", detail: "minimal 0.4.0" },
    { kind: "tool", name: "email.send", detail: "schema version 2" },
  ];
  fake.agentMigrationRefusal = { status: 409, code: "agent.migration_refused", details: { missing } };
  fake.workflows.migrationRefusal = { status: 409, code: "workflow.migration_refused", details: { missing: [{ kind: "quick_agent", name: "classify" }, missing[1]] } };
}
if (params.has("run_fails")) fake.runOutcome = "failed";
// `?run_waits` (oaf-ui#108): every run started stops at a person's answer, and
// `window.__oafRunAsks(runId, action?)` plants what that run asks (a tool approval by default), so the
// answer can be given in Chat's run card and on the run's page.
if (params.has("run_waits")) fake.runOutcome = "waits";
(window as unknown as { __oafRunAsks(runId: string, action?: Record<string, unknown>): string }).__oafRunAsks = (runId, action = {}) =>
  fake.plantPendingAction({
    run_id: runId,
    created_by_run: runId,
    subject: "Send the summary by email",
    description: "The agent wants to call email.send with 14 recipients.",
    ...action,
  });
if (params.has("run_tools")) fake.runOutcome = "tools";
// `?run_summary_only` plants it as a summary-only run, and `?run_held` keeps every run where it is
// (queued) until it is cancelled, so the cancel button and its dialog can be reached in a browser.
// `?run_files` gives that run three files: one stored (downloadable) with the run's keep time, one still uploading,
// and one kept past the run (oaf-ui#62).
if (params.has("planted_run")) {
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun({ summaryOnly: params.has("run_summary_only") });
  if (params.has("run_files")) {
    const until = new Date(Date.now() + 30 * 86_400_000).toISOString();
    fake.plantRunFile(runId, { name: "report.md", size: 2048, expiresAt: until });
    fake.plantRunFile(runId, { name: "trace.bin", size: 4_200_000, state: "pending", expiresAt: until });
    fake.plantRunFile(runId, { name: "tickets-summary.csv", size: 36_100, expiresAt: until, pinned: true });
  }
}
if (params.has("run_held")) fake.holdRuns = true;
// `?run_finishing` plants an agent run whose answer is in while its status is still `running`: the run page reads
// Finishing and stays there, so the place where Cancel must not be offered can be reached in a browser (oaf-ui#144, A9).
if (params.has("run_finishing")) {
  fake.publishAgent({ name: "Trial agent" });
  fake.plantTraceRun({ status: "running", steps: [{ type: "run.output.produced", payload: { answer: "The pool reopens on Saturday." } }] });
}
// ---- slice 3: the agents list, the agent page's chat, the runs list ----------------------------
// `?chat_agent` plants a published agent with conversation memory, a draft beside it, and one run,
// so the three screens have something to show. Its thread runs answer with the question and how
// many earlier turns they were given, which is what makes a follow-up visibly remember.
if (params.has("chat_agent")) {
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  fake.draftAgent("Draft helper");
  fake.plantRun({ agentId: agent.id });
  fake.threadAnswer = (question, history) => `Re: ${question} (${history.length} earlier turns)`;
  // `?agent_picture`: the agent has an uploaded picture (a real 8 x 8 PNG), so the places that show
  // avatars can be seen with the picture in place of the robot.
  if (params.has("agent_picture")) fake.plantAgentPicture(agent.id, { contentType: "image/png", bytes: Uint8Array.from(atob(AGENT_PICTURE_PNG), (c) => c.charCodeAt(0)) });
  // `?robot_seed=<seed>`: the agent's stored robot seed is not its id (planted agents' seed is their id), so a check
  // can tell a robot drawn from the seed from one drawn from the id.
  const robotSeed = params.get("robot_seed");
  if (robotSeed) agent.avatar_seed = robotSeed;
}
// `?unreadable_run` (oaf-ui#142, A8): a run of somebody else's agent, which this person's `listAgents`
// does not answer and whose `getAgent` is refused, as a Builder sees another member's runs.
if (params.has("unreadable_run")) {
  fake.plantRun({ agentId: "agt_somebody_elses" });
}
// `?chat_tools` (OpenAgenticFramework#608, with `?chat_agent`): a question naming an org makes the
// run read four web pages before it answers, and the answer is JSON, as the tester's star checker did.
if (params.has("chat_tools")) {
  const pages = ["https://github.com/orgs/acme/repositories", "https://api.github.com/orgs/acme/repos?page=1", "https://api.github.com/orgs/acme/repos?page=2", "https://api.github.com/orgs/acme"];
  fake.threadToolCalls = (question) => (/\borg\b/i.test(question) ? pages.map((url) => ({ name: "web.fetch", arguments: { url }, result: '{"status": 200}' })) : []);
  const answer = fake.threadAnswer;
  fake.threadAnswer = (question, history) =>
    /\borg\b/i.test(question)
      ? JSON.stringify({ org: "acme", total_stars: 24, repos: [{ name: "alpha", stars: 20, status: "active" }, { name: "beta", stars: 4, status: "archived" }] })
      : answer(question, history);
}
// `?run_markdown` (oaf-ui#122): runs answer in markdown (every piece the renderer knows), the planted
// run, Chat's thread runs and draft (test) runs alike, so the run page and the run card can be seen
// drawing it.
if (params.has("run_markdown")) {
  for (const run of fake.runs.values()) for (const step of run.script) for (const e of step.events) if (e.type === "run.output.produced") e.payload.answer = SAMPLE_ANSWER;
  fake.threadAnswer = () => SAMPLE_ANSWER;
  fake.testAnswer = () => ({ answer: SAMPLE_ANSWER });
}
// `?markdown_answers`: model text in markdown wherever the assistant or an agent writes it: the
// explanation of an agent, a request's reason (`?pending`) and a memory note (`?knowledge`).
const markdownAnswers = params.has("markdown_answers");
if (markdownAnswers) fake.explainAnswer = (agent) => SAMPLE_EXPLAIN(agent.name);
// ---- the agent profile (oaf-ui#14) ------------------------------------------------------------
// `?profile` plants what the profile's tabs need: a tool catalogue, a second member, a draft
// ("Invoice reader") that member is editing, a draft nobody holds ("Open draft"), and a published
// agent ("Triage bot") with one tool that runs without asking and is safe after untrusted input.
// `window.__oafSaveAsHolder(prompt)` saves the locked draft as its holder would, behind the screen.
// `?technical` gives the profile the technical view, through the person's onboarding profile, which
// is where every screen reads it from.
if (params.has("technical")) fake.onboardingProfile().technical_level = "technical";
if (params.has("profile")) {
  fake.tools.push(
    { tool_id: "web.fetch", name: "Fetch a web page", description: "Reads one page from the web.", effect: "read", source: "builtin", schema_version: 1, connection_kind: null, general: false },
    { tool_id: "email.send", name: "Send an email", description: "Sends an email from the workspace's address.", effect: "write_act", source: "builtin", schema_version: 2, connection_kind: null, general: false },
  );
  fake.members.push({ user_id: "usr_2", membership_id: "mem_9", name: "Bruno Díaz", email: "bruno@example.test", role: "builder", language: "es" });
  const locked = fake.draftAgent("Invoice reader");
  fake.saveAsHolder(locked.id, { prompt: "Read each invoice and list its totals." });
  fake.plantLock(locked.id, "usr_2");
  fake.draftAgent("Open draft");
  const published = fake.draftAgent("Triage bot");
  fake.saveAsHolder(published.id, { prompt: "Sort incoming requests.", guidelines: "Be brief." });
  published.tools = [{ tool_id: "email.send", schema_version: 2, approval_off: true, safe_after_untrusted: true }];
  published.model = { provider_id: fake.providers[0]?.id ?? "prv_1", model_name: "model-1" };
  fake.publishDraft(published.id);
  (window as unknown as { __oafSaveAsHolder(prompt: string): void }).__oafSaveAsHolder = (prompt) => fake.saveAsHolder(locked.id, { prompt });
  // Autosave on the agent page (slice C3b), behind the screen: `window.__oafNetworkDown(true)` cuts the
  // fake's network (Offline, will retry) and `(false)` brings it back; `window.__oafSaveBehind(name,
  // prompt)` saves an agent as another tab would (the next write is a 412 conflict);
  // `window.__oafLockAs(name)` gives an agent's lock to Bruno Díaz (a takeover: the lock is lost).
  const byName = (name: string) => fake.agents.find((a) => a.name === name)!;
  (window as unknown as { __oafNetworkDown(down: boolean): void }).__oafNetworkDown = (down) => fake.setNetworkDown(down);
  (window as unknown as { __oafSaveBehind(name: string, prompt: string): void }).__oafSaveBehind = (name, prompt) => fake.saveAsHolder(byName(name).id, { prompt });
  (window as unknown as { __oafLockAs(name: string): void }).__oafLockAs = (name) => void fake.plantLock(byName(name).id, "usr_2");
  // What the viewer's polls of the locked draft sent as `If-None-Match`, and the revision now.
  (window as unknown as { __oafLockedPolls(): { sent: (string | null)[]; current: string } }).__oafLockedPolls = () => ({
    sent: fake.requestsTo(`/v1/agents/${locked.id}`, "GET").map((r) => r.headers.get("if-none-match")),
    current: fake.agentRevisions.get(locked.id)!,
  });
}
// ---- running a published agent (OpenAgenticFramework#593) --------------------------------------
// `?run` plants two published agents: "Digest bot", which declares no input and so runs at once, and
// "Feed reader", whose input asks for a required topic, an optional count and a yes/no switch.
if (params.has("run")) {
  fake.publishAgent({ name: "Digest bot" });
  fake.publishAgent({
    name: "Feed reader",
    inputSchema: {
      type: "object",
      properties: {
        topic: { type: "string", title: "Topic", description: "What the feed should be about." },
        count: { type: "integer", title: "How many items" },
        include_sources: { type: "boolean", title: "Include the sources" },
      },
      required: ["topic"],
    },
  });
  // What each `startRun` carried, for a test of what was sent.
  (window as unknown as { __oafRunStarts(): unknown[] }).__oafRunStarts = () => fake.requestsTo("/v1/runs", "POST").map((r) => r.body);
}
// ---- input and output format (OpenAgenticFramework#601) ----------------------------------------
// `?agent_io` plants a draft nobody holds ("Star checker") and a published "Stars report" whose input
// has `org` defaulting to `SemClone`, plus one ended run of it that answered with structured data
// (`window.__oafStructuredRun`). `window.__oafAgentOf(id)` is the agent as the fake holds it.
if (params.has("agent_io")) {
  fake.draftAgent("Star checker");
  const report = fake.publishAgent({
    name: "Stars report",
    inputSchema: { type: "object", properties: { org: { type: "string", default: "SemClone" } }, required: ["org"], additionalProperties: false },
  });
  const runId = fake.plantRun({ agentId: report.id });
  for (const step of fake.runs.get(runId)!.script)
    for (const e of step.events)
      if (e.type === "run.output.produced") e.payload = { data: { repos: [{ name: "semclone-core", stars: 120 }, { name: "semclone-ui", stars: 7 }], total: 127 }, file_ids: [] };
  fake.runs.get(runId)!.position = fake.runs.get(runId)!.script.length;
  (window as unknown as { __oafStructuredRun: string }).__oafStructuredRun = runId;
  (window as unknown as { __oafAgentOf(id: string): unknown }).__oafAgentOf = (id) => fake.agents.find((a) => a.id === id);
  (window as unknown as { __oafRunStarts(): unknown[] }).__oafRunStarts = () => fake.requestsTo("/v1/runs", "POST").map((r) => r.body);
}
// ---- knowledge, notes and threads on the profile (oaf-ui#15) ------------------------------------
// `?knowledge` plants a draft nobody holds ("Handbook bot") with one ready source in a workspace with
// no embedding model, so its knowledge goes into the prompt and is searched by words only; and a
// published agent ("Memory bot") keeping agent-wide notes, with two notes, a thread of the signed-in
// person's, a member's thread and two API keys' threads under the same key.
// `window.__oafNotesForRun()` answers the notes a run of "Memory bot" would be handed now.
if (params.has("knowledge")) {
  fake.embeddingModel = null;
  const handbook = fake.draftAgent("Handbook bot");
  fake.plantKnowledge(handbook.id, { name: "Leave policy", tokens: 1200 });
  // `?knowledge=pages`: "Scan bot" has PDFs with one, some and many pages that gave no text (oaf-box#32).
  if (params.get("knowledge") === "pages") {
    const scan = fake.draftAgent("Scan bot");
    const everyOther = Array.from({ length: 200 }, (_, i) => 2 * i + 1);
    for (const [name, pagesWithoutText] of [["One page.pdf", [3]], ["Some pages.pdf", [2, 5, 6, 7]], ["Many pages.pdf", everyOther]] as const)
      fake.plantKnowledge(scan.id, { name, kind: "file", tokens: 900, pagesWithoutText: [...pagesWithoutText] });
  }
  fake.members.push({ user_id: "usr_3", membership_id: "mem_10", name: "Carla Ruiz", email: "carla@example.test", role: "builder", language: "es" });
  const memory = fake.publishAgent({ name: "Memory bot", memory: true });
  memory.memory = { conversation: true, notes: true, notes_scope: "agent" };
  const own = fake.plantThread(memory.id, "chat-1");
  fake.plantThread(memory.id, "chat-carla", [], "usr_3");
  fake.plantThread(memory.id, "order-42", [], "key_alpha");
  fake.plantThread(memory.id, "order-42", [], "key_beta");
  fake.plantNote(memory.id, markdownAnswers ? SAMPLE_NOTE : "The customer prefers email.");
  fake.plantNote(memory.id, "Invoices go to finance@example.test.", own.id);
  (window as unknown as { __oafNotesForRun(): string[] }).__oafNotesForRun = () => fake.notesForRun(memory.id, own.id);
}
// ---- the workflow list's flow trio (morph plan S4) ----------------------------------------------
// `?workflow_trios` plants workflows whose summaries carry a trio (oaf-api#164), as the list draws them: drafts with
// one, a published one whose draft has changed since (the list shows the live version's), one with a null trio and
// one from a service that sends none, a draft still being built and an old published one with an unclassified slot.
// `?workflow_trios=25` plants that many with a trio each, a full page.
if (params.has("workflow_trios")) {
  type Planted = Parameters<typeof fake.workflows.plantTrio>[1];
  const count = Number(params.get("workflow_trios"));
  const trios: Planted[] = [
    { input: "schedule", process: "approval", output: "notify" },
    { input: "manual", process: "agent", output: "document" },
    { input: "api", process: "tool", output: "record" },
    { input: "email", process: "decision", output: "handoff" },
    { input: "form", process: "transform", output: "external" },
    { input: "feed", process: "loop", output: "report" },
    { input: "event", process: "wait", output: "api" },
    { input: "chat", process: "agent", output: "notify" },
    { input: "file", process: "unclassified", output: "unclassified" },
  ];
  if (Number.isInteger(count) && count > 0) {
    for (let n = 0; n < count; n++) fake.workflows.plantTrio(fake.workflows.draft(`Workflow ${n + 1}`).id, trios[n % trios.length]);
  } else {
    fake.workflows.draft("Old service");
    fake.workflows.plantTrio(fake.workflows.draft("Blank hooks").id, null);
    const live = fake.workflows.draft("Order sync");
    fake.workflows.plantTrio(live.id, trios[2]);
    fake.workflows.publishAsSomebody(live.id);
    fake.workflows.plantTrio(live.id, trios[3]);
    fake.workflows.plantTrio(fake.workflows.draft("Lead finder").id, trios[1]);
    fake.workflows.plantTrio(fake.workflows.draft("Weekly newsletter for the whole sales and marketing team").id, trios[0]);
    fake.workflows.plantTrio(fake.workflows.draft("Form intake").id, trios[4]);
    // A draft still being built (an unclassified slot: the incomplete draft state) and a published one whose stored
    // trio still holds unclassified (old data: the generic symbol).
    fake.workflows.plantTrio(fake.workflows.draft("Half built").id, { input: "manual", process: "unclassified", output: "unclassified" });
    const old = fake.workflows.draft("Old import");
    fake.workflows.plantTrio(old.id, { input: "api", process: "tool", output: "unclassified" });
    fake.workflows.publishAsSomebody(old.id);
  }
}
// ---- the workflow editor (oaf-ui#24) -----------------------------------------------------------
// `?workflows` plants a second member, an empty draft nobody holds ("Support intake"), a published
// workflow ("Order sync"), and a draft that member is editing ("Invoice review").
// `window.__oafWorkflowSaveAsHolder()` adds a step to the locked draft as its holder would, behind
// the screen; `window.__oafWorkflowHolderEdit(edit)` saves any edit of it as the holder; `window.__oafWorkflows()`
// names the three ids and lists every graph a save accepted.
if (params.has("workflows")) {
  fake.members.push({ user_id: "usr_2", membership_id: "mem_9", name: "Bruno Díaz", email: "bruno@example.test", role: "builder", language: "es" });
  const open = fake.workflows.draft("Support intake");
  const sample: WorkflowGraph = {
    nodes: [
      { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
      { id: "notify", kind: { slug: "output.message", version: 1 }, settings: { subject: "Order synced" }, position: { x: 280, y: 0 }, mode: "per_item" },
    ],
    edges: [{ from_node: "start", from_port: "main", to_node: "notify", to_port: "main" }],
  };
  const published = fake.workflows.draft("Order sync", sample);
  fake.workflows.publishAsSomebody(published.id);
  const locked = fake.workflows.draft("Invoice review", sample);
  fake.workflows.plantLock(locked.id, "usr_2");
  const w = window as unknown as { __oafWorkflowSaveAsHolder(): void; __oafWorkflowHolderEdit(edit: (graph: WorkflowGraph) => void): void; __oafWorkflows(): unknown };
  w.__oafWorkflowHolderEdit = (edit) => {
    const graph = JSON.parse(JSON.stringify(fake.workflows.row(locked.id)!.graph)) as WorkflowGraph;
    edit(graph);
    fake.workflows.saveAsHolder(locked.id, graph);
  };
  w.__oafWorkflowSaveAsHolder = () => {
    const row = fake.workflows.row(locked.id)!;
    const graph = JSON.parse(JSON.stringify(row.graph)) as WorkflowGraph;
    graph.nodes.push({ id: "archive", kind: { slug: "output.write_file", version: 1 }, settings: {}, position: { x: 560, y: 0 }, mode: "per_item" });
    fake.workflows.saveAsHolder(locked.id, graph);
  };
  // `?workflow_agents` (workflow-2): agents an agent step can pick from: two published and a draft, their ids by name.
  const agentIds: Record<string, string> = {};
  if (params.has("workflow_agents")) {
    agentIds["Lead triage"] = fake.publishAgent({ name: "Lead triage" }).id;
    agentIds["Support replies"] = fake.publishAgent({ name: "Support replies" }).id;
    agentIds["Weekly report"] = fake.draftAgent("Weekly report").id;
  }
  // `?step_connection` (OpenAgenticFramework#671) adds "Fetch items", a draft whose tool step calls
  // `http.get` and names a connection nobody shared with this person, three tools and four connections.
  if (params.has("step_connection")) {
    const tool = (tool_id: string, connection_kind: string | null) => ({ tool_id, name: tool_id, description: "", effect: "read" as const, source: "builtin" as const, schema_version: 1, connection_kind, general: false });
    fake.tools.push(tool("http.get", null), tool("web.fetch", null), tool("github.read_issue", "github_token"));
    fake.connections.plant({ name: "Billing API", kind: "http_api_key", status: "ok", limits: [{ method: "GET", path: "/v1/items", query_keys: [] }] });
    fake.connections.plant({ name: "New API", kind: "http_bearer", status: "ok" });
    fake.connections.plant({ name: "Legacy API", kind: "http_basic", status: "ok" });
    fake.connections.plant({ name: "Website repo", kind: "github_token", status: "ok" });
    fake.workflows.draft("Fetch items", {
      nodes: [
        { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
        { id: "fetch", kind: { slug: "tool.call", version: 1 }, settings: { tool: { tool_id: "http.get", schema_version: 1 }, connection_id: "conn_hidden", args: { fields: { path: "'/v1/items'" } } }, position: { x: 280, y: 0 }, mode: "per_item" },
      ],
      edges: [{ from_node: "start", from_port: "main", to_node: "fetch", to_port: "main" }],
    });
  }
  // `?long_workflow` (WF-5) adds "Long pipeline", a draft of six steps in a row, wider than the canvas at
  // 1440 at the reading size: it opens at its start and is panned, and "Fit" shows all of it.
  if (params.has("long_workflow")) {
    const slugs = ["trigger.manual", "data.set", "data.set", "data.set", "data.set", "output.message"];
    const ids = ["start", "clean", "enrich", "score", "route", "notify"];
    fake.workflows.draft("Long pipeline", {
      nodes: ids.map((id, i) => ({ id, kind: { slug: slugs[i], version: 1 }, settings: {}, position: { x: i * 300, y: 0 }, mode: i === 0 ? ("all_items" as const) : ("per_item" as const) })),
      edges: ids.slice(1).map((id, i) => ({ from_node: ids[i], from_port: "main", to_node: id, to_port: "main" })),
    });
  }
  // `?long_run` (UX: a run opens on the step that needs attention) publishes "Long run", the same six steps in
  // a row as "Long pipeline", wider than the canvas at 1440, and plants three runs of it: `failed` (it failed at
  // its last step, `notify`), `waiting` (waiting on a person at `notify`) and `live` (working at its first step). `window.__oafLongRun` names them and
  // `advance()` moves `live` on to its next step, one more each time, the last of them failing; a run started
  // from the Run tab plays the same line, and `advanceStarted()` moves it on the same way.
  if (params.has("long_run")) {
    const slugs = ["trigger.manual", "data.set", "data.set", "data.set", "data.set", "output.message"];
    const ids = ["start", "clean", "enrich", "score", "route", "notify"];
    const long = fake.workflows.draft("Long run", {
      nodes: ids.map((id, i) => ({ id, kind: { slug: slugs[i], version: 1 }, settings: {}, position: { x: i * 300, y: 0 }, mode: i === 0 ? ("all_items" as const) : ("per_item" as const) })),
      edges: ids.slice(1).map((id, i) => ({ from_node: ids[i], from_port: "main", to_node: id, to_port: "main" })),
    });
    fake.workflows.publishAsSomebody(long.id);
    const last = ids.length - 1;
    const failed = fake.plantWorkflowRun({ workflowId: long.id, version: 1, script: lineScript(ids, { to: last, end: "failed" }), steps: lineRows(ids, { to: last, failed: true }), advance: true });
    const live = fake.plantWorkflowRun({ workflowId: long.id, version: 1, script: lineScript(ids, { to: 0 }), steps: [] });
    // `waiting`: at its last step, waiting on a person's answer.
    const waitingOn = "pact_long_run";
    const waiting = fake.plantWorkflowRun({ workflowId: long.id, version: 1, script: lineScript(ids, { to: last, end: "waiting", waitingOn }), steps: lineRows(ids, { to: last }), advance: true });
    fake.plantPendingAction({ id: waitingOn, kind: "workflow_approval", run_id: waiting, step_id: `stp_${ids[last]}`, created_by_run: waiting, subject: "Approve the notice" });
    let at = 0;
    // A run started from the Run tab plays the same line, and `advanceStarted()` moves the latest of them on.
    const start = fake.startWorkflowRun.bind(fake);
    let started: { id: string; at: number } | null = null;
    fake.startWorkflowRun = (definition, input, trigger) => {
      const id = start(definition, input, trigger);
      if (definition.id === long.id) {
        fake.replaceRunScript(id, lineScript(ids, { to: 0 }));
        started = { id, at: 0 };
      }
      return id;
    };
    (window as unknown as { __oafLongRun: unknown }).__oafLongRun = {
      workflowId: long.id,
      failed,
      live,
      waiting,
      advanceStarted: () => {
        if (!started || started.at >= last) return;
        started.at += 1;
        fake.continueRun(started.id, lineScript(ids, { from: started.at - 1, to: started.at, end: started.at === last ? "failed" : undefined }));
      },
      advance: () => {
        if (at >= last) return;
        at += 1;
        fake.continueRun(live, lineScript(ids, { from: at - 1, to: at, end: at === last ? "failed" : undefined }));
      },
    };
  }
  w.__oafWorkflows = () => ({ open: open.id, published: published.id, locked: locked.id, agents: agentIds, saves: Object.fromEntries(fake.workflows.saves) });
}
// ---- the run page's first screen (wave 2 run-1, C4b) ----------------------------------------------
// `?failed_run` publishes "Lead triage flow", four steps in a row (a manual start, an agent step, two more), and plants
// one run of it that failed at its agent step, `published`, the last two not reached. Its id is on
// `window.__oafFailedRun`.
if (params.has("failed_run")) {
  const slugs = ["trigger.manual", "agent.quick", "data.set", "output.message"];
  const ids = ["manual", "published", "approval", "write_file"];
  const flow = fake.workflows.draft("Lead triage flow", {
    nodes: ids.map((id, i) => ({ id, kind: { slug: slugs[i], version: 1 }, settings: {}, position: { x: i * 300, y: 0 }, mode: "all_items" as const })),
    edges: ids.slice(1).map((id, i) => ({ from_node: ids[i], from_port: "main", to_node: id, to_port: "main" })),
  });
  fake.workflows.publishAsSomebody(flow.id);
  const failed = fake.plantWorkflowRun({ workflowId: flow.id, version: 1, script: lineScript(ids, { to: 1, end: "failed" }), steps: lineRows(ids, { to: 1, failed: true }), advance: true });
  (window as unknown as { __oafFailedRun: string }).__oafFailedRun = failed;
}
// ---- the tests panel and publish with tests (oaf-ui#18) ----------------------------------------
// `?agent_tests` plants a draft nobody holds ("Tested bot") with one saved test that fails ("Says
// hello": its output must contain "Hello", and the fake answers "Re: <message>"), and a reviewer
// assertion on a second test, which shows as unavailable. `window.__oafPublishOverride()` answers
// the last override publish recorded (reason and failing ids).
if (params.has("agent_tests")) {
  const tested = fake.draftAgent("Tested bot");
  const greets = fake.plantAgentTest(tested.id, { name: "Says hello", input: { message: "Hi" }, assertions: [{ type: "contains", path: "answer", text: "Hello", case_sensitive: false }] });
  fake.plantAgentTestResult(tested.id, greets, false);
  fake.plantAgentTest(tested.id, {
    name: "Friendly tone",
    input: { message: "Hi" },
    assertions: [{ type: "reviewer_judges", reviewer: { kind: "agent", id: "agt_reviewer", version: 1 }, criteria: "Friendly and short" }],
  });
  (window as unknown as { __oafPublishOverride(): unknown }).__oafPublishOverride = () => fake.lastPublishOverride;
  // Slice C3c: with `?run_tools` the draft has the tools its test runs call, so a run in Chat moves along
  // their edges on the diagram; `?run_step_ms=N` slows each streamed step so the run can be seen working.
  if (params.has("run_tools"))
    tested.tools = ["files.list", "files.read", "files.write", "git.open_pull_request"].map((tool_id) => ({ tool_id, schema_version: 1, approval_off: false, safe_after_untrusted: false }));
}
if (params.has("run_step_ms")) fake.streamStepMs = Number(params.get("run_step_ms")) || fake.streamStepMs;
// `?run_streams` serves every run's event stream (`streamRunEvents`), as an install does; without it
// the stream is refused and the screens read the run on the poll they fall back to.
if (params.has("run_streams")) fake.liveRunStreams = "full";
// ---- the workflow run view (oaf-ui#26) --------------------------------------------------------
// `?workflow_run` publishes E1 ("Support intake": webhook, agent, branch, approval, output) and plants
// four runs of it: `live` (moving, one step per poll), `past` (ended), `summary` (ended, summary-only)
// and `waiting` (stopped at the approval). Their ids are on `window.__oafWorkflowRuns`.
if (params.has("workflow_run")) {
  const live = plantE1Run(fake);
  const past = plantE1Run(fake, { advance: true, workflowId: live.workflowId });
  const summary = plantE1Run(fake, { advance: true, summaryOnly: true, workflowId: live.workflowId });
  const waiting = plantE1Run(fake, { until: "waiting", advance: true, workflowId: live.workflowId });
  // `stepWait` (oaf-ui#142, A2): waiting while its agent step's run works (`wait_kind: "child"`), with
  // nothing open for a person.
  const stepWait = fake.plantWorkflowRun({
    workflowId: live.workflowId,
    version: 1,
    // E1 to its agent step, which waits on its agent run (`run.run.waiting`, `wait_kind: "child"`, review #286 P2).
    script: e1Script("pact_none").slice(0, 4),
    advance: true,
  });
  // `triageRun` (runs step 2d): the agent run `past`'s triage step started, named by the step's output `run` (M08
  // `agent.published`), its parent the workflow run: the two pages link to each other.
  const triageAgent = fake.publishAgent({ name: "Triage helper" });
  const triageRun = fake.plantTraceRun({
    agentId: triageAgent.id,
    parentRunId: past.runId,
    awaited: true,
    steps: [{ type: "run.output.produced", payload: { answer: "urgent" } }],
  });
  for (const row of fake.runSteps.get(past.runId) ?? []) if (row.node_id === "triage" && row.status === "succeeded") mapItems(row, (item) => ({ ...item, run: triageRun }));
  // A run with nothing to offer in its header (review #283 P3): triggered, so not run again by hand, and of a workflow
  // this person may not open, so no way to its canvas.
  const elsewhere = fake.plantWorkflowRun({ workflowId: "wf_somebody_elses", version: 1, script: e1Script("pact_elsewhere"), steps: e1StepRows(), advance: true });
  // E1 with its agent step run over three items (runs step 2f): two answered by agent runs, one naming none.
  // Its own workflow, so the harness's counts of Support intake runs stay as they were.
  const items = plantMultiItemRun(fake, 2, "Batch intake");
  // `cancelledItems` (review #304 P2-1): E1 cancelled right after its triage step finished its items, before the
  // next step started and with no summary row for triage: a finished run, so nothing on its diagram moves.
  // Its own workflow, so the harness's counts of Support intake runs stay as they were.
  const cancelledWorkflow = fake.workflows.draft("Cancelled intake", E1_GRAPH).id;
  fake.workflows.publishAsSomebody(cancelledWorkflow);
  const cancelledItems = fake.plantWorkflowRun({
    workflowId: cancelledWorkflow,
    version: 1,
    advance: true,
    // E1 over three items, up to triage finishing all of them (as the service sends it), then cancelled.
    script: [...multiItemScript("pact_cancelled", [null, null]).slice(0, 5), { status: "cancelled", events: [{ type: "run.run.cancelled", payload: {} }] }],
    // Intake and triage's item rows only: no summary row for triage, and nothing after it.
    steps: multiItemRows([null, null]).slice(0, 4),
  });
  (window as unknown as { __oafWorkflowRuns: Record<string, string> }).__oafWorkflowRuns = {
    cancelledItems,
    stepWait,
    triageRun,
    elsewhere,
    items: items.runId,
    itemRun2: items.children[1],
    live: live.runId,
    past: past.runId,
    summary: summary.runId,
    waiting: waiting.runId,
    waitingAction: waiting.actionId,
  };
}
// `?live_facts` (runs step 2g, review #285 P2-C): E1 run as the live service runs it, with no duration or tokens on its
// step events: "Live intake", whose agent step's one item names an agent run that reported its tokens, and "Live batch",
// whose agent step ran three items, each with its own agent run. `window.__oafLiveFacts` names the two runs.
if (params.has("live_facts")) {
  const one = plantLiveAgentStepRun(fake, { items: 1, name: "Live intake" });
  const many = plantLiveAgentStepRun(fake, { items: 3, name: "Live batch" });
  (window as unknown as { __oafLiveFacts: Record<string, string> }).__oafLiveFacts = { one: one.runId, many: many.runId };
}
// `?shape_refusal` (review #284 P2-B): an E1 run with one row in the fake's old shape, which the fake refuses when the
// run page lists its steps; `window.__oafShapeRun` names the run. The e2e checks the refusal reaches the spec.
if (params.has("shape_refusal")) {
  const { runId } = plantE1Run(fake, { advance: true });
  (fake.runSteps.get(runId)![0] as unknown as Record<string, unknown>).output = [{ subject: "Refund now" }];
  (window as unknown as { __oafShapeRun: string }).__oafShapeRun = runId;
}
// ---- a workflow run whose code step raised (UX redesign: "Show in timeline") ---------------------
// `?code_step_failure` plants a failed run of E1 whose `triage` step ran code that raised: the step logged
// a traceback among many other lines, then failed with `step.code_error`. `window.__oafCodeStepRun` names
// the run and the failed step; the failure banner links to that step's rows in the run's timeline.
if (params.has("code_step_failure")) {
  const { workflowId } = plantE1Run(fake, { advance: true });
  const lines = Array.from({ length: 40 }, (_, i) => ({ type: "run.log.appended", payload: { step_id: "stp_triage", line: `fetching page ${i + 1}` } }));
  const traceback = 'Traceback (most recent call last):\n  File "<code node>", line 3, in run\n    value = row["city"]\nKeyError: \'city\'\n';
  const runId = fake.plantWorkflowRun({
    workflowId,
    version: 1,
    advance: true,
    script: [
      {
        status: "running",
        events: [
          { type: "run.step.started", payload: { step_id: "stp_intake", node_id: "intake", attempt: 1 } },
          { type: "run.step.succeeded", payload: { step_id: "stp_intake", node_id: "intake", attempt: 1, output: [{}] } },
          { type: "run.step.started", payload: { step_id: "stp_triage", node_id: "triage", attempt: 1 } },
          ...lines,
          { type: "run.log.appended", payload: { step_id: "stp_triage", line: traceback } },
          { type: "run.step.failed", payload: { step_id: "stp_triage", will_retry: false, error: { code: "step.code_error", message: "KeyError: 'city'" } } },
        ],
      },
      { status: "failed", events: [{ type: "run.run.failed", payload: { reason: "step_failed" } }] },
    ],
  });
  (window as unknown as { __oafCodeStepRun: { runId: string; step: string } }).__oafCodeStepRun = { runId, step: "stp_triage" };
}
// ---- the mapping panel, pinned samples and workflow tests (oaf-ui#25) --------------------------
// `?mapping` plants "Lead routing" (webhook `intake` → `notify`), whose connection maps
// `email: {{ item.email }}`. `intake` has two pinned samples: an older one with `email`, and the
// newest one after the upstream changed shape (`contact.email`, no `email`), which the panel opens on.
// Its last run kept its data (two leads out of `intake`), and it has one saved test, last failed.
// "Quiet sync" has one run, summary-only. `window.__oafMapping()` names the ids and returns every
// preview and check body the fake received, and the last publish override's reason.
if (params.has("mapping")) {
  const planted = plantLeadRouting(fake);
  (window as unknown as { __oafMapping(): unknown }).__oafMapping = () => ({
    ...planted,
    expressionBodies: fake.workflowSamples.expressionBodies,
    tests: fake.workflowSamples.tests,
    override: fake.workflowSamples.lastOverride,
    graph: fake.workflows.row(planted.leads)!.graph,
  });
}
// `?agent_message` (oaf-ui#380): the draft workflow "Daily digest", a schedule `daily` into the agent step
// `summarize` (agent "Lead triage"), whose connection maps nothing: the save reports `agent_task_missing` on the
// step and on that connection.
if (params.has("agent_message")) {
  const triage = fake.publishAgent({ name: "Lead triage" });
  fake.workflows.draft("Daily digest", {
    nodes: [
      { id: "daily", kind: { slug: "trigger.schedule", version: 1 }, settings: { cron: "0 9 * * *", time_zone: "UTC" }, position: { x: 0, y: 0 }, mode: "all_items" },
      { id: "summarize", kind: { slug: "agent.published", version: 1 }, settings: { agent_id: triage.id }, position: { x: 300, y: 0 }, mode: "per_item" },
    ],
    edges: [{ from_node: "daily", from_port: "main", to_node: "summarize", to_port: "main" }],
  });
}
// `?unpublished_agent` (oaf-ui#142, A3): the draft workflow "Website to CSV", whose `read` step calls the
// agent "Page reader", never published.
if (params.has("unpublished_agent")) {
  const reader = fake.draftAgent("Page reader");
  fake.workflows.draft("Website to CSV", {
    nodes: [
      { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
      { id: "read", kind: { slug: "agent.published", version: 1 }, settings: { agent_id: reader.id }, position: { x: 300, y: 0 }, mode: "per_item" },
    ],
    edges: [{ from_node: "start", from_port: "main", to_node: "read", to_port: "main" }],
  });
}
// `?publish_step` (oaf-ui#155): "Weekly report", published as v1, whose `write` step calls "Report writer",
// published and changed since; the draft adds a step. Its publish step names the agent and the version it runs.
if (params.has("publish_step")) {
  const writer = fake.publishAgent({ name: "Report writer" });
  const start = { id: "start", kind: { slug: "trigger.webhook", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" as const };
  const write = { id: "write", kind: { slug: "agent.published", version: 1 }, settings: { agent_id: writer.id }, position: { x: 300, y: 0 }, mode: "per_item" as const };
  const report = fake.workflows.draft("Weekly report", { nodes: [start, write], edges: [{ from_node: "start", from_port: "main", to_node: "write", to_port: "main" }] });
  fake.workflows.publishAsSomebody(report.id);
  writer.prompt = "Shorter, please.";
  const row = fake.workflows.row(report.id)!;
  row.graph = {
    ...row.graph,
    nodes: [...(row.graph.nodes ?? []), { ...write, id: "proofread", position: { x: 600, y: 0 }, on_error: "stop", always_run: false, retry: { count: 0, backoff: "fixed", delay_s: 0, max_delay_s: 0 } }],
    edges: [...(row.graph.edges ?? []), { from_node: "write", from_port: "main", to_node: "proofread", to_port: "main" }],
  };
}
// ---- the agent run view (oaf-ui#16) -----------------------------------------------------------
// `?agent_trace` plants an agent run whose model fell back to another model, with tool calls (one
// of them outside content, one a text-only knowledge search), an awaited child run, and usage; a
// run stopped by its step limit; and a run waiting on an approval of `email.send`. Their ids are on
// `window.__oafTraceRuns`, so a spec can open each by address.
if (params.has("agent_trace")) {
  fake.tools.push(
    { tool_id: "web.fetch", name: "Fetch a web page", description: "", effect: "read", source: "builtin", schema_version: 1, connection_kind: null, general: false },
    { tool_id: "email.send", name: "Send an email", description: "", effect: "write_act", source: "builtin", schema_version: 2, connection_kind: null, general: false },
  );
  const bot = fake.publishAgent({ name: "Triage bot" });
  const helper = fake.publishAgent({ name: "Lookup helper" });
  const parent = fake.plantTraceRun({
    agentId: bot.id,
    steps: [
      { type: "run.llm_call.completed", payload: { provider: "prv_1", requested_model: "model-2", fallback_of: "model-1", latency_ms: 410, usage: { input_tokens: 90, output_tokens: 12 } } },
      { type: "run.tool_call.started", payload: { tool_id: "web.fetch", schema_version: 1, input: { url: "https://example.test/refunds" }, untrusted: false, ledger_key: "k1" } },
      { type: "run.tool_call.completed", payload: { tool_id: "web.fetch", schema_version: 1, output: { text: "Refunds within 30 days." }, untrusted: true, ledger_key: "k1" } },
      { type: "run.input.marked_untrusted", payload: { source: "tool_result", ref: "web.fetch" } },
      { type: "run.tool_call.completed", payload: { tool_id: "knowledge.search", schema_version: 1, input: { query: "refund policy" }, output: { chunks: [], text_only: true }, untrusted: false } },
      { type: "run.engine.finished", payload: { usage: { input_tokens: 120, output_tokens: 30 } } },
    ],
  });
  const child = fake.plantTraceRun({ agentId: helper.id, parentRunId: parent, awaited: true, steps: [{ type: "run.engine.finished", payload: { usage: { input_tokens: 40, output_tokens: 8 } } }] });
  const state = fake.runs.get(parent)!;
  const at = state.events.findIndex((e) => e.type === "run.engine.finished");
  state.events.splice(at, 0, { ...state.events[0], id: "evt_child_started", type: "run.child.started", payload: { child_run_id: child, awaited: true } }, { ...state.events[0], id: "evt_child_resolved", type: "run.child.resolved", payload: { child_run_id: child, outcome: "succeeded" } });
  state.events.forEach((e, i) => (e.seq = i + 1));
  const limited = fake.plantTraceRun({ agentId: bot.id, status: "timed_out", limitHit: "max_steps", steps: [{ type: "run.limit.reached", payload: { limit: "max_steps" } }] });
  const waiting = fake.plantWaitingRun({ agentId: bot.id, action: { tool_id: "email.send", subject: "Approve email.send" } }).runId;
  (window as unknown as { __oafTraceRuns: Record<string, string> }).__oafTraceRuns = { parent, child, limited, waiting };
}
// ---- a tool call and its result on the agent diagram ------------------------------------------
// `?tool_moments` plants "Research bot" (tools web.fetch and files.read) and one run held at each moment of a
// tool call, so a spec opens `/agents/<id>?run=<id>` and reads which edge of a tool's pair is live: a call in
// flight, its result back, the agent's next step, two calls side by side, a call that failed, and a run over.
// Their ids are on `window.__oafToolMoments`.
if (params.has("tool_moments")) {
  fake.tools.push(
    { tool_id: "web.fetch", name: "Fetch a web page", description: "", effect: "read", source: "builtin", schema_version: 1, connection_kind: null, general: false },
    { tool_id: "files.read", name: "Read a file", description: "", effect: "read", source: "builtin", schema_version: 1, connection_kind: null, general: false },
  );
  const bot = fake.publishAgent({ name: "Research bot", tools: ["web.fetch", "files.read"] });
  const think = { type: "run.llm_call.started", payload: { provider: "prv_1", requested_model: "model-1" } };
  const call = (tool: string) => ({ type: "run.tool_call.started", payload: { tool_id: tool, schema_version: 1, input: {}, untrusted: false } });
  const back = (tool: string) => ({ type: "run.tool_call.completed", payload: { tool_id: tool, schema_version: 1, output: { text: "ok" }, untrusted: false } });
  const broke = (tool: string) => ({ type: "run.tool_call.completed", payload: { tool_id: tool, schema_version: 1, error: { code: "tool.failed" }, untrusted: false } });
  const held = (steps: { type: string; payload: Record<string, unknown> }[], status: "running" | "succeeded" = "running") => fake.plantTraceRun({ agentId: bot.id, status, steps });
  (window as unknown as { __oafToolMoments: Record<string, string> }).__oafToolMoments = {
    call: held([think, call("web.fetch")]),
    result: held([think, call("web.fetch"), back("web.fetch")]),
    next: held([think, call("web.fetch"), back("web.fetch"), think]),
    parallel: held([think, call("web.fetch"), call("files.read"), back("web.fetch")]),
    failed: held([think, call("files.read"), broke("files.read")]),
    over: held([think, call("web.fetch"), back("web.fetch"), think], "succeeded"),
  };
}
// `?run_pair` plants two ended runs of one agent, for a check of a move from one run's page to another's (the
// child-run and re-run links do it). Their ids are on `window.__oafRunPair`.
if (params.has("run_pair")) {
  const bot = fake.publishAgent({ name: "Pair agent" });
  (window as unknown as { __oafRunPair: string[] }).__oafRunPair = [fake.plantRun({ agentId: bot.id, ended: true }), fake.plantRun({ agentId: bot.id, ended: true })];
}
// ---- a failed run with long words (oaf-ui#140) --------------------------------------------------
// `?run_overflow` plants a failed run whose id is a real one's length, whose failure code this build has no
// words for (so its banner falls back to "This run failed." with the run as the reference), and whose
// steps used a tool with a long id: the words that ran past the banner and the rows. Its id is on
// `window.__oafOverflowRun`.
if (params.has("run_overflow")) {
  const longTool = "connector.acme_customer_relationship_management.records.search_by_external_reference";
  const bot = fake.publishAgent({ name: "seo" });
  const planted = fake.plantTraceRun({
    agentId: bot.id,
    status: "failed",
    steps: [
      { type: "run.tool_call.started", payload: { tool_id: longTool, schema_version: 1, input: { q: "x" }, untrusted: false, ledger_key: "k1" } },
      { type: "run.tool_call.completed", payload: { tool_id: longTool, schema_version: 1, error: { code: "tool.something_new" }, untrusted: false, ledger_key: "k1" } },
    ],
  });
  const state = fake.runs.get(planted)!;
  // The reason is read from the script's last step (the run's `status_reason`) and from the events (the cause).
  for (const event of [...state.script.flatMap((step) => step.events), ...state.events])
    if (event.type === "run.run.failed") event.payload = { ...event.payload, reason: "run.something_new" };
  const id = "run_01a27b880c457a408c988246caa36843";
  fake.runs.delete(planted);
  Object.assign(state.run, { id, root_run_id: id });
  fake.runs.set(id, state);
  (window as unknown as { __oafOverflowRun: string }).__oafOverflowRun = id;
}
// ---- the Triggers & API tab (oaf-ui#17) -------------------------------------------------------
// `?entry_points` plants a published agent ("Intake bot") with a webhook and a schedule, a run of it
// and a run of another agent, and a draft ("Half built").
if (params.has("entry_points")) {
  const intake = fake.publishAgent({ name: "Intake bot", memory: true });
  const other = fake.publishAgent({ name: "Other bot" });
  fake.draftAgent("Half built");
  fake.triggers.push(
    { id: "trg_planted_hook", kind: "webhook", target: { kind: "agent", id: intake.id, version: 1 }, enabled: true, limits: { max_running: 10, max_starts_per_minute: 60 }, spec_view: { auth_mode: "signature", response_mode: "at_once", timeout_s: 30 }, url: `${fake.baseUrl}/v1/hooks/hk_planted`, address: null, created_at: "2026-11-18T10:00:00.000Z" },
    { id: "trg_planted_cron", kind: "schedule", target: { kind: "agent", id: intake.id, version: 1 }, enabled: true, limits: { max_running: 10, max_starts_per_minute: 60 }, spec_view: { cron: "0 9 * * 1-5", daily_at: null, every_minutes: null, missed: "skip", time_zone: "America/Santiago" }, url: null, address: null, created_at: "2026-11-18T10:01:00.000Z" },
  );
  fake.plantRun({ agentId: intake.id });
  fake.plantRun({ agentId: other.id });
}
// ---- pending actions (oaf-ui#10) ---------------------------------------------------------------
// `?pending` plants a run waiting on a tool approval, an action the signed-in person created
// themselves (which they may not answer), one somebody else created, and one already approved.
// `window.__oafAnswerElsewhere(id)` answers one behind the screen, as a second person would.
if (params.has("pending")) {
  const agent = fake.publishAgent({ name: "Report bot" });
  // The people the actions name, so they read by name rather than by id (oaf-ui#108).
  for (const member of [
    { user_id: "usr_2", membership_id: "mem_9", name: "Bruno Díaz", email: "bruno@example.test", role: "builder", language: "es" },
    { user_id: "usr_3", membership_id: "mem_10", name: "Carla Ruiz", email: "carla@example.test", role: "builder", language: "es" },
  ] as const)
    if (!fake.members.some((m) => m.user_id === member.user_id)) fake.members.push(member);
  fake.plantPendingAction({
    id: "pact_done",
    kind: "workflow_approval",
    subject: "Send last week's summary",
    created_by_kind: "session",
    created_by_subject: "usr_2",
    status: "approved",
    answered_by: { kind: "user", id: "usr_3" },
    answered_by_kind: "session",
    comment: "Fine by me.",
    answered_at: "2026-11-12T10:00:00.000Z",
  });
  fake.plantPendingAction({ id: "pact_other", kind: "workflow_approval", subject: "Delete old exports", description: "Removes exports older than a year.", created_by_kind: "session", created_by_subject: "usr_2" });
  fake.plantPendingAction({ id: "pact_mine", kind: "workflow_approval", subject: "Publish Report bot", created_by_kind: "session", created_by_subject: fake.me.user_id });
  fake.plantWaitingRun({
    agentId: agent.id,
    action: {
      id: "pact_tool",
      subject: "Send the weekly report by email",
      description: markdownAnswers ? SAMPLE_REASON : "The agent wants to call email.send with 12 recipients.",
      deadline: "2026-11-30T17:00:00.000Z",
      deadline_outcome: "reject",
    },
  });
}
// ---- assistant conversations in Runs (OpenAgenticFramework#594) ----------------------------------
// `?assistant_runs` plants two waiting assistant runs, as M9 stores them: a paused `build_agent`
// conversation with nothing pending (`window.__oafAssistantRuns.idle`), and a `change_agent` one
// whose change waits on a person (`.asking`, with its action `pact_assistant`).
if (params.has("assistant_runs")) {
  const idle = fake.plantAssistantRun({ mode: "build_agent", paused: true });
  const asking = fake.plantAssistantRun({ mode: "change_agent", action: { id: "pact_assistant", subject: "Change Report bot's schedule" } });
  (window as unknown as { __oafAssistantRuns: unknown }).__oafAssistantRuns = { idle, asking };
}
(window as unknown as { __oafAnswerElsewhere(id: string): void }).__oafAnswerElsewhere = (id) => fake.answerAsSomebodyElse(id);
// `window.__oafRefuseAnswers(id)` makes the service refuse the next answer to `id` with 403 `auth.forbidden`,
// as it does for a person who may not answer it.
(window as unknown as { __oafRefuseAnswers(id: string): void }).__oafRefuseAnswers = (id) => {
  for (const verb of ["approve", "reject", "submit"]) fake.failNext("POST", `/v1/pending-actions/${id}/${verb}`, 403, "auth.forbidden");
};
// `window.__oafSendFromOutside(url, init)` is an outside sender's HTTP call to the fake (oaf-ui#129):
// a webhook call, made with no session, the status and the JSON body it was answered with.
(window as unknown as { __oafSendFromOutside(url: string, init: RequestInit): Promise<{ status: number; body: unknown }> }).__oafSendFromOutside = async (url, init) => {
  const response = await fake.fetch(url, init);
  return { status: response.status, body: await response.json().catch(() => null) };
};
// `window.__oafRunOf(id)` is what a run started that way is: its definition and status, or null.
(window as unknown as { __oafRunOf(id: string): unknown }).__oafRunOf = (id) => fake.runOf(id);
// ---- approval links, forms and notification settings (Task 7d) -----------------------------------
// `?approval` plants three open actions a chat message could link to: a workflow approval
// (`pact_link`), an assistant change with its platform-rendered diff (`pact_change`) and a form
// (`pact_ask`). `?approval_link=<id>` issues `FAKE_APPROVAL_LINK` for that action (`<id>:expired` one
// past its lifetime, `<id>:revoked` one whose recipient lost the role), so a test opens
// `/approve/<id>#<link>` and the value never rides in a query string.
//
// **The actions' answers outlive a page load**, in `sessionStorage` under one key, as a database
// would hold them: "the second open of a link says it was used" is two documents, and a fake rebuilt
// from the query string would hand the second one a fresh, unanswered action.
//
// `?form` plants a form (`pact_form`) the signed-in person can answer from Needs you.
// `?mattermost` and `?telegram` connect those adapters; `?mm_channel` gives the person a confirmed
// Mattermost channel. `window.__oafSentCode(address)` is the code the person would read on a channel.
const APPROVAL_KEY = "oaf.dev.approvals";
if (params.has("approval")) {
  fake.plantPendingAction({ id: "pact_link", kind: "workflow_approval", subject: "Pay supplier invoice 4471", description: "The invoice workflow wants to pay 1,250.00 USD to Acme Supplies.", created_by_kind: "session", created_by_subject: "usr_2", deadline: "2026-11-30T17:00:00.000Z", deadline_outcome: "reject" });
  fake.plantPendingAction({ id: "pact_change", kind: "assistant_change", subject: "Change Report bot's schedule", description: "The assistant wants to run Report bot on Mondays.", created_by_kind: "session", created_by_subject: "usr_2", change_diff: "- schedule: daily 09:00\n+ schedule: mondays 09:00" });
  fake.plantPendingAction({ id: "pact_ask", kind: "form", subject: "Tell us the budget", created_by_kind: "session", created_by_subject: "usr_2", form_schema: { type: "object", properties: { amount: { type: "integer", title: "Amount" } }, required: ["amount"] } });
  try {
    const saved = JSON.parse(sessionStorage.getItem(APPROVAL_KEY) ?? "{}") as Record<string, Partial<(typeof fake.pendingActions)[number]>>;
    for (const action of fake.pendingActions) if (saved[action.id]) Object.assign(action, saved[action.id]);
  } catch {
    // Nothing kept: every action starts open.
  }
  const inner = fake.fetch;
  (fake as { fetch: typeof fake.fetch }).fetch = async (input, init) => {
    const response = await inner(input, init);
    const answers = Object.fromEntries(fake.pendingActions.filter((a) => a.status !== "open").map((a) => [a.id, { status: a.status, answered_by: a.answered_by, answered_by_kind: a.answered_by_kind, comment: a.comment, answered_at: a.answered_at }]));
    sessionStorage.setItem(APPROVAL_KEY, JSON.stringify(answers));
    return response;
  };
}
for (const spec of params.getAll("approval_link")) {
  const [actionId, state] = spec.split(":");
  fake.issueApprovalLink(actionId, { credential: FAKE_APPROVAL_LINK, recipient: "usr_3", expired: state === "expired", revoked: state === "revoked" });
}
if (params.has("form")) {
  fake.plantPendingAction({
    id: "pact_form",
    kind: "form",
    subject: "Approve the print run",
    description: "The print workflow needs the reason and the number of copies.",
    created_by_kind: "session",
    created_by_subject: "usr_2",
    form_schema: {
      type: "object",
      properties: {
        reason: { type: "string", title: "Reason", minLength: 3 },
        copies: { type: "integer", title: "Copies", minimum: 1, maximum: 10 },
        team: { type: "string", title: "Team", enum: ["sales", "operations"] },
        urgent: { type: "boolean", title: "Urgent" },
      },
      required: ["reason", "copies"],
    },
  });
}
if (params.has("mattermost")) fake.notifications.configureMattermost("https://chat.example.com");
if (params.has("telegram")) fake.notifications.configureTelegram("oaf_alerts_bot");
if (params.has("mm_channel")) fake.notifications.plantChannel("mattermost", "ana.lopez");
(window as unknown as { __oafSentCode(address: string): string | undefined }).__oafSentCode = (address) => {
  const channel = fake.notifications.channels.find((c) => c.address === address);
  return channel ? fake.notifications.sentCodes.get(channel.id) : undefined;
};
(window as unknown as { __oafFormSubmissions(): unknown[] }).__oafFormSubmissions = () => fake.formSubmissions;
// ---- M15: the assistant's place on Home (oaf-ui#19) --------------------------------------------
// Without these, Home's assistant needs a provider (a fresh install). `?assistant=ready` adds a
// working provider and a capable assistant default; `?assistant=tools_missing` makes that default a
// model without tool calling. `?onboarded` marks the person's onboarding done, `?technical_level=`
// sets what their profile says, and `?assistant_chatty` makes the fake assistant write a sixth
// onboarding question although its tool refused to count one.
const assistantParam = params.get("assistant");
if (assistantParam === "ready" || assistantParam === "tools_missing") fake.makeAssistantReady();
if (assistantParam === "tools_missing") fake.modelsWithoutTools.add("model-1");
// `?assistant=no_tool_models` (oaf-ui#120): a working provider none of whose models can use tools,
// so Home opens on the model step with nothing to pick until another provider is added.
if (assistantParam === "no_tool_models") {
  const local = fake.addProvider({ kind: "ollama", name: "Local Ollama", base_url: "http://localhost:11434", status: "ok" }, null);
  fake.providersWithoutTools.add(local.id);
}
// `?model_defaults` (OpenAgenticFramework#592, with `?assistant=ready`): four models, of which
// `model-3` cannot use tools and `model-4` is an embedding model; the new-agent default is
// `model-1`, the fallback order `model-2`, the embedding default `model-4`; and "Pinned bot" is a
// published agent on `model-2` of its own. `window.__oafAssistantRunModel()` is the model the newest
// assistant run started with, and `window.__oafAgentModel(name)` an agent's own model.
if (params.has("model_defaults")) {
  const provider = fake.providers.find((p) => p.status === "ok") ?? fake.addProvider({ kind: "anthropic", name: "Anthropic", status: "ok" });
  const ref = (model_name: string) => ({ provider_id: provider.id, model_name });
  fake.modelsFound = 4;
  fake.modelsWithoutTools.add("model-3");
  fake.embeddingModels.add("model-4");
  fake.modelDefaults = { ...fake.modelDefaults, new_agent_model: ref("model-1"), fallback_order: [ref("model-2")], embedding_model: ref("model-4") };
  fake.publishAgent({ name: "Pinned bot", model: ref("model-2") });
}
(window as unknown as { __oafAssistantRunModel(): unknown }).__oafAssistantRunModel = () => {
  const conversation = fake.assistantConversations.at(-1);
  return conversation ? (fake.assistantRunModels.get(conversation.run_id) ?? null) : null;
};
(window as unknown as { __oafAgentModel(name: string): unknown }).__oafAgentModel = (name) => fake.agents.find((a) => a.name === name)?.model ?? null;
if (params.has("onboarded")) fake.onboardingProfile().completed = true;
// `?home_since=items` (Home v2, the approved mockup): what "Since your last visit" shows, planted
// with today's times: two open Needs you requests, a failure among Ticket triage's runs, Meeting notes' runs
// all done, and a hand-made draft of the person's. `?home_since=long` adds enough for the 5-row cap.
// `?home_since=mixed` is `items` plus what Runs lists and Home does not count: a workflow run with a step run
// of its own, and a test run (the Home link names the moment, not a count, because of these rows).
const homeSince = params.get("home_since");
if (homeSince === "items" || homeSince === "long" || homeSince === "mixed") {
  const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
  const agent = (name: string) => fake.publishAgent({ name });
  const runs = (agentId: string, outcomes: FakeRunOutcome[], from: number) => outcomes.forEach((outcome, i) => fake.plantRun({ agentId, outcome, startedAt: at(from + i * 7), ended: true }));
  const ask = (name: string, subject: string, minutesAgo: number) => {
    const runId = fake.plantRun({ agentId: agent(name).id, outcome: "waits", startedAt: at(minutesAgo) });
    fake.plantPendingAction({ run_id: runId, subject });
  };
  ask("Daily news", "Email the summary to team@acme.com", 30);
  ask("Weekly newsletter", "Publish this week's issue", 55);
  runs(agent("Ticket triage").id, ["failed", "succeeded", "succeeded", "succeeded"], 20);
  runs(agent("Meeting notes").id, Array.from({ length: 12 }, () => "succeeded" as const), 15);
  fake.draftAgent("Email replies");
  if (homeSince === "mixed") {
    const workflowId = fake.workflows.draft("Support intake", E1_GRAPH).id;
    fake.workflows.publishAsSomebody(workflowId);
    const succeeded = [{ status: "running" as const, events: [] }, { status: "succeeded" as const, events: [{ type: "run.run.succeeded", payload: {} }] }];
    const workflowRun = fake.plantWorkflowRun({ workflowId, version: 1, script: succeeded, advance: true });
    const stepRun = fake.plantTraceRun({ agentId: agent("Step helper").id, steps: [], parentRunId: workflowRun });
    const testRun = fake.plantRun({ agentId: agent("Draft checker").id, outcome: "succeeded", ended: true });
    for (const [id, minutesAgo] of [[workflowRun, 12], [stepRun, 11], [testRun, 10]] as const) fake.runs.get(id)!.run.started_at = at(minutesAgo);
    fake.runs.get(testRun)!.run.test = true;
  }
  if (homeSince === "long") {
    ask("Invoice intake", "Approve paying invoice 2291", 70);
    runs(agent("Lead scoring").id, ["succeeded", "succeeded", "timed_out"], 40);
    runs(agent("Order answers").id, ["succeeded", "succeeded"], 90);
    fake.draftAgent("Refund answers");
  }
}
// `?down=<path>` (repeatable; oaf-ui#123): every GET of that path fails as an unreachable service
// would (503 platform.unavailable), until `window.__oafUp()`, so a page's load failure can be seen.
const downPaths = new Set(params.getAll("down"));
for (const path of downPaths) fake.on("GET", path, (req) => (downPaths.size > 0 ? errorResponse(503, "platform.unavailable") : fake.answerUnheld(req)), Number.MAX_SAFE_INTEGER);
(window as unknown as { __oafUp(): void }).__oafUp = () => downPaths.clear();
// `?hold=<path>` (repeatable): every GET of that path waits, unanswered, until `window.__oafRelease()`, so a page's
// loading state can be measured as it is drawn (the runs pages' one width, e2e/runs-width.spec.ts).
const holdPaths = new Set(params.getAll("hold"));
let releaseHeld: () => void = () => {};
const heldUntil = new Promise<void>((resolve) => (releaseHeld = resolve));
for (const path of holdPaths)
  fake.on(
    "GET",
    path,
    async (req) => {
      await heldUntil;
      return fake.answerUnheld(req);
    },
    Number.MAX_SAFE_INTEGER,
  );
(window as unknown as { __oafRelease(): void }).__oafRelease = () => releaseHeld();
// `?empty_first=<path>` (repeatable): that list's first two pages come back with no rows and a cursor, as
// oaf-api may answer a list it filters after reading, so the list's reading on past them can be seen.
for (const path of params.getAll("empty_first")) emptyPagesFirst(fake, path, 2);
const technicalLevel = params.get("technical_level");
if (technicalLevel !== null) fake.onboardingProfile().technical_level = technicalLevel;
if (params.has("assistant_chatty")) fake.assistantIgnoresQuestionLimit = true;
// `?assistant_no_suggestion` (OpenAgenticFramework#569): the fake assistant's final save carries no
// suggestion, as a model that gave none or a run that failed after the save; `?suggestion=agent` or
// `?suggestion=workflow` puts one on the profile directly (with `?onboarded`).
if (params.has("assistant_no_suggestion")) fake.onboardingSuggests = false;
const suggestionParam = params.get("suggestion");
if (suggestionParam === "agent" || suggestionParam === "workflow")
  fake.onboardingProfile().suggestion =
    suggestionParam === "agent"
      ? { kind: "agent", title: "An agent that answers refund questions", request: "Build an agent that answers questions about our refund policy." }
      : { kind: "workflow", title: "A workflow that sorts new support mail", request: "Build a workflow that sorts new support mail by topic." };
// `?workflow_builder` (oaf-ui#28) lets the assistant build workflows (`build_workflow`), as the kernel's
// fake does after `enable_workflows()`; with `?assistant=ready` the builder at `/workflows/build`
// works end to end. `window.__oafAssistantCalls()` answers every API call the assistant's runs made,
// so a browser test can hold the live log to them one to one, and `__oafWorkflowSaves()` every
// graph a draft save accepted (the person's hand edits included).
if (params.has("workflow_builder")) fake.enableWorkflowAssistant();
// `?turn_ms=<n>` (oaf-ui#123): each assistant turn's messages are stored only <n> ms after the message,
// as the engine writes a turn once it ends, so a long multi-tool turn lists nothing until then.
const turnMs = Number(params.get("turn_ms") ?? 0);
if (turnMs > 0) fake.assistantTurnMs = turnMs;
// `?calls_first`: with it, the turn's steps are listed at once and stored before the person's message.
if (params.has("calls_first")) fake.assistantStoresCallsFirst = true;
(window as unknown as { __oafAssistantCalls(): unknown[] }).__oafAssistantCalls = () => fake.workflowAssistant.calls;
(window as unknown as { __oafWorkflowSaves(): unknown }).__oafWorkflowSaves = () => Object.fromEntries(fake.workflows.saves);
// `window.__oafAskBeforeCall(subject)` makes the newest conversation's run ask for a tool approval
// before its call, as `workflows.create` does: no log line, only the pending-action event (oaf-ui#116).
// `tool` and `description` default to the workflow builder's first call; the platform's own wording for
// another tool is `__oafAskBeforeCall("Approve agents.create", "agents.create", "The run wants to call …")`.
(window as unknown as { __oafAskBeforeCall(subject: string, tool?: string, description?: string): void }).__oafAskBeforeCall = (subject, tool = "workflows.create", description = "") => {
  const conversation = fake.assistantConversations.at(-1);
  if (!conversation) throw new Error("no conversation");
  const id = fake.plantPendingAction({ run_id: conversation.run_id, created_by_run: conversation.run_id, subject, description, tool_id: tool });
  fake.runEmits(conversation.run_id, "run.pending_action.created", { kind: "tool_approval", pending_action_id: id });
};
// `?agent_builder` (oaf-ui#20) lets the assistant build agents in the builder at `/agents/build/<id>`
// (with `?assistant=ready`), and gives the workspace its Google OAuth app but no Gmail connection, so
// an inbox agent pauses for one. `window.__oafAgentAssistantCalls()` is every API call its runs made.
if (params.has("agent_builder")) {
  fake.enableAgentAssistant();
  if (!params.has("connections")) fake.connections.plantOAuthApp("google");
}
(window as unknown as { __oafAgentAssistantCalls(): unknown[] }).__oafAgentAssistantCalls = () => fake.agentAssistant.calls;
// `window.__oafRefusePublish(code)` (review of oaf-ui#399): the next confirmed publish is refused with `code`, as
// oaf-api refuses one (its approval stays approved and unused).
(window as unknown as { __oafRefusePublish(code: string): void }).__oafRefusePublish = (code) => {
  fake.agentAssistant.publishRefusal = code;
};
// `window.__oafAssistantRunFails(code)` (OpenAgenticFramework#53): the newest conversation's run fails with
// `code`, one the UI may not know, and the service closes the conversation, as its run-end job does.
(window as unknown as { __oafAssistantRunFails(code: string): void }).__oafAssistantRunFails = (code) => {
  const conversation = fake.assistantConversations.at(-1);
  if (!conversation) throw new Error("no conversation");
  fake.assistantRunFails(conversation.id, code);
};
// `window.__oafFloodBuild(n)` (OpenAgenticFramework#600): the newest conversation's run says `n`
// more things and makes `n` more calls, alternating two tools so no two log lines group; what a long
// build looks like, to prove the panels keep their height and scroll on their own.
(window as unknown as { __oafFloodBuild(n: number): void }).__oafFloodBuild = (n) => {
  const conversation = fake.assistantConversations.at(-1);
  if (!conversation) throw new Error("no conversation");
  for (let i = 0; i < n; i++) {
    fake.assistantSays(conversation.id, `Working on it, step ${i + 1}.`);
    fake.runEmits(conversation.run_id, "run.tool_call.completed", { tool_id: i % 2 ? "tools.find" : "agents.get", ledger_key: `flood_${i}`, input: {}, output: { operation: i % 2 ? "listTools" : "getAgent", result: null } });
  }
};
// `window.__oafPendingRequests()` counts the reads of open requests and the answers sent (oaf-ui#121).
(window as unknown as { __oafPendingRequests(): { reads: number; answers: string[] } }).__oafPendingRequests = () => ({
  reads: fake.requestsTo("/v1/pending-actions", "GET").length,
  answers: fake.requests.filter((r) => r.method === "POST" && /^\/v1\/pending-actions\/[^/]+\/(approve|reject)$/.test(r.path)).map((r) => r.path),
});
// `window.__oafEditBuiltAgent(prompt)` is another member editing the built agent's instructions
// behind the screen (oaf-ui#21), which is what makes the assistant's change of them superseded;
// `window.__oafBuiltAgent()` reads that agent back, to prove an undo wrote nothing.
const builtAgent = () => fake.agents.find((a) => a.id === fake.agentAssistant.changes.find((c) => c.operation_id === "createAgent")?.target_id);
(window as unknown as { __oafEditBuiltAgent(prompt: string): void }).__oafEditBuiltAgent = (prompt) => {
  const agent = builtAgent();
  if (agent) fake.saveAsHolder(agent.id, { prompt });
};
(window as unknown as { __oafBuiltAgent(): unknown }).__oafBuiltAgent = () => {
  const agent = builtAgent();
  return agent ? { prompt: agent.prompt, guidelines: agent.guidelines ?? null } : null;
};
// `?long_names` gives the current workspace a name longer than the top bar has room for on a phone,
// which is what the phone-width layout check needs to see the switcher stay on one line.
if (params.has("long_names")) {
  const long = "Acme Research and Development Laboratories";
  fake.memberships = fake.memberships.map((m) => (m.membership_id === fake.me.membership_id ? { ...m, workspace_name: long } : m));
  fake.tenants = { ...fake.tenants, [fake.me.membership_id]: { ...fake.tenants[fake.me.membership_id], name: long } };
}
// `?deleted` is the workspace inside its grace, which no operation here can reach from active.
if (params.has("deleted")) {
  const current = fake.tenants[fake.me.membership_id];
  fake.tenants = { ...fake.tenants, [fake.me.membership_id]: { ...current, state: "deleted", purge_after: "2026-12-05T00:00:00Z" } };
}
if (params.has("suspended")) {
  const current = fake.tenants[fake.me.membership_id];
  fake.tenants = { ...fake.tenants, [fake.me.membership_id]: { ...current, state: "suspended" } };
}
// ---- operator console → Maintenance (P2-9e) ----------------------------------------------------
// `?operator` makes the signed-in person the installation operator. Their second factor is **not**
// recent, so the first operator read asks for a code (`FAKE_STEP_UP_CODE`), as the service does.
// `?upgrade_check=failed|passed` plants the last `oaf-admin upgrade-check` result; without it none
// has run. The failed one is a report that lacks the failing module, which oaf-api drops rather
// than send empty, so the sentence has to close the hole it leaves.
if (params.has("operator")) fake.me = { ...fake.me, is_operator: true };
// `?egress`: two egress allowlist entries, one for this workspace's Ollama and one for every workspace (oaf-ui#377).
if (params.has("egress"))
  fake.egressAllowlist = [
    { target: "10.0.0.20", port: 11434, tenants: ["ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61"], route_kinds: ["provider", "key_test"], reason: "Lab Ollama" },
    { target: "10.0.8.0/24", port: 443, tenants: "all", route_kinds: ["connection", "mcp"], reason: "Office services" },
  ];
// `?inbound=<domain>`: inbound email on for that domain; `?inbound_down`: the trigger service that answers it (oaf-triggers) not answering (oaf-ui#61).
if (params.get("inbound")) fake.inboundMailDomain = params.get("inbound");
if (params.has("inbound_down")) fake.inboundEmailDown = true;
// `?inbound_refused`: the next save of the domain is refused by the service; `?inbound_failed`: it fails (review-441b).
if (params.has("inbound_refused")) fake.failNext("PUT", "/v1/operator/inbound-email", 400, "inbound_email.domain_invalid");
if (params.has("inbound_failed")) fake.failNext("PUT", "/v1/operator/inbound-email", 500, "platform.internal");
// `?origins`: the public addresses with this page's own and a second, plain-http one to remove (oaf-ui#61); with
// `&lan-first`, the plain-http one comes first, so the page's own address is not the first.
if (params.has("origins")) {
  const both = [window.location.origin, "http://oaf.lan:8080"];
  fake.publicOrigins = { api_public_origin: "https://api.acme.example", ui_origins: params.has("lan-first") ? both.reverse() : both };
}
// `?vault`: master keys with a history (active, retired, destroyed) for Server, Keys (oaf-ui#61); `=unconfirmed`: the
// active key's backup not confirmed. `&vault_waits`: the retired key still inside its retention and grace periods.
// `&vault_rotating`: a master rotation running, with rows left on the key it retired; `&vault_damaged`: three rows it
// could not re-wrap so far, the pass going on; `&vault_damaged=stopped`: only those three left, the pass ended.
if (params.has("vault")) {
  const keys = fake.seedVault({ backupConfirmed: params.get("vault") !== "unconfirmed" });
  if (params.has("vault_waits")) fake.destroyWaits.set(keys.retired, ["grace_elapsed", "retention_elapsed"]);
  else fake.pastRetention.add(keys.retired);
  if (params.has("vault_rotating")) {
    fake.rotationStep = 0;
    const stopped = params.get("vault_damaged") === "stopped";
    fake.masterRotation = { retired: keys.retired, rows_left: stopped ? 3 : 1240, started_at: "2026-12-31T09:00:00.000Z", damaged_rows: params.has("vault_damaged") ? 3 : 0 };
  }
}
// `?providers=google,microsoft`: those sign-in providers configured (oaf-ui#61).
if (params.has("providers"))
  fake.signInProviders = (params.get("providers") ?? "").split(",").filter((k): k is "google" | "microsoft" | "oidc" => k === "google" || k === "microsoft" || k === "oidc");
const upgradeCheck = params.get("upgrade_check");
if (upgradeCheck === "failed") {
  fake.lastUpgradeCheck = {
    ran_at: "2026-11-14T10:00:00.000Z",
    passed: false,
    target_version: "0.3.0",
    durations: { backup: 12.5 },
    problems: [
      { code: "insufficient_space", message_key: "upgrade_check.insufficient_space", params: { free_bytes: "1048576", required_bytes: "4194304", database_bytes: "2097152" } },
      { code: "migrate_failed", message_key: "upgrade_check.migrate_failed", params: { step: "migrate" } },
      { code: "guard_finding", message_key: "upgrade_check.guard_finding", params: { finding: "m03_vault.keys has no pinned policy" } },
    ],
  };
} else if (upgradeCheck === "passed") {
  fake.lastUpgradeCheck = { ran_at: "2026-11-14T10:00:00.000Z", passed: true, target_version: "0.3.0", durations: { backup: 12.5 }, problems: [] };
}
// ---- operator console → Platform health, Telemetry; Settings → Alerts (P2-10c) -----------------
// `?health=unreported` answers the report as the service does when no phase 2 module could be
// asked: every part `null` (and `runners: {}`), which must read "Not reported", never 0.
// `?telemetry=on` plants an enabled export. `?alert_rules` plants a watcher rule and one alert.
if (params.get("health") === "unreported") {
  fake.platformHealth = { ...fake.platformHealth, runners: {}, queue_depth: null, queue_oldest_wait_s: null, failing_boxes: null, purges_overdue: null, warnings: [] };
}
// `?versions` plants a release list like a tester with a hand-swapped api: the api reports a commit
// the release does not pin, and the runner reports nothing.
if (params.has("versions")) {
  const digest = (c: string) => `ghcr.io/openagenticframework/x@sha256:${c.repeat(64)}`;
  fake.installationVersion = {
    ...fake.installationVersion,
    release: "2026.12.8",
    pieces: [
      { name: "api", pinned_version: "0.8.7+8a39a00", pinned_image: digest("a"), reported_version: "0.8.7", reported_commit: "1da1f52" + "0".repeat(33), status: "differs" },
      { name: "runner", pinned_version: "0.0.1+2599981", pinned_image: digest("b"), reported_version: null, reported_commit: null, status: "not_reported" },
    ],
  };
}
if (params.get("telemetry") === "on") fake.telemetry = { enabled: true, endpoint: "http://otel-collector:4318", protocol: "http/protobuf" };
if (params.has("alert_rules")) {
  const rule = fake.plantAlertRule({ condition: "workflow_failed", target: ["owner", "admin"] });
  fake.plantAlert(rule, { times: 3 });
}
// `?api_keys` plants Settings → API keys (oaf-ui#23) in each state: one active and used, one that ends in nine
// days, one expired and one revoked.
if (params.has("api_keys")) {
  const day = 24 * 60 * 60_000;
  const now = Date.now();
  fake.apiKeys.plant({ name: "Nightly export", role: "builder", last_used_at: new Date(now - 2 * 60 * 60_000).toISOString() });
  fake.apiKeys.plant({ name: "CI deploy", role: "admin", expires_at: new Date(now + 9.5 * day).toISOString(), last_used_at: new Date(now - day).toISOString() });
  fake.apiKeys.plant({ name: "Old Zapier", role: "operator", expires_at: new Date(now - 30 * day).toISOString() });
  fake.apiKeys.plant({ name: "Ana's test", role: "builder", revoked: true });
}
// `?teams` plants Settings → Teams (oaf-ui#60): three more people and three teams, one of them empty.
if (params.has("teams")) {
  fake.members.push(
    { user_id: "usr_21", membership_id: "mem_21", name: "Bruno Díaz", email: "bruno@example.test", role: "builder", language: "es" },
    { user_id: "usr_22", membership_id: "mem_22", name: "Carla Ruiz", email: "carla@example.test", role: "operator", language: "es" },
    { user_id: "usr_23", membership_id: "mem_23", name: "Nina Soto", email: "nina@example.test", role: "viewer", language: "en" },
  );
  fake.teams.plant("Support", [fake.me.membership_id, "mem_21", "mem_22"]);
  fake.teams.plant("Finance", ["mem_23"]);
  fake.teams.plant("Testing");
}
// `?export=elsewhere` starts a workspace export this browser never saw (Settings → Export data, oaf-ui#60);
// `?export=fails` makes the next one end as too large.
if (params.get("export") === "elsewhere") fake.exports.plant("running");
if (params.get("export") === "fails") fake.exports.outcome = { state: "failed", error_key: "file.too_large" };
// `?usage` seeds what Settings → Usage totals: two providers, a published agent's calls (one of
// them unpriced), a workflow's call, a platform key test, and one call from forty days ago that
// only "All time" reaches. `?spend_limit=passed` adds a monthly soft limit this month's spend has
// reached; `?spend_limit=clear` one it has not. `window.__oafUsageRows(groupBy, from)` answers what
// `getUsage` answers, so a browser test can hold the screen to the API's own totals.
if (params.has("usage")) {
  const anthropic = fake.addProvider({ kind: "anthropic", name: "Anthropic prod", status: "ok" });
  const openai = fake.addProvider({ kind: "openai", name: "OpenAI spare", status: "ok" });
  const agent = fake.publishAgent({ name: "Report bot" });
  const now = new Date().toISOString();
  const ref = (v: number) => `agent:${agent.id}:${v}`;
  fake.plantUsage({ provider_id: anthropic.id, version_ref: ref(1), at: now, input_tokens: 12_000, output_tokens: 3_400, cached_tokens: 2_000, estimated_cost: "4.1250000000" });
  fake.plantUsage({ provider_id: anthropic.id, version_ref: ref(2), at: now, input_tokens: 8_500, output_tokens: 1_250, cached_tokens: 0, estimated_cost: "2.3337500000" });
  fake.plantUsage({ provider_id: openai.id, version_ref: ref(2), at: now, input_tokens: 900, output_tokens: 300, cached_tokens: 0, estimated_cost: null });
  fake.plantUsage({ provider_id: openai.id, version_ref: `workflow:wf_${"b".repeat(32)}:1`, at: now, input_tokens: 2_000, output_tokens: 500, cached_tokens: 0, estimated_cost: "0.0042000000" });
  fake.plantUsage({ provider_id: anthropic.id, version_ref: null, at: now, input_tokens: 10, output_tokens: 1, cached_tokens: 0, estimated_cost: "0.0000450000" });
  fake.plantUsage({ provider_id: anthropic.id, version_ref: ref(1), at: new Date(Date.now() - 40 * 86_400_000).toISOString(), input_tokens: 5_000, output_tokens: 1_000, cached_tokens: 0, estimated_cost: "1.5000000000" });
}
const spendLimit = params.get("spend_limit");
if (spendLimit === "passed") fake.spendLimits = [{ period: "month", amount: "5.000000", currency: "USD" }];
if (spendLimit === "clear") fake.spendLimits = [{ period: "month", amount: "500.000000", currency: "USD" }];
(window as unknown as { __oafUsageRows: FakeApi["usageRows"] }).__oafUsageRows = (groupBy, from, to) => fake.usageRows(groupBy, from, to);

// ---- export and import of definitions (oaf-ui#73) ----------------------------------------------
// `?portability` plants what a file has something to say about: a provider, the `http.get` tool, a
// key, an agent ("Reader") with two allowed hosts, its own model, a knowledge file and a note, and a
// workflow ("Digest") that calls that agent, calls the tool with the key, and holds a variable
// somebody typed by hand. So the review has a dependency, a "left out" list and a password warning,
// and the import has one connection blank and one model blank to fill.
//
// `window.__oafEmptyWorkspace()` deletes every agent and workflow and leaves the key, the provider
// and the tool: **what the install importing the file looks like.** A browser test cannot have two
// workspaces in one page, and this is the half that matters — the file carries no id, so an import
// into an install that holds none of these is the thing the issue is done when.
//
// `window.__oafDefinitions()` answers what is in the workspace now, by name, with what each draft
// ended up pointing at.
if (params.has("portability")) {
  const provider = fake.addProvider({ kind: "anthropic", name: "Anthropic here", status: "ok" });
  fake.tools.push({ tool_id: "http.get", name: "Fetch a web page", description: "Reads one page.", effect: "read", source: "builtin", schema_version: 1, connection_kind: "http_api_key", general: false });
  const key = fake.connections.plant({ name: "Billing API", kind: "http_api_key", status: "ok" });
  const reader = fake.draftAgent("Reader");
  reader.model = { provider_id: provider.id, model_name: "model-1" };
  reader.allowed_hosts = ["billing.example.test", "docs.example.test"];
  fake.plantKnowledge(reader.id, { name: "Handbook", tokens: 400 });
  fake.plantNote(reader.id, "The customer prefers email.");
  const digest = fake.workflows.draft("Digest", {
    nodes: [
      { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
      { id: "ask", kind: { slug: "agent.published", version: 1 }, settings: { agent_id: reader.id }, position: { x: 260, y: 0 }, mode: "per_item" },
      { id: "fetch", kind: { slug: "tool.call", version: 1 }, settings: { tool: { tool_id: "http.get", schema_version: 1 }, connection_id: key.id, args: { fields: { token: "'abc'" } } }, position: { x: 520, y: 0 }, mode: "per_item" },
    ],
    edges: [
      { from_node: "start", from_port: "main", to_node: "ask", to_port: "main" },
      { from_node: "ask", from_port: "main", to_node: "fetch", to_port: "main" },
    ],
  });
  fake.workflows.row(digest.id)!.settings = { allowed_hosts: [], runner_labels: [], summary_only: false, vars: { api_key: "typed-by-hand" } };
  fake.draftAgent("Lonely bot");
  (window as unknown as { __oafEmptyWorkspace(): void }).__oafEmptyWorkspace = () => {
    fake.agents.length = 0;
    fake.workflows.rows.length = 0;
  };
  (window as unknown as { __oafDefinitions(): unknown }).__oafDefinitions = () => ({
    agents: fake.agents.map((a) => ({ name: a.name, state: a.state, model: a.model, allowed_hosts: a.allowed_hosts, connections: a.connections })),
    workflows: fake.workflows.rows.map((w) => ({ name: w.name, state: w.state, vars: w.settings.vars, nodes: (w.graph.nodes ?? []).map((n) => ({ id: n.id, settings: n.settings })) })),
    connectionId: key.id,
    providerId: provider.id,
  });
}
// ---- connections (oaf-ui#13) --------------------------------------------------------------------
// `?connections` plants the workspace's Google OAuth app, five connections (one working Gmail, one
// untested GitHub token, one HTTP key that needs attention, an IMAP/SMTP mailbox that may enter the
// box, and a calendar another member created and shared with this person for reading and use), one
// shared for use only (never listed), an MCP server's `tools/list` at `https://mcp.example.test/mcp`
// and one installed extension. `?no_oauth_app` leaves the OAuth app out.
// `window.__oafCompleteOAuth()` is the fake provider's consent for the open sign-in;
// `window.__oafConnectionSecrets()` lists what the fake stored, so a test can prove a key was sent
// once and came back in nothing; `window.__oafNeedsAttention(name)` is the refresh job finding a
// revoked grant.
if (params.has("connections")) {
  const c = fake.connections;
  if (!params.has("no_oauth_app")) c.plantOAuthApp("google");
  c.plant({ name: "Support inbox", kind: "gmail", status: "ok", last_tested_at: "2026-11-10T09:00:00Z" });
  c.plant({ name: "Website repo", kind: "github_token", settings: { repository: "acme/website", base_url: null, header_name: null, imap_host: null, smtp_host: null } });
  c.plant({ name: "Billing API", kind: "http_api_key", status: "needs_attention", secret_hosts: ["billing.example.test"], last_tested_at: "2026-11-09T09:00:00Z" });
  c.plant({ name: "Office mail", kind: "imap_smtp", secret_hosts: ["imap.example.test", "smtp.example.test"] });
  c.plant({ name: "Team calendar", kind: "google_calendar", status: "ok", created_by: "usr_2", share: "read" });
  c.plant({ name: "Finance ledger", kind: "http_bearer", status: "ok", created_by: "usr_2", share: "use" });
  // `?long_name` adds one whose name is long, with a part no line can break at.
  if (params.has("long_name"))
    c.plant({ name: "The billing system of the northern region, production, billing_api_production_north_america_read_only_v2", kind: "http_api_key", status: "needs_attention" });
  c.mcpTools.set("https://mcp.example.test/mcp", ["search_docs", "create_ticket"]);
  c.plantPackage({ package: "acme-lookup", publisher: "acme", tools: ["acme.lookup"] });
  // `?mcp_server` registers that server as "Docs search", `search_docs` read-only, so its row can be measured.
  if (params.has("mcp_server")) c.plantMcpServer("Docs search", "https://mcp.example.test/mcp", ["search_docs"]);
}
// ---- secret assignments (OpenAgenticFramework#671 slice 1c) ------------------------------------
// `?assignments` plants an agent ("Forecaster"), two workflows whose `tool.call` step names the key
// "Weather API" ("Morning report", to which the key is assigned, and "Weekly digest", to which it is
// not), that restricted key (this person's own), "Partner key" (restricted, added with an API key,
// assigned to nothing), and "Old key", an HTTP key of an earlier release (unrestricted).
// `?hidden_agent` hides "Forecaster" from this person; `?readonly_agent` lets them read and not edit it.
// `window.__oafAssignments()` answers the stored assignments by connection name, and
// `window.__oafAssignmentIds()` the ids of everything planted here, by name. "Credits reporter" is a
// draft with no connection (OpenAgenticFramework#754), and `window.__oafAgentConnections(name)`
// answers the connections its stored draft binds, by connection name.
if (params.has("assignments")) {
  const c = fake.connections;
  const forecaster = fake.publishAgent({ name: "Forecaster" });
  const credits = fake.draftAgent("Credits reporter");
  // `?hidden_bound`: "Credits reporter" already binds "Their key", another member's restricted key
  // this person cannot read.
  if (params.has("hidden_bound")) {
    const theirs = c.plant({ name: "Their key", kind: "http_bearer", status: "ok", assignment_required: true, created_by: "usr_2" });
    credits.connections = [theirs.id];
  }
  // `window.__oafConnectionsDown(true)`: every read of the connections list fails, as an
  // unreachable API would, until it is called with `false`.
  let connectionsDown = false;
  fake.on("GET", "/v1/connections", (req) => (connectionsDown ? errorResponse(503, "platform.unavailable") : fake.answerUnheld(req)), Number.MAX_SAFE_INTEGER);
  (window as unknown as { __oafConnectionsDown(down: boolean): void }).__oafConnectionsDown = (down) => {
    connectionsDown = down;
  };
  const weather = c.plant({ name: "Weather API", kind: "http_api_key", status: "ok", assignment_required: true, secret_hosts: ["api.weather.example"], limits: [{ method: "GET", path: "/v1/forecast", query_keys: ["city"] }] });
  c.plant({ name: "Partner key", kind: "http_bearer", status: "ok", assignment_required: true, created_by: "key_00000000000000000000000000000007", share: "read" });
  c.plant({ name: "Old key", kind: "http_api_key", status: "ok" });
  const step = (name: string) => ({
    nodes: [
      { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" as const },
      { id: "fetch", kind: { slug: "tool.call", version: 1 }, settings: { tool: { tool_id: "http.get", schema_version: 1 }, connection_id: weather.id, args: { fields: { path: "'/v1/forecast'" } } }, position: { x: 280, y: 0 }, mode: "per_item" as const },
    ],
    edges: [{ from_node: "start", from_port: "main", to_node: "fetch", to_port: "main" }],
    name,
  });
  const { name: morningName, ...morningGraph } = step("Morning report");
  const morning = fake.workflows.draft(morningName, morningGraph);
  const { name: weeklyName, ...weeklyGraph } = step("Weekly digest");
  fake.workflows.draft(weeklyName, weeklyGraph);
  c.plantAssignment(weather.id, { target_kind: "workflow", target_id: morning.id });
  if (params.has("hidden_agent")) fake.targetAccess.set(`agent:${forecaster.id}`, "hidden");
  if (params.has("readonly_agent")) fake.targetAccess.set(`agent:${forecaster.id}`, "read");
  const weekly = fake.workflows.rows.find((w) => w.name === "Weekly digest")!;
  (window as unknown as { __oafAssignmentIds(): Record<string, string> }).__oafAssignmentIds = () => ({
    ...Object.fromEntries(c.connections.map((row) => [row.name, row.id])),
    Forecaster: forecaster.id,
    "Credits reporter": credits.id,
    "Morning report": morning.id,
    "Weekly digest": weekly.id,
  });
  (window as unknown as { __oafAssignments(): Record<string, string[]> }).__oafAssignments = () =>
    Object.fromEntries(c.connections.map((row) => [row.name, (c.assignments.get(row.id) ?? []).map((a) => `${a.target_kind}:${a.target_id}`)]));
  (window as unknown as { __oafAgentConnections(name: string): string[] }).__oafAgentConnections = (name) =>
    (fake.agents.find((a) => a.name === name)?.connections ?? []).map((id) => c.connections.find((row) => row.id === id)?.name ?? id);
}
(window as unknown as { __oafCompleteOAuth(): string | null }).__oafCompleteOAuth = () => fake.connections.completeOAuth();
(window as unknown as { __oafConnectionSecrets(): string }).__oafConnectionSecrets = () => JSON.stringify([...fake.connections.storedSecrets.values()]);
(window as unknown as { __oafNeedsAttention(name: string): void }).__oafNeedsAttention = (name) => {
  const row = fake.connections.connections.find((x) => x.name === name);
  if (row) fake.connections.markNeedsAttention(row.id);
};

// ---- M17 step 6, the runner check ---------------------------------------------------------------
// `?runner=<code>,<code>` makes the check find those problems; `?runner=unavailable` makes the
// runner unreachable, which is a 503 and not a failing check. The default is a host where
// isolation works, which is what the first-run flow needs to reach Home.
//
// `window.__oafSetRunnerProblems([...])` changes it **while the page is up**, which is the only way
// a browser test can prove "Run the check again" is a real retry: the operator fixes the host and
// runs it again, in one page, with nothing reloaded.
const runnerParam = params.get("runner");
if (runnerParam === "unavailable") fake.runnerUnavailable = true;
else if (runnerParam) fake.runnerProblems = runnerParam.split(",").filter(Boolean) as FakeRunnerProblemCode[];
(window as unknown as { __oafSetRunnerProblems(codes: string[]): void }).__oafSetRunnerProblems = (codes) => {
  fake.runnerUnavailable = codes.includes("unavailable");
  fake.runnerProblems = codes.filter((c) => c !== "unavailable") as FakeRunnerProblemCode[];
};

// `FakeApi` answers inside the page, so its calls are not requests Playwright can see.
// `window.__oafRequests()` lists them as `METHOD /path`, for a test that a screen made no read.
(window as unknown as { __oafRequests(): string[] }).__oafRequests = () => fake.requests.map((r) => `${r.method} ${r.path}`);
// The whole address of each call, query included, and the credential kind each presented, for a
// test that a link's credential travelled as a bearer and never in an address.
(window as unknown as { __oafRequestUrls(): string[] }).__oafRequestUrls = () => fake.requests.map((r) => `${r.method} ${r.path}?${r.query.toString()}`);
(window as unknown as { __oafBearers(): string[] }).__oafBearers = () => fake.requests.map((r) => r.headers.get("authorization") ?? "");
// ---- M17 first run -----------------------------------------------------------------------------
// `?setup=<n>` puts the installation back to first run with the printed link's token live, `n`
// being the last step already finished. The state then has to outlive a page load, because the one
// thing the setup wizard must get right is resuming at the first unfinished step after a reload or
// a restart of the API (Review Focus 4) — and a fake that is rebuilt from the query string every
// time could only ever answer with the step the test asked for.
//
// So the fake's **installation** state is kept in `sessionStorage` under one key: a reload rebuilds
// the page and the fake, restores what a database would have held, and loses what a process would
// have. `window.__oafRestartApi()` throws away the volatile half without a reload, which is what
// `restartApi()` in `e2e/setup.spec.ts` calls.
//
// Nothing of the application's own goes in here, and nothing secret-shaped: the access token lives
// in the session holder's memory and nowhere else (`test_access_token_never_written_to_local_or_
// session_storage`), and `installationSnapshot` leaves behind account passwords, the setup link's
// token, backup passphrases (a digest stands in) and provider keys, for the same reason a database
// would hold only a hash.
const SNAPSHOT_KEY = "oaf.dev.installation";
let restarts = 0;
const setupThrough = params.get("setup");
if (setupThrough !== null) {
  const saved = sessionStorage.getItem(SNAPSHOT_KEY);
  if (saved) {
    fake.restoreInstallation(saved);
  } else {
    fake.openFirstRun({ through: Number(setupThrough) as 1 | 2 | 3 | 4 | 5 | 6 | 7, token: params.get("setup_token") ?? FAKE_SETUP_TOKEN });
    // `&second_factor_expired`: the operator's last code is older than the step-up window, so the
    // next step recorded is refused `auth.step_up_required` until a new code is given (oaf-ui#265).
    if (params.has("second_factor_expired")) fake.stepUpDone = false;
    // `&unreachable=<url>`: an address the runner refuses until an egress allowlist entry names it; `&down=<url>`: one
    // that stays unreachable whatever the list says, as a provider that is not running (oaf-ui#377).
    for (const url of params.getAll("unreachable")) fake.unreachableBaseUrls.add(url);
    for (const url of params.getAll("down")) fake.downBaseUrls.add(url);
    sessionStorage.setItem(SNAPSHOT_KEY, fake.installationSnapshot());
  }
  // Every answered call may have changed the installation, so the snapshot is written after each
  // one rather than at points somebody has to remember to add.
  const inner = fake.fetch;
  const persisting: typeof fake.fetch = async (input, init) => {
    const response = await inner(input, init);
    sessionStorage.setItem(SNAPSHOT_KEY, fake.installationSnapshot());
    return response;
  };
  (fake as { fetch: typeof fake.fetch }).fetch = persisting;
  (window as unknown as { __oafRestartApi(): number }).__oafRestartApi = () => {
    // What a restart costs: the process's memory. The database (the snapshot) is untouched.
    sessionStorage.setItem(SNAPSHOT_KEY, fake.installationSnapshot());
    fake.liveTokens.clear();
    fake.lastToken = null;
    return ++restarts;
  };
}

// ---- M01 provider sign-in ----------------------------------------------------------------------
// `?provider_login` makes the whole round trip drivable in a browser, which is the only place the
// part that matters happens: `login/start` answers with an address **on this origin** instead of a
// real identity provider's, so clicking a provider button replaces this document exactly as the
// provider's redirect would, and the page it comes back to is a new one with a new fake.
//
// What crosses that gap is the verifier in `sessionStorage` and nothing else. So the returning page
// binds the handoff code to the hash of the verifier the browser kept — which is what
// `handleProviderCallback` does on the server, and which a code planted by hand could not model:
// it would be accepted whether or not the browser had ever started the attempt.
const HANDOFF_CODE = "hc_e2e";
if (params.has("provider_login")) {
  const back = new URLSearchParams(params);
  back.set("returned", "");
  back.set("at", `/auth/callback#code=${HANDOFF_CODE}`);
  const redirectUrl = `${window.location.pathname}?${back.toString()}`;
  fake.on("POST", "/v1/auth/login/start", () => new Response(JSON.stringify({ redirect_url: redirectUrl }), { status: 200, headers: { "content-type": "application/json" } }), Infinity);
}

// `?migration_tests` (oaf-ui#126): the first published agent and the first published workflow get two
// tests each, which a move to the current release runs on its candidate (one will fail). Followed in
// Versions; `window.__oafMigrationTestsDone()` finishes them, each with an outcome and a run to link.
if (params.has("migration_tests")) {
  const contains = [{ type: "contains" as const, path: "answer", text: "Re:", case_sensitive: false }];
  const agent = fake.agents.find((a) => a.state === "published");
  const agentTests = agent ? ["Greets the customer", "Routes billing questions"].map((name) => fake.plantAgentTest(agent.id, { name, input: { message: name }, assertions: contains })) : [];
  if (agent) fake.agentMigrationTests = { tests: agentTests, failing: agentTests.slice(0, 1), state: "not_run" };
  const flow = fake.workflows.rows.find((w) => w.state === "published");
  const flowTests = flow ? ["Quiet week", "Busy week"].map((name) => fake.workflowSamples.plantTest(flow.id, { name, input: {}, node_id: null, assertions: contains })) : [];
  if (flow) fake.workflows.migrationTests = { tests: flowTests.map((t) => t.id), failing: flowTests.slice(0, 1).map((t) => t.id), state: "not_run" };
  (window as unknown as { __oafMigrationTestsDone(): void }).__oafMigrationTestsDone = () => {
    const now = new Date().toISOString();
    if (agent && fake.agentMigrationTests) {
      fake.agentMigrationTests.state = "done";
      agentTests.forEach((testId, n) => {
        const runId = fake.plantRun({ agentId: agent.id, outcome: n === 0 ? "failed" : "succeeded" });
        fake.runs.get(runId)!.run.definition.test_snapshot_id = "tsnap_migration";
        fake.agentTestResults.push({ id: `atr_m${n}`, agent_id: agent.id, test_id: testId, run_id: runId, draft_revision: null, version: null, status: n === 0 ? "failed" : "passed", details: [], created_at: now, completed_at: now });
      });
    }
    if (flow && fake.workflows.migrationTests) {
      fake.workflows.migrationTests.state = "done";
      flowTests.forEach((test, n) => {
        const runId = fake.plantRun({ outcome: n === 0 ? "failed" : "succeeded" });
        fake.workflowSamples.results.push({ id: `wtr_m${n}`, test_id: test.id, run_id: runId, test_snapshot_id: "tsnap_migration", passed: n !== 0, failures: n === 0 ? ["testformat.field_mismatch"] : [], created_at: now });
      });
    }
  };
}

// `?already_current` (oaf-ui#358): every move to the current release is refused the way the service
// refuses a version that is already on it (`request.validation`, `details.field = "target_generation"`).
if (params.has("already_current")) {
  const refusal = { status: 422, code: "request.validation", details: { field: "target_generation" } };
  fake.agentMigrationRefusal = refusal;
  fake.workflows.migrationRefusal = refusal;
}

// `?current_release` (oaf-ui#358): the versions lists say which release the server runs now
// (`current_release_generation`), as a server from oaf-api#210 does. Version 1 of the first agent and
// workflow has none recorded, so it is offered the move; the version a move makes is on the current
// release and is not.
if (params.has("current_release")) fake.currentReleaseGeneration = FAKE_CURRENT_GENERATION;

// `?hold_version_read` (oaf-ui#340): every read of a published version waits for
// `window.__oafReleaseVersionRead()`, so a spec can type and press Send before the agent page knows
// whether that version remembers the conversation.
if (params.has("hold_version_read")) {
  const inner = fake.fetch;
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  (fake as { fetch: typeof fake.fetch }).fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (/\/v1\/agents\/[^/]+\/versions\/\d+$/.test(url.pathname)) await gate;
    return inner(input, init);
  };
  (window as unknown as { __oafReleaseVersionRead(): void }).__oafReleaseVersionRead = () => release();
}
// `?hold_run_start` (oaf-ui#99): every `POST /v1/runs` waits for `window.__oafReleaseRunStart()`, so a spec
// can see a slow start, press Cancel run, and then let the id come back.
if (params.has("hold_run_start")) {
  const inner = fake.fetch;
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  (fake as { fetch: typeof fake.fetch }).fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = (input instanceof Request ? input.method : init?.method) ?? "GET";
    if (method.toUpperCase() === "POST" && /\/v1\/runs$/.test(url.pathname)) await gate;
    return inner(input, init);
  };
  (window as unknown as { __oafReleaseRunStart(): void }).__oafReleaseRunStart = () => release();
}
// `?run_card_files` (oaf-ui#174): every run started from the page keeps a CSV, so a run's live card (Run tab,
// agent Chat, Run agent) has a file to list once it ends; `?run_card_files=5` keeps five, more than the card lists.
if (params.has("run_card_files")) {
  const count = Math.max(1, Number(params.get("run_card_files")) || 1);
  const inner = fake.fetch;
  (fake as { fetch: typeof fake.fetch }).fetch = async (input, init) => {
    const response = await inner(input, init);
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = (input instanceof Request ? input.method : init?.method) ?? "GET";
    // A run, a workflow's draft test run, or a trigger's test: each answers the new run's id.
    if (method.toUpperCase() === "POST" && /\/v1\/(runs|workflows\/[^/]+\/test-runs|triggers\/[^/]+\/test)$/.test(url.pathname) && response.ok) {
      const body = (await response.clone().json()) as { id?: string; run_id?: string };
      const id = body.run_id ?? body.id!;
      const names = ["tickets-week-52.csv", "overdue.csv", "summary.md", "chart.png", "raw-export.json"];
      for (let n = 0; n < count; n++) fake.plantRunFile(id, { name: names[n % names.length], size: [18_400, 2_100, 3_700, 64_000, 212_000][n % 5] });
    }
    return response;
  };
}
// The screens route on the address, so the harness puts the address where the test asks. The
// document itself stays the one Vite served; only the path and fragment the app reads change.
const at = params.get("at");
// A fragment on the harness's own address is kept when `at` names none: it is how a test hands the
// page an approval link without the value ever being part of a query string.
if (at) window.history.replaceState(null, "", at.includes("#") ? at : `${at}${window.location.hash}`);
// A reload would load that address, which is the app and not this harness: a test would end on Sign
// in. So a lazy screen whose import fails shows its error boundary here instead (oaf-ui#329).
// `?chunk_reload` keeps the app's reload-once recovery, for the spec that proves it (oaf-ui#126,
// `e2e/stale-chunk.spec.ts`); its pages keep the harness's own address (`path=`, not `at=`).
if (!params.has("chunk_reload")) neverReloadOnFailedImport();

const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
const root = createRoot(document.getElementById("root")!);

async function start(): Promise<void> {
  // As `main.tsx` does: the page's language catalogue is in before the first render (oaf-ui#13).
  await loadLanguage(i18n.language as Language);
  // Each load is a new fake, and a signed-in one stands for a browser holding a refresh cookie,
  // which in a real browser only a sign-in that left the session hint can have set. localStorage
  // outlives the load, so without this a signed-out page visited earlier in the same test would
  // keep this one from resuming (oaf-ui#143, A15).
  if (fake.refreshCookie) localStorage.setItem(SESSION_HINT_KEY, "1");
  // Before the root draws, because the root spends the code in its boot: a code registered one
  // render later would already have been refused.
  const verifier = params.has("returned") ? sessionStorage.getItem(VERIFIER_KEY) : null;
  if (verifier) await fake.issueHandoffCodeForVerifier(HANDOFF_CODE, verifier);

  if (signedOut || setupThrough !== null || params.has("returned") || enrolmentRequired) {
    root.render(
      <StrictMode>
        <Providers session={session}>
          <Routes session={session} apiBaseUrl={fake.baseUrl} />
        </Providers>
      </StrictMode>,
    );
    return;
  }
  await session.resume();
  root.render(
    <StrictMode>
      <Providers session={session}>
        <AppShell>{params.has("canvas_perf") ? <CanvasPerf /> : params.has("canvas") ? <CanvasDemo variant={params.get("canvas") ?? ""} /> : params.has("layout") ? <LayoutDemo variant={params.get("layout") ?? ""} /> : params.has("screens") ? <Screens /> : (
            // In the viewer's technical level, as every page is: `&technical_level=technical` opens the technical layers.
            <TechnicalLevelProvider>
              <Gallery />
            </TechnicalLevelProvider>
          )}
        </AppShell>
      </Providers>
    </StrictMode>,
  );
}

void start();

/** `?screens`: the real signed-in pages instead of the gallery, for the per-screen axe check. */
function Screens() {
  const current = usePath();
  return <ShellRoutes path={params.get("path") ?? current} />;
}
