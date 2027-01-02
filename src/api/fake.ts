// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * FakeApi (M16 section 6): a fake transport for the generated client. Screens and the shell are
 * tested against it before their module's real API exists. It records every request, answers the
 * auth endpoints from an in-memory session, streams scripted run events and can be told to fail.
 */
import { FakeAccess } from "./fake.access";
import { FakeAgentAssistant } from "./fake.agentAssistant";
import { FakeConnections, type FakeTarget } from "./fake.connections";
import { FakeDefinitions, type ExportableAgent } from "./fake.definitions";
import { FakeNotifications, NOTIFICATION_SETTINGS_MANAGE } from "./fake.notifications";
import { FakeApiKeys } from "./fake.apiKeys";
import { FakeExports } from "./fake.exports";
import { FakeTeams } from "./fake.teams";
import { FakeApis } from "./fake.apis";
import { FakeStarters } from "./fake.starters";
import { FakeWorkflowAssistant } from "./fake.workflowAssistant";
import { FakeWorkflowSamples } from "./fake.workflowSamples";
import { FAKE_NODE_KINDS, FakeWorkflows, migrationTestsRefusal, type MigrationTests } from "./fake.workflows";
import type { ScriptEntry } from "./fake.workflowRuns";
import { checkAgentWaits, checkStepList, isStep, isStepEvent, recordShapeFailure, stepsOf, type Step, type StepSeed } from "./fake.steps";
import type { WorkflowGraph } from "../ds/canvas/graph";
import { checkValue } from "../screens/m08/schemaCheck";
import { newId } from "./ids";
import { fnv1a, robotFeatures, robotKey, splitmix32 } from "../ds/avatar/robot";
import { sha256Hex } from "./sha256";
import { RUN_STATUSES, isRunOver } from "./runs";
import type { components } from "./schema";
import type { LiveVersionFields } from "./liveVersion";
import { addressOf, admits, neverAllowed, normalTarget, OFFERED_ROUTE_KINDS, publicAddress, sameAddress, type EgressEntry } from "./egress";

type Schemas = components["schemas"];
type PendingSchemas = Schemas;
export type FakeMe = Schemas["CurrentUser"];
export type FakeMembership = Schemas["MyMembership"];
export type FakeTenant = Schemas["TenantState"];
export type FakeProvider = Schemas["Provider"];
export type FakeProviderWithTest = Schemas["ProviderWithTest"];
export type FakeRoleView = Schemas["RoleView"];
export type FakeProviderKind = FakeProvider["kind"];
export type FakeSetupStatus = Schemas["SetupStatus"];
export type FakeStepState = Schemas["StepStatus"]["state"];
export type FakeMasterKeyInfo = Schemas["MasterKeyInfo"];
export type FakeModel = Schemas["ModelInfo"];
/**
 * An agent as the fake keeps it. `input_schema` (M06, OpenAgenticFramework#593) is not in the pinned
 * document yet; the fake carries it so the Run form is tested before the pin moves.
 */
export type FakeAgent = PendingSchemas["Agent"] & Partial<LiveVersionFields> & { input_schema?: Record<string, unknown> | null };
export type FakeRun = PendingSchemas["Run"];
export type FakeRunStatus = FakeRun["status"];
export type FakeRunEvent = PendingSchemas["RunEvent"];
export type FakeThread = PendingSchemas["Thread"];
export type FakeThreadMessage = PendingSchemas["ThreadMessage"];
export type FakeUpgradeCheck = PendingSchemas["LastUpgradeCheck"];
export type FakeRunnerCheck = PendingSchemas["RunnerCheckReport"];
export type FakeFile = Schemas["FileMeta"];
export type FakeNote = Schemas["Note"];
export type FakeKnowledgeSource = Schemas["KnowledgeSource"];
export type FakeKnowledgeSet = Schemas["KnowledgeSet"];
export type FakeAgentTest = Schemas["AgentTest"];
export type FakeAgentTestResult = Schemas["AgentTestResult"];
export type FakeHealthReport = Schemas["HealthReport"];
export type FakeTelemetrySettings = Schemas["TelemetrySettings"];
export type FakeAlertRule = Schemas["AlertRule"];
export type FakeAlert = Schemas["Alert"];
export type FakeUsageRow = Schemas["UsageRow"];
export type FakeSpendLimit = Schemas["SpendLimit"];
/** One LLM call as M4 stores it, cut down to what `getUsage` totals. */
export interface FakeUsageRecord {
  provider_id: string;
  /** The run's trusted `version_ref` (`agent:agt_…:3`), or `null` for a platform key test. */
  version_ref: string | null;
  at: string;
  input_tokens: number;
  output_tokens: number;
  cached_tokens: number;
  /** A decimal string, or `null` when the call could not be priced (it then adds nothing). */
  estimated_cost: string | null;
}
export type FakeRunnerProblemCode = PendingSchemas["RunnerCheckProblem"]["code"];
export type FakePendingAction = Schemas["PendingAction"];
export type FakeHostGrant = Schemas["HostGrant"];
export type FakeWebAccessMode = Schemas["WebAccessSettings"]["mode"];
const WEB_ACCESS_MODES: readonly FakeWebAccessMode[] = ["any_public", "ask", "listed_only", "none"];
export type FakeWorkspaceSummary = Schemas["WorkspaceSummary"];
export type FakePublicOrigins = Schemas["PublicOrigins"];
/** One account as the operator's directory knows it: the account and its memberships by tenant id. */
export interface FakeDirectoryUser {
  id: string;
  name: string;
  email: string;
  state: "active" | "unverified" | "disabled";
  two_factor_enrolled: boolean;
  last_sign_in_at: string | null;
  memberships: { tenant_id: string; role: string }[];
}
export type FakeLock = Schemas["Lock"];
export type FakeTrigger = Schemas["Trigger"];
export type FakeTool = Schemas["ToolSummary"];
export type FakeMember = Schemas["Member"];
export type FakeAgentVersion = Schemas["AgentVersion"];
/** An agent's ETag as oaf-api#209 writes it: the draft revision and the first 16 hex of sha256 of the seed. */
export function robotTag(revision: number, seed: string): string {
  return `"${revision}-${sha256Hex(seed).slice(0, 16)}"`;
}

/** The generation a migrated version is frozen against in this fake (OpenAgenticFramework#35). */
export const FAKE_CURRENT_GENERATION = `sha256:${"a".repeat(64)}`;
export type FakeConversation = Schemas["Conversation"];
export type FakeTurn = Schemas["Turn"];
export type FakeOnboardingProfile = Schemas["OnboardingProfile"];
export type FakeModelDefaults = Schemas["ModelDefaults"];
export type FakeAssistantStatus = Schemas["NeedsProvider"] | Schemas["ModelCannotUseTools"] | Schemas["Ready"];

/** M17's seven first-run steps (contract section 3, *Step order and what completes each*). */
export const SETUP_STEPS = [1, 2, 3, 4, 5, 6, 7] as const;
export type SetupStepNumber = (typeof SETUP_STEPS)[number];

/** M04 catalogue: the protocol each kind speaks, and which kinds are addressed by a URL. */
const PROTOCOL_BY_KIND: Record<FakeProviderKind, FakeProvider["protocol"]> = {
  anthropic: "anthropic_messages",
  openai: "openai_chat",
  openrouter: "openai_chat",
  bedrock: "bedrock_converse",
  gemini: "gemini",
  ollama: "openai_chat",
  openai_compatible: "openai_chat",
};

const NEEDS_BASE_URL = new Set<string>(["ollama", "openai_compatible"]);

/**
 * What the first admin's session may call before it has confirmed two-factor enrolment (M01's
 * first-admin exception). `/v1/auth/*` is handled before this check, so `logout` is already past.
 */
const FIRST_ADMIN_ALLOWED = new Set<string>(["GET /v1/me", "POST /v1/me/two-factor", "POST /v1/me/two-factor/confirmation", "GET /v1/setup"]);

/**
 * What a **member** of a workspace that requires two-factor may call before they have enrolled
 * (oaf-api#122, oaf-ui#56): reading their own profile and the two enrolment calls. `/v1/auth/*` is
 * handled before this check, so refresh and logout are already past — which is what lets the
 * enrolment screen offer a way out without enrolling.
 *
 * Narrower than `FIRST_ADMIN_ALLOWED` by `getSetupStatus`, which is not an exception of either: it
 * is answered before any credential is looked at.
 */
const ENROLMENT_ALLOWED = new Set<string>(["GET /v1/me", "POST /v1/me/two-factor", "POST /v1/me/two-factor/confirmation"]);

/** One agent's draft as `exportDefinitions` reads it: the fields a definition document carries. */
function exportableAgent(agent: FakeAgent): ExportableAgent {
  return {
    id: agent.id,
    name: agent.name,
    prompt: agent.prompt,
    purpose: agent.purpose,
    role: agent.role,
    guidelines: agent.guidelines,
    background_knowledge: agent.background_knowledge,
    allowed_hosts: agent.allowed_hosts ?? [],
    connections: agent.connections ?? [],
    child_agents: agent.child_agents ?? [],
    tools: (agent.tools ?? []).map((t) => ({ tool_id: t.tool_id, schema_version: t.schema_version, approval_off: t.approval_off, safe_after_untrusted: t.safe_after_untrusted })),
    model: agent.model ?? null,
    fallback: agent.fallback ?? "use_tenant",
    memory: agent.memory,
    engine_settings: { ...(agent.engine_settings as Record<string, unknown> | undefined) },
    specialisation: agent.specialisation,
    summary_only: agent.summary_only,
    long_lived: agent.long_lived,
    runner_labels: agent.runner_labels ?? [],
  };
}

/**
 * `listRoles` as M01 answers it: every role with the actions its role grant alone allows. Only the
 * actions these screens ask about are listed; the fake is not the authorization model.
 */
// `note.delete` (oaf-api#481) and `agent.test` (oaf-api#491) are `min_role="builder"` too.
/** M18 `file.pin` and `file.delete` (builder, oaf-api `m18_files/service.py` ACTIONS): Keep and Delete on a run's files. */
const FILE_BUILDER = ["file.pin", "file.delete"];
const AGENT_BUILDER = [...FILE_BUILDER, "agent.edit", "agent.publish", "agent.stop", "agent.delete", "agent.copy", "note.delete", "agent.test", "pending_action.answer"];
/**
 * M11's actions (contract section 3, *Actions*): `trigger.read` viewer, `trigger.test` operator,
 * `trigger.edit` builder; and M06's `agent.run` (operator), which `createTrigger` also asks for.
 */
const TRIGGER_VIEWER = ["trigger.read", "agent.read"];
const TRIGGER_OPERATOR = [...TRIGGER_VIEWER, "trigger.test", "agent.run", "thread.append"];
const TRIGGER_BUILDER = [...TRIGGER_OPERATOR, "trigger.edit"];
/** M15's actions, all `min_role="viewer"` in the kernel's registry: everybody has an assistant. */
const ASSISTANT = ["assistant.read", "assistant.converse", "assistant.profile"];
/** M15 `assistant.settings.manage` (`min_role="admin"`, OpenAgenticFramework#572): acting without asking. */
const ASSISTANT_ADMIN = [...ASSISTANT, "assistant.settings.manage", "assistant.build_settings"];
/** M15 `assistant.build_settings` (`min_role="builder"`, OpenAgenticFramework#591): the per-build switch. */
const ASSISTANT_BUILDER = [...ASSISTANT, "assistant.build_settings"];
// M08's actions (`oaf_kernel.contracts.m08_workflows.ACTIONS`): `workflow.read` from viewer up,
// `workflow.edit`, `workflow.publish` and `workflow.delete` from builder up, and
// `workflow.lock_takeover` from admin up.
const WORKFLOW_BUILDER = ["workflow.read", "workflow.edit", "workflow.publish", "workflow.delete"];
/**
 * M05's actions (`oaf_kernel.contracts.m05_tools.ACTIONS`): `tool.read` viewer; `connection.read`,
 * `.use`, `.manage`, `.hosts`, `mcp_server.manage` and `openapi_import.manage` builder;
 * `connection.enters_box`, `oauth_app.manage` and `api_catalogue.manage` admin.
 */
const M05_BUILDER = ["connection.read", "connection.use", "connection.manage", "connection.hosts", "mcp_server.manage", "openapi_import.manage"];
const M05_ADMIN = [...M05_BUILDER, "connection.enters_box", "oauth_app.manage", "api_catalogue.manage"];
/** M3's secrets and M13's activity log, `min_role="admin"`. */
const ADMIN_ONLY = ["secret.read", "secret.create", "secret.delete", "audit.read"];
const ROLE_ACTIONS: Record<FakeMe["role"], string[]> = {
  viewer: ["provider.read", ...ASSISTANT, ...TRIGGER_VIEWER, "workflow.read"],
  operator: ["provider.read", ...ASSISTANT, ...TRIGGER_OPERATOR, "workflow.read"],
  // M06's `agent.edit` (which `createAgent` also checks), `agent.publish`, `agent.stop`,
  // `agent.delete` and `agent.copy` are `min_role="builder"` in the kernel's registry.
  builder: ["provider.read", ...M05_BUILDER, ...ASSISTANT_BUILDER, ...AGENT_BUILDER, ...TRIGGER_BUILDER, ...WORKFLOW_BUILDER],
  // M13's `alert.read`, `alert_rule.manage` and `usage.read` are all `min_role="admin"` in the
  // kernel's registry, and so is M06's `agent.lock_takeover` (oaf-api `m06_agents.service.TAKEOVER`).
  // M13's `notification_settings.manage` (the Mattermost adapter, P4S-31) is `min_role="admin"` too.
  admin: ["provider.read", "provider.manage", ...ADMIN_ONLY, ...M05_ADMIN, "alert.read", "alert_rule.manage", "usage.read", NOTIFICATION_SETTINGS_MANAGE, ...ASSISTANT_ADMIN, ...AGENT_BUILDER, "agent.lock_takeover", ...TRIGGER_BUILDER, ...WORKFLOW_BUILDER, "workflow.lock_takeover"],
  owner: ["provider.read", "provider.manage", ...ADMIN_ONLY, ...M05_ADMIN, "tenancy.delete", "tenancy.export", "alert.read", "alert_rule.manage", "usage.read", NOTIFICATION_SETTINGS_MANAGE, ...ASSISTANT_ADMIN, ...AGENT_BUILDER, "agent.lock_takeover", ...TRIGGER_BUILDER, ...WORKFLOW_BUILDER, "workflow.lock_takeover"],
};

export interface RecordedRequest {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Headers;
  credentials: RequestCredentials;
  body: unknown;
  /** The body as sent, byte for byte: what a webhook signature covers. */
  raw?: string;
}

export interface ScriptedEvent {
  id: string;
  event?: string;
  data: unknown;
}

type Handler = (req: RecordedRequest) => Response | Promise<Response>;

interface Override {
  method: string;
  path: string;
  times: number;
  handler: Handler;
}

interface StreamScript {
  events: ScriptedEvent[];
  /** Close the connection after this many events have been sent on the first connection. */
  dropAfter?: number;
  /** Expire the token the first connection used when it drops, so the reconnect needs a refresh. */
  expireOnDrop?: boolean;
}

/**
 * What a run of the slice's agent does, one step per poll of its events (M09 section 4's event
 * table). Each step is the events that happened and the status they left the run in, so a screen
 * polling `listRunEvents` sees the states in the order a real run passes through them — which is the
 * whole of what `ask_agent_and_see_answer_live` measures. Step 0 is "nothing has happened yet".
 */
interface RunStep {
  status: FakeRunStatus;
  events: { type: string; payload: Record<string, unknown> }[];
}

/** The answer the scripted run produces, so a test can assert the panel shows what came back. */
export const FAKE_RUN_ANSWER = "Lima is the capital of Peru.";

/** The reason a scripted failing run ends with: a real M04 code, not one invented for a fixture. */
/**
 * What the fake assistant suggests building once onboarding is over (M15, OpenAgenticFramework#569),
 * made from the person's answers as a model would: the third answer says what to take off their
 * plate, and words about a schedule or something arriving make it a workflow rather than an agent.
 */
export function fakeSuggestion(answers: readonly string[]): NonNullable<FakeOnboardingProfile["suggestion"]> {
  const goal = (answers[2] ?? answers.at(-1) ?? "everyday questions").trim().replace(/[.!?]+$/, "");
  const workflow = /\b(every (day|morning|week)|schedule|daily|weekly|when .+ arrives?)\b/i.test(answers.join(" "));
  const kind = workflow ? "workflow" : "agent";
  const title = `${workflow ? "A workflow that handles" : "An agent that helps with"} ${goal}`.slice(0, 120);
  const request = `Build ${workflow ? "a workflow" : "an agent"} that helps with ${goal}. What I told you: ${answers.join(" / ")}`.slice(0, 2000);
  return { kind, title, request };
}

/** The fake assistant's onboarding questions (more than five, so the limit is what stops it). */
export const FAKE_ONBOARDING_QUESTIONS = [
  "What kind of work do you do?",
  "How comfortable are you with technical settings?",
  "What would you like an agent to take off your plate?",
  "Which tools do you use every day?",
  "Who else on your team will use it?",
  "Anything else I should know?",
] as const;

/** The text parts of a stored message, joined. */
function textOf(message: { parts: readonly { type?: string; text?: string }[] }): string {
  return message.parts.map((p) => (p.type === "text" ? (p.text ?? "") : "")).join("");
}

export const FAKE_RUN_FAILURE_CODE = "provider.unreachable";

/**
 * The pull request the slice 2 run opens (plan section 1, step 4): what `git.open_pull_request`
 * returned and `run.output.produced` carries as `data.pull_request`.
 */
export const FAKE_PULL_REQUEST = {
  number: 7,
  url: "https://github.com/acme/demo/pull/7",
  branch: "oaf/run-0000001a",
  head_sha: "a".repeat(40),
} as const;

/** The answer the slice 2 run ends with. */
export const FAKE_TOOLS_ANSWER = "Added HELLO.md and opened a pull request.";

/**
 * How a run ends: `succeeded` and `failed` are the thin slice's agent; `tools` is slice 2's (an agent
 * with tools that edits a repository and opens a pull request, S15's event shapes).
 */
export type FakeRunOutcome = "succeeded" | "failed" | "tools" | "cancelled" | "waits" | "timed_out";

function toolCall(tool_id: string, input: Record<string, unknown>, result: { output: Record<string, unknown> } | { error: { code: string; message: string } }, untrusted: boolean) {
  return { type: "run.tool_call.completed", payload: { tool_id, schema_version: 1, input, ...result, untrusted } };
}

/** M06 #601: `input` with each absent top-level key the schema gives a `default` filled in. */
function withInputDefaults(schema: Record<string, unknown> | null | undefined, input: Record<string, unknown>): Record<string, unknown> {
  const properties = schema?.properties;
  if (typeof properties !== "object" || properties === null) return input;
  const filled = { ...input };
  for (const [key, sub] of Object.entries(properties as Record<string, unknown>)) {
    if (key in filled || typeof sub !== "object" || sub === null || !("default" in sub)) continue;
    filled[key] = structuredClone((sub as { default: unknown }).default);
  }
  return filled;
}

function runScript(outcome: FakeRunOutcome, answer: string = FAKE_RUN_ANSWER): RunStep[] {
  const common: RunStep[] = [
    { status: "queued", events: [{ type: "run.run.queued", payload: {} }] },
    { status: "running", events: [{ type: "run.run.starting", payload: { attempt: 1, fencing: 1 } }, { type: "run.run.started", payload: { box_id: "box_1" } }] },
    { status: "running", events: [{ type: "run.engine.started", payload: { engine: "eng_platform", engine_version: "1", model: "model-1" } }] },
  ];
  if (outcome === "tools") {
    const llm = { type: "run.llm_call.completed", payload: { provider: "prv_1", requested_model: "model-1", latency_ms: 420 } };
    return [
      ...common,
      {
        status: "running",
        events: [
          llm,
          toolCall("files.list", { path: "." }, { output: { paths: ["README.md"] } }, true),
          { type: "run.input.marked_untrusted", payload: { source: "tool_result", ref: "files.list" } },
        ],
      },
      {
        status: "running",
        events: [
          llm,
          // A failed call goes back to the agent and the run carries on (M07 rule 3); its `message` is
          // for the agent, never for the page.
          toolCall("files.read", { path: "../outside.txt" }, { error: { code: "tool.path_outside_workspace", message: "path escapes the checkout" } }, true),
          toolCall("files.write", { path: "HELLO.md", content: "hello\n" }, { output: { path: "HELLO.md", bytes: 6 } }, false),
        ],
      },
      {
        status: "running",
        events: [
          llm,
          toolCall("git.open_pull_request", { title: "Add HELLO.md", body: "Says hello." }, { output: { ...FAKE_PULL_REQUEST } }, true),
          { type: "run.output.produced", payload: { answer: FAKE_TOOLS_ANSWER, data: { pull_request: { ...FAKE_PULL_REQUEST } }, file_ids: [] } },
        ],
      },
      {
        status: "succeeded",
        events: [
          { type: "run.engine.finished", payload: { usage: { input_tokens: 40, output_tokens: 22 } } },
          { type: "run.run.succeeded", payload: {} },
        ],
      },
    ];
  }
  if (outcome === "succeeded") {
    return [
      ...common,
      { status: "running", events: [{ type: "run.output.produced", payload: { answer, file_ids: [] } }] },
      {
        status: "succeeded",
        events: [
          { type: "run.engine.finished", payload: { usage: { input_tokens: 12, output_tokens: 8 } } },
          { type: "run.run.succeeded", payload: { answer } },
        ],
      },
    ];
  }
  if (outcome === "cancelled") {
    return [...common, { status: "cancelled", events: [{ type: "run.run.cancelled", payload: {} }] }];
  }
  if (outcome === "timed_out") {
    // Stopped by its longest-run-time limit: the event names the limit, as the service's does.
    return [...common, { status: "timed_out", events: [{ type: "run.run.timed_out", payload: { limit: "max_run_time" } }] }];
  }
  if (outcome === "waits") {
    // Stops at a person's answer: nothing moves it on until a pending action of it is answered,
    // which appends the rest (`answerPendingAction`).
    return [...common, { status: "waiting", events: [{ type: "run.pending_action.created", payload: { kind: "tool_approval" } }] }];
  }
  return [
    ...common,
    {
      status: "failed",
      events: [
        { type: "run.engine.failed", payload: { code: FAKE_RUN_FAILURE_CODE, message: "the provider could not be reached" } },
        { type: "run.run.failed", payload: { reason: FAKE_RUN_FAILURE_CODE } },
      ],
    },
  ];
}

/** A run the fake is playing: its script, how far through it is, and what it was started with. */
interface FakeRunState {
  run: FakeRun;
  script: RunStep[];
  /** How many of the script's steps have happened. The run's status is the last one's. */
  position: number;
  events: FakeRunEvent[];
  epoch: number;
  /** Whether this run's two turns are in its thread yet (M09: appended once, after success only). */
  appended: boolean;
}

/** M06's `thread_key` pattern (section 2, *Threads in slices 3 and 4*). */
const THREAD_KEY = /^[A-Za-z0-9._:-]{1,120}$/;

/**
 * One page of `items` from `req`'s `limit` and `cursor`, as the kernel's `page_params` pages a list:
 * `next_cursor` names the next offset while anything is left, and is `null` on the last page. A
 * cursor this fake did not mint is `request.bad_cursor`, as the service refuses one.
 */
/** An invitation as the service shows it: everything but the token. */
function invitationView(r: { invitation_id: string; email: string; role: string; team_ids: string[]; state: string; expires_at: string }) {
  return { invitation_id: r.invitation_id, email: r.email, role: r.role, team_ids: r.team_ids, state: r.state, expires_at: r.expires_at };
}

/** oaf-api's origin grammar (`m17_setup/origins.py`, `ORIGIN_PATTERN`, at most 300 characters). */
function isFakeOrigin(value: string): boolean {
  return value.length <= 300 && /^https?:\/\/[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:([1-9][0-9]{0,3}|[1-5][0-9]{4}|6[0-4][0-9]{3}|65[0-4][0-9]{2}|655[0-2][0-9]|6553[0-5]))?$/.test(value);
}

function pageOf<T>(items: T[], req: RecordedRequest, prefix: string, extra: Record<string, unknown> = {}): Response {
  const raw = req.query.get("limit");
  const limit = raw === null ? 50 : Number(raw);
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) return errorResponse(400, "request.validation", {}, { field: "limit", min: 1, max: 200 });
  const cursor = req.query.get("cursor");
  const start = cursor === null ? 0 : Number(new RegExp(`^${prefix}_(\\d+)$`).exec(cursor)?.[1] ?? NaN);
  if (!Number.isInteger(start)) return errorResponse(400, "request.bad_cursor");
  const page = items.slice(start, start + limit);
  return json({ items: page, next_cursor: start + limit < items.length ? `${prefix}_${start + limit}` : null, ...extra });
}

export const FAKE_STEP_UP_CODE = "123456";
/** The password the fake accepts for `me.email` until a reset changes it. */
export const FAKE_PASSWORD = "correct horse battery staple";
/**
 * The one setup link this installation was printed. `FakeSetup` accepts it until setup finishes, as
 * the service does: once the first admin exists a second `createFirstAdmin` with it is refused
 * `auth.setup_already_done`, and `finishSetup` spends it.
 */
export const FAKE_SETUP_TOKEN = "stp_fake_first_run_token";
/** A recovery link, as `oaf-admin setup-link` prints once setup is finished. */
export const FAKE_RECOVERY_TOKEN = "stp_fake_recovery_token";

/** Stand-ins for provider keys restored from a snapshot, which never holds the keys themselves. */
const STORED_STAND_IN = "restored-key";
const REJECTED_STAND_IN = "restored-key-refused";

/**
 * A digest of a backup passphrase, which is all the fake keeps of one — in memory and in the
 * snapshot the development harness writes to `sessionStorage`. FNV-1a: a fake needs equality, not
 * resistance to an attacker, and it has to be synchronous to sit in `installationSnapshot`.
 */
function passphraseDigest(passphrase: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < passphrase.length; i++) {
    hash ^= passphrase.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `fnv1a:${hash.toString(16)}`;
}

/** M13's email delivery view, with the failure count oaf-api reports beside it. */
export interface FakeEmailDelivery {
  configured: boolean;
  from_address: string | null;
  host: string | null;
  port: number | null;
  tls: "starttls" | "implicit" | "none" | null;
  last_test_ok: boolean | null;
  failed_last_day: number;
  last_failure: { template: string; reason: string; queued_at: string } | null;
}

export function errorResponse(
  status: number,
  code: string,
  headers: Record<string, string> = {},
  details: Record<string, unknown> = {},
): Response {
  const body = {
    error: { code, message: code, message_key: `errors.${code}`, details, request_id: `req_${code.replace(/\W/g, "")}` },
  };
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

/**
 * oaf-api's `ENDPOINT` pattern for a telemetry endpoint (the migration's `CHECK` is the same): an
 * http(s) URL with no user or password, no query and no fragment, and no whitespace.
 */
const TELEMETRY_ENDPOINT = /^https?:\/\/[^\s/?#@]+(\/[^\s?#@]*)?$/;
const ALERT_CONDITIONS = ["workflow_failed", "watcher_stopped", "connection_needs_attention", "soft_spend_limit_passed"] as const;
const ALERT_ROLES = new Set(["owner", "admin", "builder", "operator", "viewer"]);
/** The id prefix of what each condition is about (oaf-api `KIND_OF` + `PREFIX_OF`). */
const ALERT_FILTER_PREFIX: Record<string, string> = {
  workflow_failed: "wf",
  watcher_stopped: "trg",
  connection_needs_attention: "conn",
  soft_spend_limit_passed: "prv",
};

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

/**
 * A multipart body as its fields, read from the bytes rather than handed to the platform parser.
 *
 * `Request.formData()` cannot be used: under jsdom the parser builds its entries with jsdom's
 * `File` and then asserts they are undici's, so every multipart body throws — and a fake that
 * threw there would report a transport failure for a request that was perfectly well formed.
 * Reading the wire is also the more faithful thing for a fake to do: what is asserted is what the
 * screen actually sent, not what two libraries agree it meant.
 *
 * A part's value is its text. The one upload these screens send is a sealed backup, and the fake
 * compares it with the one it handed out, so text is the whole of what is needed.
 */
function parseMultipart(text: string, contentType: string): Record<string, string> {
  const boundary = /boundary=("?)([^";]+)\1/.exec(contentType)?.[2];
  const fields: Record<string, string> = {};
  if (!boundary) return fields;
  for (const part of text.split(`--${boundary}`)) {
    const split = part.indexOf("\r\n\r\n");
    if (split === -1) continue;
    const name = /name="([^"]*)"/.exec(part.slice(0, split))?.[1];
    if (name === undefined) continue;
    // The part ends at the CRLF before the next boundary, which the split left on the end.
    fields[name] = part.slice(split + 4).replace(/\r\n$/, "");
  }
  return fields;
}

/**
 * The sealed backup `downloadSealedMasterKeyBackup` hands out for a key, as bytes.
 *
 * Deterministic so that `confirmMasterKeyBackup` can check the file that came back **is** the file
 * that went out, which is the whole claim of step 3: a backup nobody can open again is not a backup.
 * It carries no key material — there is none in the fake to carry.
 */
function sealedBytes(keyId: string): string {
  return `OAF-SEALED-MASTER-KEY\n${keyId}\n`;
}

/** `hashlib.sha256(text.encode()).hexdigest()`, which is what the service compares a verifier by. */
async function sha256hex(text: string): Promise<string> {
  // Not `crypto.subtle`: the harness runs this in the page, which may not be a secure context.
  return sha256Hex(text);
}

/**
 * The service's rule for a `verifier_hash` (ADR 0009 point 4, `first_admin._verifier`): exactly 64
 * lower-case hex characters, refused otherwise as `request.validation` on that field. The fake holds
 * every route that takes one to it, so a client sending any other encoding fails here and not only
 * against the real service.
 */
function badVerifierHash(value: unknown): Response | null {
  if (typeof value === "string" && /^[0-9a-f]{64}$/.test(value)) return null;
  return errorResponse(400, "request.validation", {}, { field: "verifier_hash" });
}

/**
 * The page-size bounds the real service holds each list route to, and how it refuses one outside them.
 *
 * Two different gates, and the fake has to copy both because a client can trip either:
 *
 * - `listMyMemberships` declares `limit` as `Query(ge=1, le=100)` (`MEMBERSHIPS_MAX_LIMIT`, and the
 *   pinned `openapi/v1.json` says `minimum: 1, maximum: 100`), so the framework refuses it before
 *   the route runs: **422** `request.validation`.
 * - Every other list route takes the kernel's `page_params`, whose `PageParams` refuses anything
 *   outside 1..`MAX_LIMIT` (200) with **400** `request.validation` and `{field, min, max}`. The
 *   OpenAPI document does not show that maximum — the route declares no `le` — so the generated
 *   types cannot catch it either; the kernel source is the authority.
 *
 * A `limit` that is not an integer at all is the framework's to refuse, 422, on every route.
 */
const LIST_LIMITS: Record<string, { max: number; status: 400 | 422 }> = {
  "/v1/me/memberships": { max: 100, status: 422 },
  "/v1/providers": { max: 200, status: 400 },
  // `listAgents` takes `page_params`; `listRuns` declares `limit` as `Query(ge=1, le=200)`, so the
  // framework refuses it first (oaf-api's published document: `minimum: 1, maximum: 200`).
  "/v1/agents": { max: 200, status: 400 },
  "/v1/runs": { max: 200, status: 422 },
  // `listPendingActions` declares `limit` as `Query(ge=1, le=200)`; `listWorkspacesForOperator` takes
  // `page_params` (its document says "1-200" in words only).
  "/v1/pending-actions": { max: 200, status: 422 },
  "/v1/operator/workspaces": { max: 200, status: 400 },
};

/** `listRunEvents`' page when no `limit` is asked, and the most it serves (oaf-kernel `pagination.py`). */
const RUN_EVENTS_DEFAULT_LIMIT = 50;
const RUN_EVENTS_MAX_LIMIT = 200;

/** The refusal the service gives a list call's `limit`, or `null` when it is in range or absent. */
function badLimit(req: RecordedRequest): Response | null {
  if (req.method !== "GET") return null;
  const bounds = LIST_LIMITS[req.path];
  const raw = req.query.get("limit");
  if (!bounds || raw === null) return null;
  if (!/^-?\d+$/.test(raw)) return errorResponse(422, "request.validation", {}, { errors: [{ loc: ["query", "limit"], type: "int_parsing" }] });
  const limit = Number(raw);
  if (limit >= 1 && limit <= bounds.max) return null;
  return bounds.status === 422
    ? errorResponse(422, "request.validation", {}, { errors: [{ loc: ["query", "limit"], type: limit < 1 ? "greater_than_equal" : "less_than_equal" }] })
    : errorResponse(400, "request.validation", {}, { field: "limit", min: 1, max: bounds.max });
}

/**
 * The approval link the development harness issues (`?approval_link=<action id>`), so a browser test
 * can open `/approve/<id>#<link>` without the value ever travelling in a query string.
 */
export const FAKE_APPROVAL_LINK = `oafa_ten_${"0".repeat(31)}1_${"b".repeat(64)}`;

/** `action` as a list or an approval link is sent it: never with the call it gates (OpenAgenticFramework#27). */
function withoutCall(action: FakePendingAction): FakePendingAction {
  const seen = { ...action };
  delete seen.proposed_call;
  return seen;
}

/** The approval-link credential a request presents, or `null` (M01's `oafa` prefix, README C73). */
function approvalLinkCredential(req: RecordedRequest): string | null {
  const value = req.headers.get("authorization");
  return value?.startsWith("Bearer oafa_") ? value.slice("Bearer ".length) : null;
}

/**
 * A workspace id as oaf-api's operator directory lists it: `str(uuid)`, the dashed plain UUID, not `ten_<hex>`
 * (`operator_directory.py`; oaf-api#221). An id this fake made up in another shape is listed unchanged.
 */
function directoryId(tenantId: string): string {
  const hex = /^ten_([0-9a-f]{32})$/.exec(tenantId)?.[1];
  return hex ? `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}` : tenantId;
}

export class FakeApi {
  readonly baseUrl: string;
  readonly requests: RecordedRequest[] = [];
  /** M08 (oaf-api#57's draft side): node kinds, workflows, their drafts and edit locks. */
  readonly workflows: FakeWorkflows = new FakeWorkflows({
    userId: () => this.me.user_id,
    actions: () => ROLE_ACTIONS[this.me.role],
    clock: () => this.clock(),
    json: (body, status, headers) => json(body, status, headers),
    error: (status, code, details) => errorResponse(status, code, {}, details),
    page: (items, prefix, extra) => pageOf(items, this.currentRequest!, prefix, extra),
    currentGeneration: () => this.currentReleaseGeneration,
    published: (id, version, nodes) => this.armWorkflowTriggers(id, version, nodes),
  });
  /** The ready-made templates (oaf-api#92). */
  readonly starters: FakeStarters = new FakeStarters({
    may: (action) => ROLE_ACTIONS[this.me.role].includes(action),
    json: (body, status) => json(body, status),
    error: (status, code, details) => errorResponse(status, code, {}, details),
    draftWorkflow: (name) => this.workflows.draft(name).id,
    draftAgent: (name, seed) => this.newAgent(name, this.freeRobotSeed(seed)),
  });
  /**
   * The definition export and import (oaf-api#98). It reads the agents, workflows, connections,
   * providers, tools and step kinds this fake already holds, so what a file carries is decided by
   * the install rather than by a fixture — and the drafts an import makes are made the way
   * `createAgent` and `createWorkflow` make one.
   */
  readonly definitions: FakeDefinitions = new FakeDefinitions({
    may: (action) => ROLE_ACTIONS[this.me.role].includes(action),
    json: (body, status) => json(body, status),
    error: (status, code, details) => errorResponse(status, code, {}, details),
    clock: () => this.clock(),
    agents: () => this.agents.map((a) => exportableAgent(a)),
    workflows: () => this.workflows.rows.map((w) => ({ id: w.id, name: w.name, description: w.description, graph: w.graph, settings: w.settings })),
    connections: () => this.connections.connections.map((c) => ({ id: c.id, name: c.name, kind: c.kind })),
    providers: () => this.providers.map((p) => ({ id: p.id, kind: p.kind })),
    tools: () => this.tools.map((t) => ({ tool_id: t.tool_id, schema_version: t.schema_version })),
    nodeKinds: () => FAKE_NODE_KINDS.map((k) => ({ slug: k.slug, version: k.version })),
    specialisations: () => this.specialisations.map((s) => s.id),
    // The service's own lists (`AGENT_LEFT_OUT`, `WORKFLOW_LEFT_OUT`): the same for every item, held or not.
    leftOutOfAgent: () => ["knowledge_files", "notes", "conversation_memory", "runs", "tests", "published_versions"],
    leftOutOfWorkflow: () => ["pinned_samples", "runs", "tests", "published_versions", "trigger_registrations"],
    createAgent: (name) => this.newAgent(name.slice(0, 120), this.freeRobotSeed(undefined)).id,
    writeAgent: (agentId, fields) => {
      const agent = this.agents.find((a) => a.id === agentId);
      if (!agent) return;
      Object.assign(agent, fields);
      agent.updated_at = this.clock();
      this.bumpRevision(agent);
    },
    createWorkflow: (name, description, graph, settings) => {
      const made = this.workflows.draft(name.slice(0, 120), graph as WorkflowGraph);
      const row = this.workflows.row(made.id)!;
      row.description = description;
      row.settings = settings;
      return made.id;
    },
    writeWorkflowDraft: (workflowId, fields) => {
      const row = this.workflows.row(workflowId);
      if (!row) return;
      if (fields.graph) row.graph = fields.graph;
      if (fields.settings) row.settings = fields.settings;
    },
    deleteAgent: (agentId) => {
      const at = this.agents.findIndex((a) => a.id === agentId);
      if (at >= 0) this.agents.splice(at, 1);
    },
    deleteWorkflow: (workflowId) => {
      const row = this.workflows.row(workflowId);
      if (row) this.workflows.rows.splice(this.workflows.rows.indexOf(row), 1);
    },
  });
  /** M08's pinned samples, workflow tests, publish and expression preview (oaf-api#59, oaf-api#60). */
  readonly workflowSamples: FakeWorkflowSamples = new FakeWorkflowSamples({
    userId: () => this.me.user_id,
    actions: () => ROLE_ACTIONS[this.me.role],
    clock: () => this.clock(),
    json: (body, status, headers) => json(body, status, headers),
    error: (status, code, details) => errorResponse(status, code, {}, details),
    page: (items, prefix) => pageOf(items, this.currentRequest!, prefix),
    workflows: this.workflows,
    run: (runId) => {
      const state = this.runs.get(runId);
      if (!state) return null;
      const run = this.runView(state);
      return { input: run.input, dataKept: run.data_kept && !run.summary_only, steps: this.runSteps.get(runId) ?? [] };
    },
  });
  /**
   * M15 phase 4: the assistant building a workflow (`build_workflow`, `change_workflow`). Off until
   * `enableWorkflowAssistant()`, as the kernel's `FakeAssistant` keeps phase 4 modes refused
   * (`assistant.mode_unavailable`) until `enable_workflows()`.
   */
  readonly workflowAssistant: FakeWorkflowAssistant = new FakeWorkflowAssistant({
    workflows: this.workflows,
    userId: () => this.me.user_id,
    clock: () => this.clock(),
    say: (conversationId, message) => {
      const conversation = this.assistantConversations.find((c) => c.id === conversationId);
      if (conversation) this.appendTurn(conversation, message);
    },
    logToolCall: (runId, events, status) => {
      const state = this.runs.get(runId);
      if (!state) return;
      state.script = [...state.script.slice(0, state.position), { status, events }];
      this.advanceRun(state, Infinity);
    },
    plantPendingAction: (opts) => this.plantPendingAction(opts),
    pendingAction: (id) => this.pendingActions.find((a) => a.id === id),
    actWithoutAsking: () => this.assistantSettings.act_without_asking,
    emit: (runId, type, payload) => this.runEmits(runId, type, payload),
  });
  /**
   * M15 phase 3: the assistant building an agent in the split view (oaf-ui#20). Off until
   * `enableAgentAssistant()`, so a `build_agent` conversation keeps the plain scripted answer the
   * Home screen's tests are written against.
   */
  readonly agentAssistant: FakeAgentAssistant = new FakeAgentAssistant({
    userId: () => this.me.user_id,
    clock: () => this.clock(),
    createDraft: (name) => {
      const agent = this.draftAgent(name);
      this.plantLock(agent.id, this.me.user_id);
      return agent.id;
    },
    agent: (id) => {
      const a = this.agents.find((x) => x.id === id);
      if (!a) return null;
      return { name: a.name, prompt: a.prompt ?? "", guidelines: a.guidelines ?? "", revision: this.agentRevisionNumbers.get(id) ?? 0, state: a.state, tools: (a.tools ?? []).map((t) => t.tool_id) };
    },
    save: (id, fields) => this.saveAsHolder(id, fields),
    addTool: (id, toolId) => {
      const a = this.agents.find((x) => x.id === id)!;
      a.tools = [...(a.tools ?? []), { tool_id: toolId, schema_version: 1, approval_off: false, safe_after_untrusted: false }];
      a.updated_at = this.clock();
      this.bumpRevision(a);
    },
    publish: (id) => this.publishDraft(id).version,
    remove: (id) => {
      const i = this.agents.findIndex((x) => x.id === id);
      if (i >= 0) this.agents.splice(i, 1);
    },
    connectionsOf: (kind) => this.connections.connections.filter((c) => c.kind === kind && c.status === "ok").length,
    say: (conversationId, message) => {
      const conversation = this.assistantConversations.find((c) => c.id === conversationId);
      if (conversation) this.appendTurn(conversation, message);
    },
    logToolCall: (runId, events, status) => {
      const state = this.runs.get(runId);
      if (!state) return;
      state.script = [...state.script.slice(0, state.position), { status, events }];
      this.advanceRun(state, Infinity);
    },
    plantPendingAction: (opts) => this.plantPendingAction(opts),
    pendingAction: (id) => this.pendingActions.find((a) => a.id === id),
    actWithoutAsking: () => this.assistantSettings.act_without_asking,
    buildWithoutAsking: (conversationId) => (this.assistantConversations.find((c) => c.id === conversationId) as { build_without_asking?: boolean } | undefined)?.build_without_asking === true,
    emit: (runId, type, payload) => this.runEmits(runId, type, payload),
  });
  /** The agent specialisations (`listAgentSpecialisations`), in both catalogue languages. */
  readonly specialisations: Schemas["Specialisation"][] = [
    {
      id: "inbox_triage",
      en: { name: "Inbox triage", prompt: "Sort incoming email by urgency and draft short replies.", guidelines: "Be brief.", examples: [] },
      es: { name: "Clasificar el correo", prompt: "Ordena el correo entrante por urgencia y redacta respuestas breves.", guidelines: "Sé breve.", examples: [] },
    },
    {
      id: "research",
      en: { name: "Research helper", prompt: "Find and summarise sources on a question.", guidelines: "Cite every source.", examples: [] },
      es: { name: "Ayudante de investigación", prompt: "Busca y resume fuentes sobre una pregunta.", guidelines: "Cita cada fuente.", examples: [] },
    },
  ];
  agentAssistantEnabled = false;
  enableAgentAssistant(): void {
    this.agentAssistantEnabled = true;
  }
  workflowAssistantEnabled = false;
  enableWorkflowAssistant(): void {
    this.workflowAssistantEnabled = true;
  }
  private currentRequest: RecordedRequest | null = null;
  /** M13 (Task 5d, oaf-api#63): the member's chat channels and the two chat adapters. */
  readonly notifications: FakeNotifications = new FakeNotifications({
    userId: () => this.me.user_id,
    may: (action) => ROLE_ACTIONS[this.me.role].includes(action),
    clock: () => this.clock(),
    json: (body, status) => json(body, status),
    error: (status, code, details) => errorResponse(status, code, {}, details),
    page: (items, prefix) => pageOf(items, this.currentRequest!, prefix),
  });
  /** M01's API keys (Settings → API keys, oaf-ui#23): list, create, change role, revoke. */
  readonly apiKeys: FakeApiKeys = new FakeApiKeys({
    role: () => this.me.role,
    now: () => Date.now(),
    json: (body, status) => json(body, status),
    error: (status, code, details) => errorResponse(status, code, {}, details),
  });
  /** Who each agent and workflow is shared with, and the workspace's teams (oaf-api#154). */
  readonly access: FakeAccess = new FakeAccess({
    userId: () => this.me.user_id,
    isAdmin: () => this.isAdmin(),
    creatorOf: (kind, id) =>
      (kind === "agent" ? this.agents.find((a) => a.id === id)?.created_by : this.workflows.rows.find((w) => w.id === id)?.created_by) ?? null,
    json: (body, status) => json(body, status),
    error: (status, code, details) => errorResponse(status, code, {}, details),
    page: (items, prefix) => pageOf(items, this.currentRequest!, prefix),
  });
  /** The team writes (Settings → Teams, oaf-ui#60), over the same teams and shares as `access`. */
  readonly teams: FakeTeams = new FakeTeams(this.access.teams, this.access.shares, {
    isAdmin: () => this.isAdmin(),
    memberships: () => [this.me.membership_id, ...this.members.map((m) => m.membership_id)],
    json: (body, status) => json(body, status),
    error: (status, code, details) => errorResponse(status, code, {}, details),
  });
  /** Connections → APIs: the added APIs, the descriptions they are read from and the API catalogue (oaf-ui#62). */
  readonly apis: FakeApis = new FakeApis({
    may: (action) => ROLE_ACTIONS[this.me.role].includes(action),
    userId: () => this.me.user_id,
    json: (body, status) => json(body, status),
    error: (status, code, details) => errorResponse(status, code, {}, details),
    page: (items, prefix) => pageOf(items, this.currentRequest!, prefix),
  });
  /** The workspace export (Settings → Export data, oaf-ui#60). */
  readonly exports: FakeExports = new FakeExports({
    isOwner: () => this.me.role === "owner",
    origin: () => this.downloadOrigin ?? this.baseUrl,
    json: (body, status) => json(body, status),
    error: (status, code, details) => errorResponse(status, code, {}, details),
  });
  me: FakeMe;
  memberships: FakeMembership[];
  tenants: Record<string, FakeTenant>;
  /** Every account of the installation, for the operator's directory (`listUserDirectory`). */
  directoryUsers: FakeDirectoryUser[] = [
    { id: "usr_1", name: "Ana Pérez", email: "ana@example.test", state: "active", two_factor_enrolled: true, last_sign_in_at: "2026-12-08T15:30:00.000Z", memberships: [{ tenant_id: "ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61", role: "owner" }, { tenant_id: "ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62", role: "admin" }] },
    { id: "usr_2", name: "Bruno Díaz", email: "bruno@example.test", state: "active", two_factor_enrolled: false, last_sign_in_at: null, memberships: [{ tenant_id: "ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62", role: "owner" }] },
    { id: "usr_3", name: "Carla Soto", email: "carla@beta.test", state: "unverified", two_factor_enrolled: false, last_sign_in_at: null, memberships: [{ tenant_id: "ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62", role: "viewer" }] },
  ];
  /** Whether the browser holds a live refresh cookie. */
  refreshCookie: boolean;
  /** Tokens the fake accepts, with the membership each acts in. */
  readonly liveTokens = new Map<string, string>();
  lastToken: string | null = null;
  /** Membership ids whose switch or refresh needs a step-up first. */
  readonly stepUpRequired = new Set<string>();
  /**
   * The workspaces that require two-factor of every member (`getTenantAuthPolicy`), by **membership
   * id** — the same key `tenants` uses, so a switch can ask about the workspace being switched into
   * rather than only about the one the session is in.
   *
   * Held as the set of workspaces that require it rather than as a flag on the current one, because
   * the two behaviours the screens depend on are about *another* workspace: switching into one that
   * requires it, and a removal refused while the one you are in does.
   */
  readonly requireTwoFactor = new Set<string>();
  stepUpDone = false;
  refreshCalls = 0;
  private tokenSeq = 0;
  private overrides: Override[] = [];
  private streams = new Map<string, StreamScript>();
  private streamConnections = new Map<string, number>();
  private loginCodes = new Map<string, string>(); // code -> verifier hash
  private networkDown = false;

  // ---- the password family (M01 section 3, as the published document declares it) --------------
  /** What `getSignInOptions` answers; a screen reads it rather than assuming what is configured. */
  signInOptions: { methods: string[]; sign_up: "invite_only" | "open" } = { methods: ["password"], sign_up: "open" };
  /**
    * The accounts this installation has, and the password each one answers to. Seeded with `me`,
    * and **added to by sign-up**, so an account created in a test can then sign in with the
    * password it was created with — which a single `password` field could not express, and which
    * made a sign-up-then-sign-in test impossible to write honestly.
    */
  readonly accounts = new Map<string, { password: string; name: string; verified: boolean; invitation_token?: string }>();
  /** Emails whose password login stops for a second factor instead of minting a token. */
  readonly secondFactorEmails = new Set<string>();
  /** What the next sign-up answers: `sent`, or `not_configured` on an install with no email. */
  verificationDelivery: "sent" | "not_configured" = "sent";
  /** Sign-ups received, so a test can assert what was sent without reading the screen's state. */
  readonly signUps: { email: string; name: string; language: string; invitation_token?: string | null }[] = [];
  /**
    * Live one-time link tokens, each **against the address it was issued for**: a token is not a
    * password that any account can present, and a reset has to know whose password it changes.
    */
  readonly verificationTokens = new Map<string, string>();
  readonly resetTokens = new Map<string, string>();
  /**
    * Invitations, by token: who it was sent to (when it names somebody) and whether it has been
    * spent. A fake that admitted any non-empty string would let a test pass with a credential the
    * service refuses, and could not show a second use being refused at all.
    */
  readonly invitations = new Map<string, { email: string | null; used: boolean }>();
  /** Password-reset requests received, including for addresses that do not exist. */
  readonly resetRequests: string[] = [];
  private attemptSeq = 0;
  private attempts = new Map<string, string>(); // attempt id -> email

  // ---- M04 providers and M02 deletion ---------------------------------------------------------
  /** The workspace's providers, in list order. Never carries a key: M04 returns neither. */
  readonly providers: FakeProvider[] = [];
  /**
   * The key each provider has stored, by provider id. **Deliberately separate from `providers`**,
   * because the fake answers with provider objects and a key held on one of them would be echoed
   * by every operation — exactly the defect the screens must not have. Nothing reads this map into
   * a response; a test reads it to prove a key arrived.
   */
  readonly providerKeys = new Map<string, unknown>();
  /** Key values the fake rejects, as a provider that refuses a key does (`provider.key_rejected`). */
  readonly rejectedKeys = new Set<string>();
  /**
   * Addresses the service cannot reach, as one missing an egress allowlist entry is
   * (`provider.unreachable`). Checked **before** the key, as M04 checks the address first: a
   * provider that cannot be reached was never asked for a key, so reporting `key_rejected` for one
   * would send the operator to replace a key that nothing refused.
   */
  readonly unreachableBaseUrls = new Set<string>();
  /**
   * Addresses that stay unreachable whatever the egress allowlist says, as a provider that is down or listens on
   * another address is: the same `provider.unreachable`, which is why the screens can never claim the list was the cause.
   */
  readonly downBaseUrls = new Set<string>();
  /**
   * The egress allowlist (oaf-ui#377), as `GET /v1/operator/egress-allowlist` answers it and `PUT` replaces it whole. An
   * entry whose target and port are an address of `unreachableBaseUrls`, for route kind `key_test` and this workspace,
   * makes that address reachable, as the runner's check does.
   */
  egressAllowlist: EgressEntry[] = [];
  /** Inbound email's mail domain (`getInboundEmailSettings`, oaf-ui#61); `null` is off. */
  inboundMailDomain: string | null = null;
  /** `oaf-triggers` not answering: the gateway's `platform.unavailable` on the inbound-email routes. */
  inboundEmailDown = false;
  /** Provider ids whose deletion is refused (`provider.in_use`). */
  readonly providersInUse = new Set<string>();
  // ---- M06 agents and M09 runs (the slice) ----------------------------------------------------
  /** The workspace's agents, drafts included, in creation order. */
  readonly agents: FakeAgent[] = [];
  /**
   * Each agent's ETag, as the service writes it (oaf-api#209): `"<revision>-<robot>"`, the draft revision and the first
   * 16 hex of sha256 of its `avatar_seed`. A robot-only change keeps the revision but changes the tag, so a poll sees
   * the new robot while `If-Match` (the revision only) stays valid.
   */
  readonly agentRevisions = { get: (agentId: string): string | undefined => this.agentTag(agentId) };
  /**
   * `getAgent`'s `allowed_actions` per agent (oaf-api#160), as a test plants it. An agent with no
   * entry answers without the field, as an older API does, so the page falls back to the role.
   */
  readonly agentAllowedActions = new Map<string, NonNullable<Schemas["Agent"]["allowed_actions"]>>();
  /**
   * Each draft's revision, a plain number as the service keeps it. The ETag is built from it and the robot
   * (`robotTag`, oaf-api#209), and `If-Match` is checked against the number alone, as the service's `_TAG` does.
   *
   * This fake used to put a per-instance salt in the revision, so a client that hard-coded one could not pass. The
   * merged grammar has no room for a salt, and a bare `"1"` is a valid `If-Match` there too. What still catches a
   * client that does not pass the tag back is the robot part: it changes with the seed, so a literal tag stops
   * matching `If-None-Match` as soon as the robot changes, and every save moves the revision.
   */
  private readonly agentRevisionNumbers = new Map<string, number>();
  /** Each draft's edit lock, by agent id; a lock past its lease is free (`liveLock`). */
  readonly agentLocks = new Map<string, FakeLock>();
  /** How many times the screen acquired, renewed and released a lock, for the cadence tests. */
  readonly lockCalls = { acquire: 0, renew: 0, release: 0 };
  /** Each agent's published versions, oldest first. */
  readonly agentVersions = new Map<string, FakeAgentVersion[]>();
  /** What each version froze of the draft, to answer `unpublished_changes` (OpenAgenticFramework#597). */
  private readonly agentFrozenDrafts = new Map<string, Map<number, string>>();
  /** The last `rollbackAgent` answered, for a test to read. */
  lastAgentRollback: { agentId: string; version: number } | null = null;
  /**
   * `current_release_generation` on the agent and workflow version lists (oaf-api#210): the release the
   * server runs now, `null` when none is recorded yet. `undefined` leaves the field out, as a service
   * from before it answers (the 2026.12.42 pin), so a test opts in to it.
   */
  currentReleaseGeneration: string | null | undefined = undefined;
  private currentGenerationField(): Record<string, unknown> {
    return this.currentReleaseGeneration === undefined ? {} : { current_release_generation: this.currentReleaseGeneration };
  }
  /**
   * `migrateAgentGeneration` (OpenAgenticFramework#35): a refusal every migration answers with
   * (never lifted by an override), the agent's tests on the candidate (`MigrationTests`), and the
   * last migration accepted.
   */
  agentMigrationRefusal: { status: number; code: string; details?: Record<string, unknown> } | null = null;
  agentMigrationTests: MigrationTests | null = null;
  /**
   * The candidates `migrateAgentGeneration` froze, by agent then source version (oaf-ui#138): the
   * snapshot its tests run on, the tests it froze with, and when. `listAgentVersions` reads each
   * one's status from the outcomes recorded on that snapshot.
   */
  readonly agentMigrationCandidates = new Map<string, Map<number, { snapshot_id: string; tests: string[]; created_at: string }>>();
  lastAgentMigration: { agentId: string; version: number; made: number; reason: string | null } | null = null;
  /** What pins one of an agent's versions (`agent.referenced`'s `details.referrers`). */
  readonly agentReferrers = new Map<string, { kind: string; id: string; version: number }[]>();
  /** `getAgentNewerVersions` per agent: child agents with a newer published version. */
  readonly newerChildAgents = new Map<string, Schemas["NewerVersion"][]>();
  /** A refusal every publish answers with, for the screen's error path. */
  publishRefusal: { status: number; code: string; details?: Record<string, unknown> } | null = null;
  /** The last `stopAgent` call, so a test can see what the dialog sent. */
  lastStop: { agentId: string; cancelRunning: boolean } | null = null;
  /** M11's triggers, oldest first. */
  readonly triggers: FakeTrigger[] = [];
  private triggerSeq = 0;
  /** Every `testTrigger` call, with the input it sent. */
  readonly triggerTests: { triggerId: string; input: Record<string, unknown>; given?: boolean }[] = [];
  /** M05's tool catalogue as `listTools` answers it. */
  readonly tools: FakeTool[] = [];
  /** The workspace's other members (the signed-in person is listed first by `listMembers`). */
  readonly members: FakeMember[] = [];
  /**
   * While true, no run moves on, however often its events are read: a run stays in flight until a
   * test lets it go, which is how a test acts on the screen *during* a turn without racing the poll.
   */
  holdRuns = false;
  /**
   * Whether `streamRunEvents` serves the runs this fake plays (a run with a `scriptRunEvents` script
   * is served from the script either way). Off, an unscripted run's stream is refused with 404, as an
   * install that does not route the stream would; the screens then fall back to the poll.
   *
   * - `full`: each frame's `data` is the stored event, as `listRunEvents` answers it.
   * - `lean`: each frame's `data` is the payload alone, the id the position and the name the type.
   * - `silent`: the stream opens and says nothing, as one held by a buffering proxy does.
   *
   * A served run moves on one step every `streamStepMs`, unless `holdRuns`, and the stream closes
   * once the run has ended and every event has been sent.
   */
  liveRunStreams: false | "full" | "lean" | "silent" = false;
  streamStepMs = 10;
  /** The live streams open now, so a test can cut them as a network drop would. */
  private readonly openLiveStreams = new Set<() => void>();

  /** Cuts every open live stream, as a dropped connection does: the reader sees a network error. */
  dropLiveStreams(): void {
    for (const drop of [...this.openLiveStreams]) drop();
  }
  /** How a run started from now on ends. A test asks for a failure rather than scripting one. */
  runOutcome: FakeRunOutcome = "succeeded";
  /** Runs this fake is playing, by id. */
  readonly runs = new Map<string, FakeRunState>();
  /** `Idempotency-Key` to the run it started, so the same key never starts a second run. */
  readonly runsByIdempotencyKey = new Map<string, string>();
  private agentSeq = 0;
  /** The robot seeds this fake has handed out, counted so the next one differs (`nextRobotSeed`). */
  private robotSeq = 0;
  /**
   * The next seed a create, copy, starter or `PATCH` proposes is taken by another agent just before it is saved, as
   * when two people pick at once: the fake stores a free one instead, as the service does (M06, glue
   * OpenAgenticFramework#240). One write only.
   */
  robotTakenNext = false;
  private runSeq = 0;
  private runEventSeq = 0;
  /**
   * M06's threads (slices 3 and 4), each **belonging to its creator**: unique on agent, creator and
   * key, so two people who send the same key get two threads. Newest last.
   */
  readonly threads: FakeThread[] = [];
  /** Each thread's turns by thread id, in `seq` order. Written only by a run that succeeded. */
  readonly threadMessages = new Map<string, FakeThreadMessage[]>();
  private threadSeq = 0;
  /**
   * What a thread's run answers, given its question and the turns loaded before it (M09's preload).
   * The default ignores the history; a test that wants to see the preload arrive replaces it.
   */
  threadAnswer: (question: string, history: readonly FakeThreadMessage[]) => string = () => FAKE_RUN_ANSWER;
  /** What an `explain` conversation about an agent answers, when set (the harness's `?markdown_answers`). */
  explainAnswer: ((agent: { name: string; state: string; prompt: string }) => string) | null = null;
  /**
   * The tool calls a thread run makes before it answers (OpenAgenticFramework#608), stored as M09
   * stores them: an assistant message holding only the call, then the tool's result. None by default.
   */
  threadToolCalls: (question: string) => { name: string; arguments: Record<string, unknown>; result: string; isError?: boolean }[] = () => [];

  /** How many models a successful key test reports. */
  modelsFound = 3;
  /** The names a provider's models are listed by, in this order; `null` is `model-1` … `model-<modelsFound>`. */
  modelNames: string[] | null = null;
  private listedModelNames(): string[] {
    return this.modelNames ?? Array.from({ length: this.modelsFound }, (_, i) => `model-${i + 1}`);
  }

  // ---- M04 catalogue and defaults, M15 meta assistant -----------------------------------------
  /** `getModelDefaults`: nothing chosen until somebody chooses (M04 section 1). */
  modelDefaults: FakeModelDefaults = { assistant_model: null, new_agent_model: null, fallback_order: [], embedding_model: null };
  /** Model names whose provider listing carries these reasoning modes (`capabilities.reasoning_modes`). */
  readonly reasoningModes = new Map<string, string[]>();
  /** Model names whose catalogue entry lacks tool calling (M04 `ModelCapabilities.tools`). */
  readonly modelsWithoutTools = new Set<string>();
  /** Provider ids none of whose models has tool calling (a local model server, say). */
  readonly providersWithoutTools = new Set<string>();
  /** Model names whose catalogue entry is an embedding model (`capabilities.embeddings`, no tools). */
  readonly embeddingModels = new Set<string>();
  /**
   * The model each assistant run was started with: the workspace's `assistant_model` at the
   * moment the run started, as M15 reads it (the run's `model_name` on the service).
   */
  readonly assistantRunModels = new Map<string, { provider_id: string; model_name: string }>();
  readonly assistantConversations: FakeConversation[] = [];
  /** M15's workspace setting (OpenAgenticFramework#572): off until an admin turns it on. */
  assistantSettings: { act_without_asking: boolean; changed_by: string | null; changed_at: string | null; ends_at?: string | null } = { act_without_asking: false, changed_by: null, changed_at: null };

  /** How long *Act without asking* stays on once turned on (M15, amended 2026-12-02, OpenAgenticFramework#572). */
  static readonly ACT_WITHOUT_ASKING_LIFETIME_MS = 24 * 60 * 60 * 1000;

  /** Moves the fake's clock on by `ms`, for what happens once time has passed (the 24 hours of *Act without asking*). */
  advanceClock(ms: number): void {
    this.clockAt += ms;
  }

  /**
   * `getAssistantSettings` as the service answers it: once the 24 hours since it was turned on are
   * over it reads off with no `ends_at`, and the stored value goes off with it (the service records
   * the end then). A setting planted without `ends_at` (an older API) never ends here.
   */
  readAssistantSettings(): { act_without_asking: boolean; changed_by: string | null; changed_at: string | null; ends_at: string | null } {
    const s = this.assistantSettings;
    if (s.act_without_asking && s.ends_at && this.clockAt >= Date.parse(s.ends_at)) this.assistantSettings = { ...s, act_without_asking: false, ends_at: null };
    return { ends_at: null, ...this.assistantSettings };
  }
  /** Every change of a conversation's per-build switch, in order (OpenAgenticFramework#591). */
  buildSwitchWrites: { conversation_id: string; build_without_asking: boolean }[] = [];
  private readonly assistantTurns = new Map<string, FakeTurn[]>();
  private readonly onboardingProfiles = new Map<string, FakeOnboardingProfile>();
  private conversationSeq = 0;
  private turnSeq = 0;
  /** What the fake assistant asks in onboarding, one per `onboarding.ask`, in order. */
  onboardingQuestions: string[] = [...FAKE_ONBOARDING_QUESTIONS];
  /**
   * A model that ignores its tool's refusal: once `onboarding.ask` has refused a sixth question it
   * writes the question as text anyway. The service cannot stop a model writing; the screen must
   * still never show it.
   */
  assistantIgnoresQuestionLimit = false;
  /**
   * How many `listAssistantTurns` reads after a message go by before the message and the run's
   * reply are visible: the service accepts a message (M09 input) before the run has stored it.
   */
  assistantLagReads = 0;
  private readonly turnLag = new Map<string, { visible: number; readsLeft: number }>();
  /**
   * How long, in real milliseconds, a turn takes before its messages are stored (oaf-ui#123). The
   * engine writes a turn's messages once, when the turn ends, the person's message included, so a
   * long multi-tool turn lists nothing new until it finishes. `0` stores them at once.
   */
  assistantTurnMs = 0;
  /**
   * With `assistantTurnMs`: the turn's tool steps are listed at once and stored **before** the
   * person's message, which is listed with the reply when the turn ends (oaf-ui#123). That is the
   * engine's order for a turn resumed after a request: the calls it finished, then the message.
   */
  assistantStoresCallsFirst = false;
  private readonly turnHeld = new Map<string, { visible: number; until: number }>();
  /**
   * How many profile reads after the fifth answer go by before the onboarding tool's save lands;
   * `null` is a save that never lands.
   */
  onboardingSaveAfterReads: number | null = 0;
  private pendingProfileSave: { userId: string; readsLeft: number | null; technical: string; suggestion: FakeOnboardingProfile["suggestion"] } | null = null;
  /**
   * Whether the fake assistant's final `onboarding.save_profile` carries a suggestion of what to
   * build first, made from the answers (M15, OpenAgenticFramework#569). Off is a model that gave
   * none, or a run that failed after the save: Home then shows the generic choice alone.
   */
  onboardingSuggests = true;
  /** What the fake assistant answers outside onboarding; it also makes one tool call first. */
  assistantAnswer: (text: string) => string = (text) => `I'll build that: ${text}`;
  /** Buyers this workspace still has, so `tenant.has_buyers` can be exercised. */
  buyerCount = 0;
  /** Days of grace a deletion starts, as M02's thirty. */
  readonly deletionGraceDays = 30;
  private providerSeq = 0;

  // ---- M17 first run, M01 enrolment, M03 master key ------------------------------------------
  /**
   * `FakeSetup` (M17 section 6): the installation's own state, which **no tenant and no user
   * appears in** — `getSetupStatus` reveals only whether setup is open and where each step stands.
   *
   * Seven steps, as the contract numbers them: 1 services (the server's own, done at first boot),
   * 2 first admin and two-factor, 3 master key, 4 your AI, 5 sign-in options (the only skippable
   * one), 6 runner check (phase 2), 7 land on Home.
   *
   * The default is an installation whose setup is **finished**, which is what every other screen is
   * met on; `openFirstRun` puts it back to first run.
   */
  setupSteps: Record<SetupStepNumber, FakeStepState> = { 1: "done", 2: "done", 3: "done", 4: "done", 5: "skipped", 6: "done", 7: "done" };
  /** The live first-run setup link's token; `null` once spent or once setup is finished. */
  setupToken: string | null = null;
  setupCompletedAt: string | null = "2026-11-01T09:00:00.000Z";
  /** The live recovery link's token (`printRecoveryLink`); `null` once spent. */
  recoveryToken: string | null = null;
  /** The UI origin `createFirstAdmin` recorded, so a test can assert it was written under the link. */
  recordedUiOrigin: string | null = null;
  /**
   * The public addresses (`getPublicOrigins`, `setPublicOrigins`, oaf-ui#61). `null` until set: then the API address is
   * `baseUrl` and the one interface address is the one setup recorded, or this page's own.
   */
  publicOrigins: { api_public_origin: string; ui_origins: string[] } | null = null;
  /** The sign-in providers set up on this server, as `getSignInSettings` lists them (configured ones only). */
  signInProviders: ("google" | "microsoft" | "oidc")[] = [];
  /** Whether any user exists, which is what `auth.setup_already_done` is refused on (ruled 2026-10-31). */
  private anyUserExists = true;
  /**
   * The installation's master keys and, **separately**, the sealed backup each download handed out.
   * Separate for the reason `providerKeys` is: a backup held on the key object would be echoed by
   * `getVaultStatus`, and M3 answers neither the key nor its sealed form from a read.
   */
  readonly masterKeys: FakeMasterKeyInfo[] = [];
  private readonly sealedBackups = new Map<string, { bytes: string; passphraseDigest: string }>();
  private masterKeySeq = 0;
  /**
   * The master-key rotation re-wrapping in the background (`startMasterKeyRotation`), or `null`: the rows still on the
   * key it retired, fewer by `rotationStep` at each `getMasterKeyRotation`, and `null` again once none is left.
   * `damaged_rows` are rows the pass could not re-wrap: they stay on the old key, so the rows left never go below them
   * (oaf-api `rotation.py`).
   */
  masterRotation: { retired: string; rows_left: number; started_at: string; damaged_rows?: number } | null = null;
  /** How many rows a new master-key rotation starts with, and how many each read of its progress finishes. */
  rotationRows = 3100;
  rotationStep = 1000;
  /** Installation-key rotations answered (`rotateInstallationKey`, which finishes before it answers). */
  installationRotations = 0;
  /** Whether the active key's file can be read (`VaultHealth.key_file_ok`). */
  vaultKeyFileOk = true;
  /**
   * Destruction conditions a retired key does not meet yet besides the two the fake works out itself (`zero_rows` from
   * the running rotation, `new_backup_confirmed` from the active key): `retention_elapsed`, `grace_elapsed`.
   */
  readonly destroyWaits = new Map<string, string[]>();
  /** Retired keys past the retention period (`VaultHealth.retired_backups_to_destroy`). */
  readonly pastRetention = new Set<string>();
  /** Enrolments started but not yet confirmed, by `enrollment_id`. */
  private readonly enrolments = new Set<string>();
  private enrolmentSeq = 0;
  /**
   * What `getLastUpgradeCheck` answers: the last `oaf-admin upgrade-check` result, or `null` when
   * none has ever run, which the service answers `404 maintenance.not_found` rather than an empty
   * body (a body carrying `passed` is one a caller could read as a pass). Nothing here starts a
   * check: the check, the upgrade and the rollback are commands (owner decision D2).
   */
  lastUpgradeCheck: FakeUpgradeCheck | null = null;
  /**
   * What the runner check finds, as the host it runs on decides it: the codes M10 reports, in
   * order, and empty for a pass. It is **installation** state, not a per-call setting — a hidden
   * Docker socket is still hidden after a restart — so it travels in the snapshot.
   */
  runnerProblems: FakeRunnerProblemCode[] = [];
  /**
   * The runner cannot be asked at all: `runRunnerCheck` answers 503 `platform.unavailable`.
   *
   * Not a failing check and not a pass. Nothing about the runner is known, so step 6 goes back to
   * pending exactly as a failure does — a finish must never rest on a runner nobody can reach.
   */
  runnerUnavailable = false;
  /** What `getInstallationVersion` answers (M17, amended 2026-12-10): no release list by default. */
  installationVersion: components["schemas"]["InstallationVersion"] = { current: "0.0.0-fake", latest: null, changelog: null, release: null, pieces: [] };
  /**
   * What `getPlatformHealth` answers (M13 `PlatformHealth`). A part whose module could not be asked
   * is `null` (and `runners` is `{}`): "nobody reported", which is not zero.
   */
  platformHealth: FakeHealthReport = {
    runners: { capacity: 8, busy: 3 },
    queue_depth: 4,
    queue_oldest_wait_s: 95,
    failing_boxes: 1,
    provider_error_rates: {},
    vault: { backup_confirmed: true },
    auth: {},
    purges_overdue: 0,
    signup_keys_pending: 0,
    warnings: ["health.egress_installation_wide"],
  };
  /** The one telemetry settings row: created disabled with no endpoint, as M13's migration does. */
  telemetry: FakeTelemetrySettings = { enabled: false, endpoint: null, protocol: null };
  /** The installation's email delivery (M13 `getEmailDelivery`): off until an operator sets it. */
  emailDelivery: FakeEmailDelivery = { configured: false, from_address: null, host: null, port: null, tls: null, last_test_ok: null, failed_last_day: 0, last_failure: null };
  /** The SMTP password last saved, kept here only so a test can see it went in the body. */
  emailPassword: string | null = null;
  /** When set, `testEmailDelivery` fails with this reason word, as oaf-api's `details.reason`. */
  emailTestFailure: string | null = null;
  /** This workspace's alert rules and raised alerts (M13 `AlertRules`), oldest first. */
  alertRules: FakeAlertRule[] = [];
  alerts: FakeAlert[] = [];
  private alertSeq = 0;
  /** M4's usage records for this workspace (what `getUsage` totals), in the order they were made. */
  usageRecords: FakeUsageRecord[] = [];
  /** M4's soft spend limits: at most one per period. */
  spendLimits: FakeSpendLimit[] = [];

  constructor(opts: { baseUrl?: string; signedIn?: boolean; publisher?: boolean } = {}) {
    this.baseUrl = opts.baseUrl ?? "http://api.test";
    this.refreshCookie = opts.signedIn ?? true;
    this.memberships = [
      { membership_id: "mem_1", workspace_name: "Acme", role: "owner", state: "active" },
      { membership_id: "mem_2", workspace_name: "Beta Labs", role: "builder", state: "active" },
      { membership_id: "mem_3", workspace_name: "New Co", role: "owner", state: "setting_up" },
    ];
    this.tenants = {
      mem_1: { id: "ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61", name: "Acme", state: "active", kind: "standard", is_publisher: opts.publisher ?? false, has_parent: false, purge_after: null },
      mem_2: { id: "ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62", name: "Beta Labs", state: "active", kind: "standard", is_publisher: false, has_parent: false, purge_after: null },
      mem_3: { id: "ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a63", name: "New Co", state: "active", kind: "standard", is_publisher: false, has_parent: false, purge_after: null },
    };
    this.me = {
      user_id: "usr_1",
      name: "Ana Pérez",
      email: "ana@example.test",
      language: "en",
      theme: "system",
      role: "owner",
      membership_id: "mem_1",
      is_operator: false,
      two_factor_enrolled: true,
      may_create_workspace: true,
    };
    this.accounts.set(this.me.email, { password: FAKE_PASSWORD, name: this.me.name, verified: true });
  }

  /** The password `me` answers to, for tests that change it through the reset flow. */
  get password(): string {
    return this.accounts.get(this.me.email)!.password;
  }

  /** Plants a live email-verification link token, as the sign-up email would carry. */
  issueVerificationToken(token: string, email = this.me.email): void {
    this.verificationTokens.set(token, email);
  }

  /** Plants a live password-reset link token, as the reset email would carry. */
  issueResetToken(token: string, email = this.me.email): void {
    this.resetTokens.set(token, email);
  }

  /** Invitations as `createInvitation` made them, in the order they were made (`listInvitations`). */
  readonly invitationRows: {
    invitation_id: string;
    email: string;
    role: "owner" | "admin" | "builder" | "operator" | "viewer";
    team_ids: string[];
    state: "pending" | "accepted" | "revoked" | "expired";
    expires_at: string;
    token: string;
    /** The workspace the invite is for; a planted row may leave it out. */
    workspace_name?: string;
    /** The one-time code made when the server cannot send email, and wrong tries against it. */
    code?: string;
    code_guesses?: number;
    /** Set when the server gave up on the invite's email: the mail server's reason word. */
    delivery_error?: string;
  }[] = [];
  /** The sign-up domains `getSignUpPolicy` answers with; the mode is `signInOptions.sign_up`. */
  signUpDomains: string[] = [];
  /** The operator's workspace-creation setting (`getWorkspaceCreation`). */
  workspaceCreation: "anyone" | "operator" = "anyone";

  /** Plants an invitation, optionally bound to the address it was sent to. */
  issueInvitation(token: string, email: string | null = null): void {
    this.invitations.set(token, { email, used: false });
  }

  /** Plants a provider as one already added would be, with a stored key unless told otherwise. */
  addProvider(provider: Partial<FakeProvider> & { kind: FakeProviderKind; name: string }, key: unknown = "stored"): FakeProvider {
    this.providerSeq += 1;
    const now = new Date().toISOString();
    const row: FakeProvider = {
      id: provider.id ?? `prv_${this.providerSeq}`,
      kind: provider.kind,
      protocol: provider.protocol ?? PROTOCOL_BY_KIND[provider.kind],
      name: provider.name,
      base_url: provider.base_url ?? null,
      region: provider.region ?? null,
      has_key: provider.has_key ?? key !== null,
      status: provider.status ?? "untested",
      last_tested_at: provider.last_tested_at ?? null,
      last_test_error: provider.last_test_error ?? null,
      created_by: provider.created_by ?? this.me.membership_id,
      created_at: provider.created_at ?? now,
      updated_at: provider.updated_at ?? now,
    };
    this.providers.push(row);
    if (key !== null) this.providerKeys.set(row.id, key);
    return row;
  }

  /** Plants a published agent, as one somebody has already built and published would be. */
  publishAgent(agent: {
    name: string;
    model?: PendingSchemas["ModelChoice"] | null;
    memory?: boolean;
    /** The input the agent declares (M06 #593); none when left out. */
    inputSchema?: Record<string, unknown>;
    /** The tools it may call, by id (each with its approval on, as a new choice is). */
    tools?: string[];
  }): FakeAgent {
    const row = this.newAgent(agent.name);
    row.model = agent.model ?? { provider_id: this.providers[0]?.id ?? "prv_1", model_name: "model-1" };
    if (agent.memory !== undefined) row.memory = { conversation: agent.memory, notes: false, notes_scope: "agent" };
    if (agent.inputSchema !== undefined) row.input_schema = agent.inputSchema;
    if (agent.tools !== undefined) row.tools = agent.tools.map((tool_id) => ({ tool_id, schema_version: 1, approval_off: false, safe_after_untrusted: false }));
    this.freezeVersion(row);
    return row;
  }

  /** Plants a draft agent, which can be listed and opened but not run. */
  draftAgent(name: string): FakeAgent {
    return this.newAgent(name);
  }

  /**
   * A draft under an id of the service's form (`agt_` and 32 hex): the UI looks robots up by such ids only
   * (`lookable`), so a test of a surface that reads the robot by id plants its agent with one.
   */
  draftAgentWithServiceId(name: string): FakeAgent {
    return this.newAgent(name, undefined, `agt_${String(this.agentSeq + 1).padStart(32, "0")}`);
  }

  /**
   * Plants a run of `agent` as `startRun` would, and answers its id.
   *
   * For a test of the run screen, which needs a run to exist and nothing of how it was started. It
   * goes through the same script and the same state the route builds, so a screen cannot pass here
   * and fail against the route.
   */
  plantRun(
    opts: {
      agentId?: string;
      version?: number;
      outcome?: FakeRunOutcome;
      threadId?: string;
      /** M09: a summary-only run stores no input or output; `getRun` answers both as null. */
      summaryOnly?: boolean;
      /** The trigger reference a fired run carries (M09 `runs.trigger`: kind, id, firing key). */
      trigger?: Record<string, string>;
      /** When it started, for a test of the time filter; the fake's own clock otherwise. */
      startedAt?: string;
      /** A run of the built-in diagnostic (M09 `diagnostic`, id `diagnostic`) instead of an agent's. */
      diagnostic?: boolean;
      /**
       * Plays the run to its end at once, as a past run is: for a test of what the page shows of an ended run,
       * which should not have to wait on a poll per step (a loaded runner makes that more than a wait's second).
       */
      ended?: boolean;
    } = {},
  ): string {
    const outcome = opts.outcome ?? this.runOutcome;
    const thread = opts.threadId ? { id: opts.threadId, answer: FAKE_RUN_ANSWER } : null;
    const definition: PendingSchemas["DefinitionRef"] = opts.diagnostic
      ? { kind: "diagnostic", id: "diagnostic", version: 1 }
      : { kind: "agent", id: opts.agentId ?? "agt_1", version: opts.version ?? 1 };
    const state = this.newRun(definition, { message: "A question" }, outcome, thread);
    if (opts.summaryOnly) {
      Object.assign(state.run, { summary_only: true, data_kept: false, input: null });
      // Its events carry no data fields either (M09 section 4): what the run produced is not kept.
      state.script = state.script.map((step) => ({
        ...step,
        events: step.events.map((e) => (e.type === "run.output.produced" || e.type === "run.run.succeeded" ? { ...e, payload: {} } : e)),
      }));
    }
    if (opts.trigger) state.run.trigger = { ...opts.trigger };
    if (opts.startedAt) state.run.started_at = opts.startedAt;
    if (opts.ended) this.playRunToEnd(state.run.id);
    return state.run.id;
  }

  /** Plays a planted run's whole script now, so a page reads it ended on its first read (a script edited since is played as it stands). */
  playRunToEnd(runId: string): void {
    this.advanceRun(this.runs.get(runId)!, Infinity);
  }

  // ---- M09 pending actions, run settings and the operator's run caps ---------------------------
  /** The workspace's pending actions, oldest first; `listPendingActions` answers newest first. */
  readonly pendingActions: FakePendingAction[] = [];
  private pendingSeq = 0;
  /** `getRunSettings`: days an ended run is kept (Gaps G12: 30 by default, 1 to 365). */
  retentionDays = 30;
  /**
   * The installation default for each workspace's runs going at once, and the operator's overrides
   * by workspace id. Neither has a read operation in the published document, so a test reads them
   * here to prove a write arrived.
   */
  defaultRunCap = 10;
  readonly workspaceRunCaps = new Map<string, number>();

  /** `getWebAccess` (OpenAgenticFramework#55): a workspace that never chose reads `listed_only`. */
  webAccess: FakeWebAccessMode = "listed_only";
  /** `listAgentHostGrants`: sites allowed with **Always for this agent**, oldest first. */
  readonly hostGrants: FakeHostGrant[] = [];
  /** The host each site card (`host_access`) asks about, by action id: the service keeps it on the row. */
  private readonly siteCardHosts = new Map<string, string>();

  /**
   * Plants a running run with an open site card (`host_access`), as `ask_host` opens one: the subject
   * names the agent (or workflow) by id and the host, the description is the design's sentence, the
   * deadline ten minutes on and resolved as a rejection. **A card never holds its run**: the run stays
   * `running` while the box waits on the answer.
   */
  plantSiteCard(opts: { agentId?: string; host?: string; workflowId?: string; action?: Partial<FakePendingAction> } = {}): { runId: string; actionId: string } {
    const runId = this.plantRun({ agentId: opts.agentId, outcome: "waits" });
    const state = this.runs.get(runId)!;
    state.script[state.script.length - 1] = { status: "running", events: [{ type: "run.pending_action.created", payload: { kind: "host_access" } }] };
    if (opts.workflowId) {
      state.run.definition = { kind: "workflow", id: opts.workflowId, version: 1 };
      state.run.kind = "workflow";
    }
    this.advanceRun(state, Infinity);
    const host = opts.host ?? "mistral.ai";
    const noun = opts.workflowId ? "Workflow" : "Agent";
    const actionId = this.plantPendingAction({
      kind: "host_access",
      run_id: runId,
      created_by_run: runId,
      subject: `${noun} ${state.run.definition.id} wants to open ${host}`,
      description: "The agent found this address itself while working. You did not ask for it by name.",
      deadline: new Date(Date.parse(this.clock()) + 10 * 60_000).toISOString(),
      deadline_outcome: "reject",
      ...opts.action,
    });
    this.siteCardHosts.set(actionId, host);
    for (const event of state.events) if (event.type === "run.pending_action.created") event.payload = { ...event.payload, pending_action_id: actionId };
    return { runId, actionId };
  }

  /** Plants a grant on `agentId`, as **Always for this agent** on a card of `fromRunId` stores one. */
  plantHostGrant(agentId: string, host: string, opts: { fromRunId?: string; by?: string; at?: string } = {}): FakeHostGrant {
    const grant: FakeHostGrant = {
      agent_id: agentId,
      host,
      from_run_id: opts.fromRunId ?? "run_9",
      granted_by: { kind: "user", id: opts.by ?? this.me.user_id },
      granted_at: opts.at ?? "2026-12-17T10:00:00.000Z",
    };
    this.hostGrants.push(grant);
    return grant;
  }

  /**
   * Plants a pending action. A run-created one (the default) has no subject; a person-created one
   * names its creator's user id in `created_by_subject`, which is what the self-answer rule compares.
   */
  plantPendingAction(opts: Partial<FakePendingAction> = {}): string {
    this.pendingSeq += 1;
    const id = opts.id ?? `pact_${this.pendingSeq}`;
    const byRun = (opts.created_by_kind ?? "run") === "run";
    this.pendingActions.push({
      id,
      kind: "tool_approval",
      run_id: null,
      step_id: null,
      created_by_kind: "run",
      created_by_subject: null,
      created_by_run: byRun ? (opts.run_id ?? null) : null,
      ledger_key: null,
      confirms: null,
      content_hash: null,
      used_at: null,
      change_diff: null,
      subject: "Approve a tool call",
      description: "",
      form_schema: null,
      deadline: null,
      deadline_outcome: null,
      status: "open",
      answered_by: null,
      answered_by_kind: null,
      comment: null,
      form_values: null,
      answered_at: null,
      tool_id: null,
      ...opts,
    });
    return id;
  }

  /** Plants a run waiting on a person, and the open `tool_approval` it waits on. */
  plantWaitingRun(opts: { agentId?: string; action?: Partial<FakePendingAction> } = {}): { runId: string; actionId: string } {
    const runId = this.plantRun({ agentId: opts.agentId, outcome: "waits" });
    // It has reached its wait already, as a run somebody is asked about has.
    this.advanceRun(this.runs.get(runId)!, Infinity);
    const actionId = this.plantPendingAction({ run_id: runId, created_by_run: runId, ...opts.action });
    // The event that said the run is waiting names the action, as M09's does (`pending_action_id`).
    for (const event of this.runs.get(runId)!.events)
      if (event.type === "run.pending_action.created") event.payload = { ...event.payload, pending_action_id: actionId };
    return { runId, actionId };
  }

  /**
   * Plants an ended agent run whose engine reported exactly `steps` after it started, as a box would
   * have: how a test of the agent trace puts model calls, tool calls, children and limits on screen.
   * The run ends in `status`; `limitHit`, `parentRunId` and `summaryOnly` set the run's own fields.
   */
  plantTraceRun(opts: {
    agentId?: string;
    steps: { type: string; payload: Record<string, unknown> }[];
    status?: FakeRunStatus;
    limitHit?: string;
    parentRunId?: string;
    awaited?: boolean;
    summaryOnly?: boolean;
  }): string {
    const runId = this.plantRun({ agentId: opts.agentId, outcome: "succeeded", summaryOnly: opts.summaryOnly });
    const state = this.runs.get(runId)!;
    const status = opts.status ?? "succeeded";
    const end: Record<string, { type: string; payload: Record<string, unknown> }> = {
      succeeded: { type: "run.run.succeeded", payload: {} },
      failed: { type: "run.run.failed", payload: { reason: FAKE_RUN_FAILURE_CODE } },
      timed_out: { type: "run.run.timed_out", payload: { limit: opts.limitHit ?? "max_run_time" } },
      cancelled: { type: "run.run.cancelled", payload: {} },
    };
    state.script = [
      ...state.script.slice(0, 3),
      { status: "running", events: opts.steps },
      ...(isRunOver({ status }) ? [{ status, events: [end[status] ?? end.succeeded] }] : []),
    ];
    Object.assign(state.run, {
      limit_hit: opts.limitHit ?? null,
      parent_run_id: opts.parentRunId ?? null,
      root_run_id: opts.parentRunId ? (this.runs.get(opts.parentRunId)?.run.root_run_id ?? opts.parentRunId) : runId,
      awaited: opts.awaited ?? false,
      // A run another run started says so (M09 `started_by`, kind `run`).
      ...(opts.parentRunId ? { started_by: { kind: "run", id: opts.parentRunId } } : {}),
    });
    this.advanceRun(state, Infinity);
    return runId;
  }

  /**
   * `listRunSteps` rows by run id, for the workflow runs planted, in the real `Step` shape (`fake.steps.ts`). Every row
   * listed is checked: a row of another shape fails the test or harness run that reads it (review #283 P1-A).
   */
  readonly runSteps = new Map<string, Step[]>();
  /** How many of the next `listRunSteps` reads fail with a 503, as a service that is restarting does. */
  runStepsFailures = 0;

  /**
   * Plants a workflow run of `workflowId` at `version` playing `script`, one entry per read of its
   * events, with `steps` as its `listRunSteps` rows (a row is listed once its step has started; the fake gives each
   * its `run_id` and `seq`). `advance: true` plays it to the end at once: a past run. A summary-only run keeps no
   * data: its rows' `outputs` are null and its log lines are not in the stream (M09 section 4).
   */
  plantWorkflowRun(opts: {
    workflowId: string;
    version: number | null;
    script: ScriptEntry[];
    steps?: StepSeed[];
    summaryOnly?: boolean;
    testSnapshotId?: string;
    advance?: boolean;
  }): string {
    const definition = { kind: "workflow", id: opts.workflowId, version: opts.version, test_snapshot_id: opts.testSnapshotId ?? null } as PendingSchemas["DefinitionRef"];
    const state = this.newRun(definition, { body: { subject: "Refund now" } }, "succeeded");
    state.run.kind = "workflow";
    state.run.trigger = { kind: "webhook", id: "trg_1", firing_key: "f1" };
    state.script = opts.script.map((entry) => ({
      status: entry.status as FakeRunStatus,
      events: opts.summaryOnly ? entry.events.filter((e) => e.type !== "run.log.appended").map((e) => (e.type === "run.step.succeeded" || e.type === "run.output.produced" ? { ...e, payload: { ...e.payload, output: undefined, data: undefined } } : e)) : entry.events,
    }));
    if (opts.summaryOnly) Object.assign(state.run, { summary_only: true, data_kept: false, input: null });
    if (opts.version === null || opts.testSnapshotId) state.run.test = true;
    this.runSteps.set(state.run.id, stepsOf(state.run.id, opts.steps ?? [], this.clock(), opts.summaryOnly));
    if (opts.advance) this.advanceRun(state, Infinity);
    return state.run.id;
  }

  /** Adds `entries` to a planted run's script, to be played by the next reads of its events. */
  continueRun(runId: string, entries: ScriptEntry[]): void {
    const state = this.runs.get(runId)!;
    state.script = [...state.script, ...entries.map((e) => ({ status: e.status as FakeRunStatus, events: e.events }))];
  }

  /** Replaces the script of a run just started (not yet read) and its `listRunSteps` rows: a harness's own run. */
  replaceRunScript(runId: string, entries: ScriptEntry[], steps: StepSeed[] = []): void {
    const state = this.runs.get(runId)!;
    state.script = entries.map((e) => ({ status: e.status as FakeRunStatus, events: e.events }));
    this.runSteps.set(runId, stepsOf(runId, steps, this.clock(), state.run.summary_only));
  }

  /** Ends a planted run that was left running, with `steps` first: a child finishing behind the screen. */
  finishTraceRun(runId: string, steps: { type: string; payload: Record<string, unknown> }[], status: FakeRunStatus = "succeeded"): void {
    const state = this.runs.get(runId)!;
    state.script = [...state.script, { status, events: [...steps, { type: `run.run.${status}`, payload: {} }] }];
    this.advanceRun(state, Infinity);
  }

  /**
   * `answerPendingAction` as somebody else would, behind the screen: how a test models a second
   * person getting there first.
   */
  answerAsSomebodyElse(actionId: string, decision: "approve" | "reject" = "approve"): void {
    const action = this.pendingActions.find((a) => a.id === actionId);
    if (!action) throw new Error(`no pending action ${actionId}`);
    this.applyAnswer(action, decision, null, { kind: "user", id: "usr_other" });
  }

  /** M18 files by id, in the order they were planted. */
  readonly files = new Map<string, FakeFile>();
  /** A file's own bytes when a test or the gallery planted them (a real picture); else `size` zero bytes. */
  private readonly fileBytes = new Map<string, Uint8Array<ArrayBuffer>>();
  private fileSeq = 0;
  /**
   * The origin download links are minted on. The API's own base URL unless a test sets another, to
   * see that the screen refuses to follow a link that points anywhere else.
   */
  downloadOrigin: string | null = null;

  /** Plants a file a run produced (M18: owner `run`), and answers its id. */
  plantRunFile(runId: string, opts: { name?: string; size?: number; contentType?: string; state?: FakeFile["state"]; pinned?: boolean; expiresAt?: string | null } = {}): string {
    this.fileSeq += 1;
    const id = `fil_${this.fileSeq}`;
    this.files.set(id, {
      id,
      owner: { kind: "run", id: runId },
      name: opts.name ?? `output-${this.fileSeq}.txt`,
      content_type: opts.contentType ?? "text/plain",
      size: opts.size ?? 2048,
      state: opts.state ?? "stored",
      pinned: opts.pinned ?? false,
      expires_at: opts.expiresAt ?? null,
      created_at: this.clock(),
    });
    return id;
  }

  /** Plants an agent's picture (M18: owner `agent`) and names it on the agent, and answers its id. */
  plantAgentPicture(agentId: string, opts: { contentType?: string; size?: number; bytes?: Uint8Array<ArrayBuffer> } = {}): string {
    this.fileSeq += 1;
    const id = `fil_${this.fileSeq}`;
    if (opts.bytes) this.fileBytes.set(id, opts.bytes);
    this.files.set(id, {
      id,
      owner: { kind: "agent", id: agentId },
      name: `picture-${this.fileSeq}.png`,
      content_type: opts.contentType ?? "image/png",
      size: opts.bytes?.length ?? opts.size ?? 68,
      state: "stored",
      pinned: false,
      expires_at: null,
      created_at: this.clock(),
    });
    const agent = this.agents.find((a) => a.id === agentId);
    if (agent) agent.avatar_file_id = id;
    return id;
  }

  /**
   * A new row. A planted agent's robot seed is its own id, as for every agent made before seeds were stored, so the
   * robot a test expects of `agt_1` is still `agt_1`'s; what the API makes passes a free seed (`freeRobotSeed`).
   */
  private newAgent(name: string, seed?: string, givenId?: string): FakeAgent {
    this.agentSeq += 1;
    const id = givenId ?? `agt_${this.agentSeq}`;
    const row: FakeAgent = {
      id,
      name,
      avatar_seed: seed ?? id,
      state: "draft",
      unpublished_changes: false,
      prompt: "",
      // A new agent starts on the workspace's `new_agent_model` (OpenAgenticFramework#573).
      model: this.modelDefaults.new_agent_model ? { ...this.modelDefaults.new_agent_model } : null,
      current_version: null,
      revision: 1,
      created_by: this.me.user_id,
      allowed_hosts: [],
      connections: [],
      examples: [],
      fallback: "use_tenant",
      long_lived: false,
      runner_labels: [],
      summary_only: false,
      // **A new draft is on the release's default engine**, as oaf-api puts it there
      // (`DEFAULT_ENGINE_ID = "minimal"`, M06 *createAgent*). The fake left `engine` unset, so any
      // screen that offers what the engine declares rendered nothing for every planted agent --
      // and a test of such a screen passed by asserting an absence that had nothing to do with the
      // engine's declaration.
      engine: { engine_id: "minimal", version: "0.4.0" },
      engine_settings: {},
      tools: [],
      child_agents: [],
      memory: { conversation: false, notes: false, notes_scope: "agent" },
      created_at: this.clock(),
      updated_at: this.clock(),
    };
    this.agents.push(row);
    this.bumpRevision(row);
    return row;
  }

  /** The next seed of this fake's own stream: `rbt_` and 16 hex, the shape the service hands out. */
  private nextRobotSeed(): string {
    this.robotSeq += 1;
    const next = splitmix32(fnv1a(`robot-${this.robotSeq}`));
    return `rbt_${next().toString(16).padStart(8, "0")}${next().toString(16).padStart(8, "0")}`;
  }

  /** The robot keys the workspace's agents hold, but `except`'s own (it may keep its robot). */
  private takenRobotKeys(except?: string): Set<number> {
    return new Set(this.agents.filter((a) => a.id !== except).map((a) => robotKey(a.avatar_seed)));
  }

  /**
   * The seed to store for an agent being made or changed (M06 amendment, OpenAgenticFramework#240): `proposed` when no
   * other agent of the workspace has its robot, else a free one. `robotTakenNext` makes `proposed` count as taken once.
   */
  private freeRobotSeed(proposed: string | undefined, except?: string): string {
    const taken = this.takenRobotKeys(except);
    const race = this.robotTakenNext && proposed !== undefined;
    this.robotTakenNext = false;
    if (race) taken.add(robotKey(proposed));
    if (proposed !== undefined && !taken.has(robotKey(proposed))) return proposed;
    for (;;) {
      const seed = this.nextRobotSeed();
      if (!taken.has(robotKey(seed))) return seed;
    }
  }

  /** `suggestAgentRobots`: free robots, each different, and with another hue and head than `differ_from`'s. */
  private suggestRobots(req: RecordedRequest): Response {
    const body = req.body as { count?: unknown; differ_from?: string } | undefined;
    const count = body?.count;
    if (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > 12) return errorResponse(422, "request.validation", {}, { field: "count" });
    this.suggestCalls.push({ count, differ_from: body?.differ_from ?? null });
    const taken = this.takenRobotKeys();
    const from = body?.differ_from ? robotFeatures(body.differ_from) : null;
    const seeds: string[] = [];
    while (seeds.length < count) {
      const seed = this.nextRobotSeed();
      const key = robotKey(seed);
      const f = robotFeatures(seed);
      if (taken.has(key) || (from && (f.hue === from.hue || f.head === from.head))) continue;
      taken.add(key);
      seeds.push(seed);
    }
    return json({ seeds });
  }

  /**
   * `lookupAgentRobots`: the seed of any agent of the workspace by id, readable or not, deleted included (the
   * agents here, then `foreignRobots`); an id it does not know is left out.
   */
  private lookupRobots(req: RecordedRequest): Response {
    const ids = (req.body as { ids?: unknown } | undefined)?.ids;
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 100) return errorResponse(422, "request.validation", {}, { field: "ids" });
    // As the service: one malformed id refuses the whole request (oaf-kernel `parse_id`).
    if (ids.some((id) => typeof id !== "string" || !/^agt_[0-9a-f]{32}$/.test(id))) return errorResponse(400, "request.bad_id", {}, { expected_prefix: "agt" });
    this.lookupCalls.push(ids as string[]);
    const items = [...new Set(ids as string[])].flatMap((id) => {
      const seed = this.agents.find((a) => a.id === id)?.avatar_seed ?? this.foreignRobots.get(id);
      return seed ? [{ id, avatar_seed: seed }] : [];
    });
    return json({ items });
  }

  /** Seeds of agents this person may not read (or deleted ones), by id, which only `lookupAgentRobots` answers. */
  readonly foreignRobots = new Map<string, string>();

  /** Each `lookupAgentRobots` call's ids. */
  readonly lookupCalls: string[][] = [];

  /** Each `suggestAgentRobots` call, as asked. */
  readonly suggestCalls: { count: number; differ_from: string | null }[] = [];

  /**
   * A timestamp one second after the last one this fake handed out, so rows created in one test tick
   * still have an order of their own — `new Date()` twice in a row is often the same millisecond, and
   * a list sorted on it would then be sorted on nothing.
   */
  private clockAt = Date.parse("2026-11-12T09:00:00.000Z");
  private clock(): string {
    this.clockAt += 1000;
    return new Date(this.clockAt).toISOString();
  }

  private newRun(
    definition: PendingSchemas["DefinitionRef"],
    input: Record<string, unknown>,
    outcome: FakeRunOutcome,
    thread: { id: string; answer: string } | null = null,
  ): FakeRunState {
    this.runSeq += 1;
    const id = `run_${this.runSeq}`;
    const state: FakeRunState = {
      script: runScript(outcome, thread?.answer),
      position: 0,
      events: [],
      epoch: 1,
      appended: false,
      run: {
        id,
        kind: "agent",
        definition,
        status: "queued",
        status_reason: null,
        failed_step: null,
        limit_hit: null,
        parent_run_id: null,
        root_run_id: id,
        awaited: false,
        trigger: null,
        started_by: { kind: "user", id: this.me.user_id },
        test: false,
        summary_only: false,
        long_lived: false,
        untrusted_input_seen: false,
        refused_hosts: [],
        denied_hosts: [],
        input,
        output: null,
        data_kept: true,
        started_at: this.clock(),
        ended_at: null,
        thread_id: thread?.id ?? null,
      },
    };
    this.runs.set(id, state);
    return state;
  }

  /**
   * Puts the installation back to **first run**, with the printed link's token live.
   *
   * `through` is the last step already finished, so the first pending one is the next: `through: 1`
   * is a clean install whose services are up, `through: 3` is one whose master key is backed up. A
   * `through` of 2 or more means a first admin exists, is the installation operator, is enrolled in
   * two-factor and is signed in — which is the only state from which steps 3 onwards are reachable.
   */
  openFirstRun(opts: { token?: string | null; through?: SetupStepNumber } = {}): void {
    const through = opts.through ?? 1;
    this.setupToken = opts.token === undefined ? FAKE_SETUP_TOKEN : opts.token;
    this.setupCompletedAt = null;
    for (const step of SETUP_STEPS) this.setupSteps[step] = step <= through ? "done" : "pending";
    this.anyUserExists = through >= 2;
    this.masterKeys.length = 0;
    this.sealedBackups.clear();
    this.providers.length = 0;
    this.providerKeys.clear();
    if (through >= 2) {
      // The first admin: installation operator, owner of their first workspace, two-factor enrolled
      // (so `require_operator` passes) and the only account this installation has.
      this.accounts.clear();
      this.me = { ...this.me, is_operator: true, role: "owner", two_factor_enrolled: true };
      this.accounts.set(this.me.email, { password: FAKE_PASSWORD, name: this.me.name, verified: true });
      this.memberships = [{ membership_id: this.me.membership_id, workspace_name: this.tenants[this.me.membership_id].name, role: "owner", state: "active" }];
      this.stepUpDone = true;
      this.refreshCookie = true;
    } else {
      this.accounts.clear();
      this.me = { ...this.me, is_operator: false, two_factor_enrolled: false };
      this.refreshCookie = false;
      this.liveTokens.clear();
      this.stepUpDone = false;
    }
    if (through >= 3) {
      const key = this.createMasterKey();
      key.backup_confirmed_at = new Date("2026-11-04T08:00:00Z").toISOString();
      this.sealedBackups.set(key.key_id, { bytes: sealedBytes(key.key_id), passphraseDigest: passphraseDigest("") });
    }
    if (through >= 4) this.addProvider({ kind: "ollama", name: "Local Ollama", base_url: "http://localhost:11434", status: "ok", last_tested_at: new Date().toISOString() }, null);
  }

  /**
   * What a **restart of the service** leaves behind: everything a database would hold, and nothing
   * a process would.
   *
   * The development harness writes this before a reload and restores it after, which is what lets
   * the browser meet a server whose step state outlived the page (Review Focus 4). Access tokens
   * are deliberately **not** in it: the holder's token lives in the page's memory and is gone on a
   * reload whatever the server did, so it is re-minted from the refresh cookie either way. The
   * recorded second-factor time is in it, because that is a row on the refresh family.
   */
  installationSnapshot(): string {
    return JSON.stringify({
      setupSteps: this.setupSteps,
      // **Not the token**: whether one is live. A restored install answers to `FAKE_SETUP_TOKEN`
      // again, so a harness opened with another token through `?setup_token=` gets the default
      // back after a reload — a loud refusal, not a silent difference.
      setupTokenLive: this.setupToken !== null,
      setupCompletedAt: this.setupCompletedAt,
      recordedUiOrigin: this.recordedUiOrigin,
      anyUserExists: this.anyUserExists,
      masterKeys: this.masterKeys,
      // The sealed bytes are kept and each **passphrase is replaced by its digest**, which is all
      // the confirmation compares (`passphraseDigest`).
      sealedBackups: [...this.sealedBackups.entries()],
      enrolments: [...this.enrolments],
      providers: this.providers,
      // Not the keys: whether each was one the provider refuses, which is all `testProvider` reads.
      providerKeys: [...this.providerKeys.entries()].map(([id, key]) => [id, this.isRejected(key)]),
      // **Without their passwords.** A database holds a hash, never a clear value, so a snapshot
      // that stands in for one must not carry a password either — and this snapshot is written to
      // the browser's `sessionStorage` by the development harness, which is the last place a
      // password-shaped string belongs. A restored account answers to `FAKE_PASSWORD`; a test that
      // signs in after a restart with something it typed earlier is refused
      // `auth.invalid_credentials`, which is a loud failure rather than a silent difference.
      accounts: [...this.accounts.entries()].map(([email, a]) => [email, { ...a, password: FAKE_PASSWORD }]),
      me: this.me,
      memberships: this.memberships,
      tenants: this.tenants,
      refreshCookie: this.refreshCookie,
      stepUpDone: this.stepUpDone,
      // Which workspaces require two-factor is a row, not a process fact, so it outlives a restart.
      requireTwoFactor: [...this.requireTwoFactor],
      signInOptions: this.signInOptions,
      // The host's own shape: a hidden Docker socket is still hidden after a restart, so the next
      // check in the restored page finds what the one before it found.
      runnerProblems: this.runnerProblems,
      runnerUnavailable: this.runnerUnavailable,
      // The network's shape and the allowlist the operator saved: rows and facts that outlive a restart.
      unreachableBaseUrls: [...this.unreachableBaseUrls],
      downBaseUrls: [...this.downBaseUrls],
      egressAllowlist: this.egressAllowlist,
      inboundMailDomain: this.inboundMailDomain,
      publicOrigins: this.publicOrigins,
    });
  }

  restoreInstallation(snapshot: string): void {
    const s = JSON.parse(snapshot) as ReturnType<typeof JSON.parse>;
    this.setupSteps = s.setupSteps;
    this.setupToken = s.setupTokenLive ? FAKE_SETUP_TOKEN : null;
    this.setupCompletedAt = s.setupCompletedAt;
    this.recordedUiOrigin = s.recordedUiOrigin;
    this.anyUserExists = s.anyUserExists;
    this.masterKeys.length = 0;
    this.masterKeys.push(...s.masterKeys);
    this.sealedBackups.clear();
    for (const [k, v] of s.sealedBackups) this.sealedBackups.set(k, v);
    this.enrolments.clear();
    for (const id of s.enrolments) this.enrolments.add(id);
    this.providers.length = 0;
    this.providers.push(...s.providers);
    this.providerKeys.clear();
    for (const [id, rejected] of s.providerKeys as [string, boolean][]) {
      // A stand-in key, refused again if the original was.
      const standIn = rejected ? REJECTED_STAND_IN : STORED_STAND_IN;
      if (rejected) this.rejectedKeys.add(standIn);
      this.providerKeys.set(id, standIn);
    }
    this.accounts.clear();
    for (const [k, v] of s.accounts) this.accounts.set(k, v);
    this.me = s.me;
    this.memberships = s.memberships;
    this.tenants = s.tenants;
    this.refreshCookie = s.refreshCookie;
    this.stepUpDone = s.stepUpDone;
    this.requireTwoFactor.clear();
    for (const id of (s.requireTwoFactor ?? []) as string[]) this.requireTwoFactor.add(id);
    for (const url of (s.unreachableBaseUrls ?? []) as string[]) this.unreachableBaseUrls.add(url);
    for (const url of (s.downBaseUrls ?? []) as string[]) this.downBaseUrls.add(url);
    this.egressAllowlist = s.egressAllowlist ?? [];
    this.inboundMailDomain = s.inboundMailDomain ?? null;
    this.publicOrigins = s.publicOrigins ?? null;
    this.signInOptions = s.signInOptions;
    this.runnerProblems = s.runnerProblems ?? [];
    this.runnerUnavailable = s.runnerUnavailable ?? false;
    // A restored install's key ids must not collide with the ones already in the snapshot.
    this.masterKeySeq = this.masterKeys.length;
    this.providerSeq = this.providers.length;
    this.enrolmentSeq = this.enrolments.size;
  }

  /**
   * A vault with a history, for the keys section: an active key (its backup confirmed or not), a retired one, and a
   * destroyed one, oldest first, as `getVaultStatus` lists them.
   */
  seedVault({ backupConfirmed = true }: { backupConfirmed?: boolean } = {}): { active: string; retired: string; destroyed: string } {
    const destroyed = this.createMasterKey();
    Object.assign(destroyed, { state: "destroyed", retired_at: "2026-10-02T09:00:00.000Z", backup_confirmed_at: "2026-09-01T09:00:00.000Z" });
    const retired = this.createMasterKey();
    Object.assign(retired, { state: "retired", retired_at: "2026-12-02T09:00:00.000Z", backup_confirmed_at: "2026-10-02T09:00:00.000Z" });
    const active = this.createMasterKey();
    active.backup_confirmed_at = backupConfirmed ? "2026-12-12T09:00:00.000Z" : null;
    return { active: active.key_id, retired: retired.key_id, destroyed: destroyed.key_id };
  }

  /** `M03.create_initial_master_key`: the master key and its first installation key together. */
  private createMasterKey(): FakeMasterKeyInfo {
    this.masterKeySeq += 1;
    const info: FakeMasterKeyInfo = {
      // `mk-` plus twelve lowercase hex, as the exact values say.
      key_id: `mk-${this.masterKeySeq.toString(16).padStart(12, "0")}`,
      state: "active",
      backup_confirmed_at: null,
      retired_at: null,
    };
    this.masterKeys.push(info);
    return info;
  }

  /**
   * `startMasterKeyRotation`: refused with `vault.rotation_in_progress` while rows are still on a retired key; otherwise
   * the active key is retired, a new one is active at once, and the rows are re-wrapped in the background.
   */
  private startMasterKeyRotation(): Response {
    if (this.masterRotation !== null) return errorResponse(409, "vault.rotation_in_progress");
    const old = this.masterKeys.find((k) => k.state === "active");
    if (!old) return errorResponse(404, "vault.key_not_found");
    const started_at = new Date().toISOString();
    Object.assign(old, { state: "retired", retired_at: started_at });
    this.createMasterKey();
    this.masterRotation = { retired: old.key_id, rows_left: this.rotationRows, started_at };
    return json({ kind: "master", rows_left: this.rotationRows, damaged_rows: 0, started_at });
  }

  /** `getMasterKeyRotation`: the rows still on the retired key, or `null` once none is left. */
  private masterKeyRotationNow(): Response {
    const now = this.masterRotation;
    if (now === null) return json(null);
    const damaged_rows = now.damaged_rows ?? 0;
    const rows_left = Math.max(damaged_rows, now.rows_left - this.rotationStep);
    if (rows_left === 0) {
      this.masterRotation = null;
      return json(null);
    }
    this.masterRotation = { ...now, rows_left };
    return json({ kind: "master", rows_left, damaged_rows, started_at: now.started_at });
  }

  /**
   * `destroyRetiredMasterKey`: only a retired key; an unknown, pending or destroyed one is `vault.key_not_found`, and a
   * key that does not meet every condition is `vault.destroy_condition_not_met` with `details.failing` (sorted), as
   * oaf-api answers (`lifecycle.py`): the active key always fails the three it names for it.
   */
  private destroyMasterKey(keyId: string): Response {
    const key = this.masterKeys.find((k) => k.key_id === keyId);
    if (!key || key.state === "pending" || key.state === "destroyed") return errorResponse(404, "vault.key_not_found");
    const refused = (failing: string[]) => errorResponse(409, "vault.destroy_condition_not_met", {}, { failing: [...failing].sort() });
    if (key.state === "active") return refused(["grace_elapsed", "new_backup_confirmed", "retention_elapsed"]);
    const active = this.masterKeys.find((k) => k.state === "active");
    const failing = [...(this.destroyWaits.get(keyId) ?? [])];
    if (this.masterRotation?.retired === keyId) failing.push("zero_rows");
    if (active && active.backup_confirmed_at === null) failing.push("new_backup_confirmed");
    if (failing.length > 0) return refused(failing);
    key.state = "destroyed";
    return json(key);
  }

  /** The `fetch` to hand to the client (`openapi-fetch` calls it with a `Request`). */
  readonly fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = input instanceof Request ? input : new Request(input, init);
    const url = new URL(request.url);
    let body: unknown = undefined;
    let raw: string | undefined;
    const sends = request.method !== "GET" && request.method !== "HEAD";
    // A multipart body is read as its fields, with an uploaded file as its text. The sealed
    // master-key backup is the one upload these screens send, and the fake has to compare the bytes
    // that came back with the ones it handed out — which it cannot do from a raw multipart string.
    const contentType = request.headers.get("content-type") ?? "";
    if (sends && contentType.startsWith("multipart/form-data")) {
      body = parseMultipart(await request.clone().text(), contentType);
    } else if (sends) {
      const text = await request.clone().text();
      raw = text;
      if (text) {
        try {
          body = JSON.parse(text);
        } catch {
          body = text;
        }
      }
    }
    const recorded: RecordedRequest = {
      method: request.method,
      path: url.pathname,
      query: url.searchParams,
      headers: new Headers(request.headers),
      credentials: request.credentials,
      body,
      raw,
    };
    this.requests.push(recorded);
    if (this.networkDown) throw new TypeError("Failed to fetch");
    // Ahead of the overrides, so a test that scripts a list route's answer still has the call's
    // page size held to what the service accepts.
    const outOfRange = badLimit(recorded);
    if (outOfRange) return outOfRange;
    const override = this.overrides.find((o) => o.method === recorded.method && o.path === recorded.path && o.times > 0);
    if (override) {
      override.times -= 1;
      return override.handler(recorded);
    }
    const response = await this.route(recorded, request.signal);
    // The service did the work; the answer never reached the browser.
    if (this.lostResponses.delete(`${recorded.method} ${recorded.path}`)) throw new TypeError("network error");
    return response;
  };

  /**
   * Calls (`"METHOD /path"`) whose next answer is lost on the way back: the fake does the work, then
   * the browser sees a network error. How a test models a submit that landed and was never confirmed.
   */
  readonly lostResponses = new Set<string>();

  // ---- scripting -------------------------------------------------------------------------------

  /** Answer the next `times` calls to `method path` with `handler`. */
  on(method: string, path: string, handler: Handler, times = 1): void {
    this.overrides.push({ method, path, handler, times });
  }

  /**
   * What the fake answers `req` with, ignoring the overrides: how an override that holds a request
   * in flight (a test of a pending button) answers it in the end as the service would.
   */
  answerUnheld(req: RecordedRequest): Promise<Response> {
    return this.route(req, new AbortController().signal);
  }

  /** Answer the next call to `method path` with an error body of `code`. */
  failNext(method: string, path: string, status: number, code: string, headers: Record<string, string> = {}): void {
    this.on(method, path, () => errorResponse(status, code, headers));
  }

  setNetworkDown(down: boolean): void {
    this.networkDown = down;
  }

  /** Revoke a token, as expiry does: the next call with it answers `auth.unauthenticated`. */
  expireToken(token: string | null = this.lastToken): void {
    if (token) this.liveTokens.delete(token);
  }

  scriptRunEvents(runId: string, script: StreamScript): void {
    this.streams.set(runId, script);
  }

  /** Record a handoff code as `handleProviderCallback` would, bound to the verifier hash login/start received. */
  issueHandoffCode(code: string): void {
    const start = [...this.requests].reverse().find((r) => r.path === "/v1/auth/login/start");
    const hash = (start?.body as { verifier_hash?: string } | undefined)?.verifier_hash ?? "";
    this.loginCodes.set(code, hash);
  }

  /**
   * The same, bound to a verifier rather than to a `login/start` this fake answered.
   *
   * For the case `issueHandoffCode` cannot serve: the document that started the login has been
   * replaced by the provider's redirect, so this fake never saw that call. What the browser kept is
   * the verifier, and the code has to be bound to its hash for the exchange to be provable at all.
   */
  async issueHandoffCodeForVerifier(code: string, verifier: string): Promise<void> {
    this.loginCodes.set(code, await sha256hex(verifier));
  }

  /** Mint a token as a completed login would (for tests that start signed in). */
  mintToken(membershipId = this.me.membership_id): string {
    this.tokenSeq += 1;
    const token = `tok_${this.tokenSeq}`;
    this.liveTokens.set(token, membershipId);
    this.lastToken = token;
    return token;
  }

  requestsTo(path: string, method?: string): RecordedRequest[] {
    return this.requests.filter((r) => r.path === path && (!method || r.method === method));
  }

  // ---- routing ---------------------------------------------------------------------------------

  private bearer(req: RecordedRequest): string | null {
    const value = req.headers.get("authorization");
    if (!value?.startsWith("Bearer ")) return null;
    const token = value.slice("Bearer ".length);
    return this.liveTokens.has(token) ? token : null;
  }

  /**
   * A login that stopped for a second factor: an attempt the service remembers, and **no cookie and
   * no token**. Both halves matter to a screen, which is why this is one place rather than two.
   */
  private secondFactorRequired(email: string): Response {
    this.attemptSeq += 1;
    const attempt = `att_${this.attemptSeq}`;
    this.attempts.set(attempt, email);
    return json({ second_factor_required: true, attempt_id: attempt });
  }

  private tokenBody(membershipId: string) {
    const token = this.mintToken(membershipId);
    return { access_token: token, expires_at: new Date(Date.now() + 15 * 60_000).toISOString() };
  }

  private authGuard(req: RecordedRequest): Response | null {
    if (req.headers.get("x-oaf-auth") !== "1") return errorResponse(400, "auth.auth_header_required");
    return null;
  }

  /** M05's connections, OAuth apps, MCP servers, extensions and trust roots (oaf-api#42, #43, #44). */
  readonly connections: FakeConnections = new FakeConnections({
    userId: () => this.me.user_id,
    target: (kind, id) => this.assignmentTarget(kind, id),
    targetIds: (kind) => (kind === "agent" ? this.agents.map((a) => a.id) : this.workflows.rows.map((w) => w.id)),
    namedBy: (kind, id) => this.namedConnections(kind, id),
    may: (action) => ROLE_ACTIONS[this.me.role].includes(action),
    isAdmin: () => this.me.role === "admin" || this.me.role === "owner",
    isOperator: () => this.me.is_operator,
    clock: () => this.clock(),
    json: (body, status) => json(body, status),
    error: (status, code, details) => errorResponse(status, code, {}, details),
    page: (items, prefix) => pageOf(items, this.currentRequest!, prefix),
    addTool: (tool) => this.tools.push(tool),
  });
  /**
   * Who may read or edit an agent or workflow, for the secret assignment operations
   * (OpenAgenticFramework#671 slice 1c). The fake keeps no per-target shares: every member reads
   * every one, and edits it with `agent.edit` / `workflow.edit`. A test narrows one with
   * `targetAccess` (`"hidden"`: the viewer may not read it; `"read"`: read, not edit).
   */
  readonly targetAccess = new Map<string, "hidden" | "read">();

  private assignmentTarget(kind: "agent" | "workflow", id: string): FakeTarget | null {
    const access = this.targetAccess.get(`${kind}:${id}`);
    if (access === "hidden") return null;
    const editable = access !== "read" && this.may(`${kind}.edit`);
    const name = kind === "agent" ? this.agents.find((a) => a.id === id)?.name : this.workflows.rows.find((w) => w.id === id)?.name;
    return name === undefined ? null : { name, editable, named: this.namedConnections(kind, id) };
  }

  /** The connections an agent (its `connections`) or a workflow (its nodes' `connection_id`) names. */
  private namedConnections(kind: "agent" | "workflow", id: string): string[] {
    if (kind === "agent") return [...(this.agents.find((a) => a.id === id)?.connections ?? [])];
    const flow = this.workflows.rows.find((w) => w.id === id);
    return (flow?.graph.nodes ?? []).flatMap((n) => {
      const c = (n.settings as Record<string, unknown> | undefined)?.connection_id;
      return typeof c === "string" && c !== "" ? [c] : [];
    });
  }

  private async route(req: RecordedRequest, signal: AbortSignal): Promise<Response> {
    const p = req.path;
    if (p === "/v1/health") return json({ status: "ok", version: "0.0.1", commit: "abc123" });

    // M17's two operations that are not reached with a session: the status, which needs no
    // credential at all, and the first admin, which presents the setup link instead of one.
    if (req.method === "GET" && p === "/v1/setup") return json(this.setupStatus());
    if (req.method === "POST" && p === "/v1/setup/admin") return this.createFirstAdmin(req);
    if (req.method === "POST" && p === "/v1/setup/recovery") return this.recoverOperatorAccess(req);

    if (p.startsWith("/v1/auth/")) {
      const guard = this.authGuard(req);
      if (guard) return guard;
      const cookie = req.credentials === "include" && this.refreshCookie;
      switch (`${req.method} ${p}`) {
        case "POST /v1/auth/login/start":
          return badVerifierHash((req.body as { verifier_hash?: unknown } | undefined)?.verifier_hash) ?? json({ redirect_url: "https://idp.example.test/authorize" });
        case "POST /v1/auth/login/complete": {
          const { code, verifier } = req.body as { code: string; verifier: string };
          const hash = this.loginCodes.get(code);
          this.loginCodes.delete(code);
          if (hash === undefined) return errorResponse(400, "auth.handoff_invalid");
          if ((await sha256hex(verifier ?? "")) !== hash) return errorResponse(400, "auth.verifier_mismatch");
          // A provider login stops for a second factor exactly as a password login does: the code
          // was spent, and still no cookie and no token until `completeSecondFactor`.
          if (this.secondFactorEmails.has(this.me.email)) return this.secondFactorRequired(this.me.email);
          this.refreshCookie = true;
          return json(this.tokenBody(this.me.membership_id));
        }
        case "GET /v1/auth/sign-in-options":
          return json(this.signInOptions);
        case "POST /v1/auth/login/password": {
          const { email, password } = req.body as { email: string; password: string };
          const account = this.accounts.get(email);
          if (!account || account.password !== password) return errorResponse(401, "auth.invalid_credentials");
          // An account exists from the moment it is created and cannot sign in until its address is
          // confirmed. Without this the fake let a brand-new account straight in, and a test of
          // "sign up, verify, sign in" proved nothing about the verification in the middle.
          if (!account.verified) return errorResponse(403, "auth.email_not_verified");
          // One identity at a time, as a browser has: whoever signs in is who `me` then is.
          this.me = { ...this.me, email, name: account.name };
          if (this.secondFactorEmails.has(email)) return this.secondFactorRequired(email);
          this.refreshCookie = true;
          return json(this.tokenBody(this.me.membership_id));
        }
        case "POST /v1/auth/login/second-factor": {
          const { attempt_id: attempt, code } = req.body as { attempt_id: string; code: string };
          if (!this.attempts.has(attempt)) return errorResponse(400, "auth.handoff_invalid");
          if (code !== FAKE_STEP_UP_CODE) return errorResponse(400, "auth.second_factor_invalid");
          this.attempts.delete(attempt);
          this.refreshCookie = true;
          return json(this.tokenBody(this.me.membership_id));
        }
        case "POST /v1/auth/sign-up": {
          const body = req.body as { email: string; password: string; name: string; language: string; invitation_token?: string | null };
          if (body.invitation_token) {
            // An invitation has to exist, be unspent, and be the one sent to this address.
            const invitation = this.invitations.get(body.invitation_token);
            if (!invitation || invitation.used) return errorResponse(400, "auth.invitation_invalid");
            const row = this.invitationRows.find((r) => r.token === body.invitation_token);
            if (row && Date.parse(row.expires_at) <= this.clockAt) return errorResponse(400, "auth.invitation_expired");
            if (invitation.email !== null && invitation.email !== body.email)
              return errorResponse(400, "auth.invitation_email_mismatch");
          } else if (this.signInOptions.sign_up === "invite_only") {
            return errorResponse(403, "auth.signup_closed");
          } else if (this.signUpDomains.length > 0 && !this.signUpDomains.includes(body.email.split("@").pop()!.toLowerCase())) {
            return errorResponse(403, "auth.signup_domain_not_allowed");
          }
          if (this.accounts.has(body.email)) return errorResponse(409, "auth.email_taken");
          if (body.password.length < 12) return errorResponse(422, "auth.weak_password");
          if (body.invitation_token) this.invitations.get(body.invitation_token)!.used = true;
          // The account exists and is **unverified**: 202 is not a session and not an admission.
          this.accounts.set(body.email, { password: body.password, name: body.name, verified: false, invitation_token: body.invitation_token ?? undefined });
          this.signUps.push(body);
          // 202: the account exists and is unverified. No token and no cookie are issued here.
          return json({ verification: this.verificationDelivery }, 202);
        }
        case "POST /v1/auth/email-verification": {
          const { token } = req.body as { token: string };
          const owner = this.verificationTokens.get(token);
          if (owner === undefined) return errorResponse(400, "auth.token_invalid");
          this.verificationTokens.delete(token);
          const account = this.accounts.get(owner);
          // Confirming the address is what admits the account, so it has to change its state here
          // rather than only spend the token.
          if (account) account.verified = true;
          // An invite used at sign-up is accepted here, as the service does, unless it was taken
          // back in between: then the address is still confirmed and nobody joins.
          const row = account?.invitation_token ? this.invitationRows.find((r) => r.token === account.invitation_token) : undefined;
          // As the contract has it: an invited account gets no workspace of its own, and an invite
          // refused at this point still confirms the address and says why.
          if (row?.state === "pending") {
            this.acceptInvitationRow(row);
            return json({ workspace: null });
          }
          if (account?.invitation_token) return json({ workspace: null, invitation_error: "auth.invitation_invalid" });
          return json({ workspace: { membership_id: this.me.membership_id, state: "active" } });
        }
        case "POST /v1/auth/invitation-code": {
          // confirmInvitationCode: one refusal for every miss, a try counted only once the password
          // matched, five wrong tries and the code is spent; then the address is confirmed and the
          // invite accepted, as the emailed link would.
          const body = req.body as { email: string; password: string; code: string };
          const refuse = () => errorResponse(400, "auth.invitation_code_invalid");
          const account = this.accounts.get(body.email);
          if (!account || account.verified || account.password !== body.password || !account.invitation_token) return refuse();
          const row = this.invitationRows.find((r) => r.token === account.invitation_token);
          if (!row?.code) return refuse();
          row.code_guesses = (row.code_guesses ?? 0) + 1;
          if (row.code_guesses > 5) return refuse();
          const typed = body.code.toUpperCase().replace(/[\s-]/g, "");
          if (typed !== row.code.replace("-", "")) return refuse();
          account.verified = true;
          if (row.state === "pending" && Date.parse(row.expires_at) > this.clockAt) {
            this.acceptInvitationRow(row);
            return json({});
          }
          return json({ invitation_error: "auth.invitation_invalid" });
        }
        case "POST /v1/auth/invitations": // not published; here so an unknown auth path still 404s
          return errorResponse(404, "request.not_found");
        case "POST /v1/auth/password-reset": {
          // 202 for every address, known or not: a different answer would enumerate accounts.
          this.resetRequests.push((req.body as { email: string }).email);
          return new Response(null, { status: 202 });
        }
        case "POST /v1/auth/password-reset/confirm": {
          const { token, password } = req.body as { token: string; password: string };
          const owner = this.resetTokens.get(token);
          if (owner === undefined) return errorResponse(400, "auth.token_invalid");
          if (password.length < 12) return errorResponse(422, "auth.weak_password");
          this.resetTokens.delete(token);
          const account = this.accounts.get(owner);
          if (account) account.password = password;
          return new Response(null, { status: 204 });
        }
        case "POST /v1/auth/refresh":
          this.refreshCalls += 1;
          if (!cookie) return errorResponse(401, "auth.refresh_invalid");
          if (this.stepUpRequired.has(this.me.membership_id) && !this.stepUpDone)
            return errorResponse(403, "auth.step_up_required");
          return json(this.tokenBody(this.me.membership_id));
        case "POST /v1/auth/switch": {
          if (!this.bearer(req) || !cookie) return errorResponse(401, "auth.unauthenticated");
          const id = (req.body as { membership_id: string }).membership_id;
          if (!this.tenants[id]) return errorResponse(404, "auth.membership_not_found");
          // Switching into a workspace that requires two-factor (oaf-api#122): the same refusal as
          // every other call for somebody who has not enrolled, and a step-up for somebody who has
          // but gave no code in this sign-in. The order matters — an unenrolled person cannot
          // answer a step-up, so asking them for a code would be a prompt with no way to satisfy it.
          if (this.requireTwoFactor.has(id)) {
            if (!this.me.two_factor_enrolled) return errorResponse(403, "auth.two_factor_enrolment_required");
            if (!this.stepUpDone) return errorResponse(401, "auth.step_up_required");
          }
          if (this.stepUpRequired.has(id) && !this.stepUpDone) return errorResponse(403, "auth.step_up_required");
          this.me = { ...this.me, membership_id: id };
          return json(this.tokenBody(id));
        }
        case "POST /v1/auth/step-up": {
          if (!this.bearer(req) || !cookie) return errorResponse(401, "auth.unauthenticated");
          if ((req.body as { code: string }).code !== FAKE_STEP_UP_CODE)
            return errorResponse(400, "auth.second_factor_invalid");
          this.stepUpDone = true;
          return new Response(null, { status: 204 });
        }
        case "POST /v1/auth/logout":
        case "POST /v1/auth/logout-all": {
          const token = this.bearer(req);
          if (!token) return errorResponse(401, "auth.unauthenticated");
          if (p.endsWith("logout-all")) this.liveTokens.clear();
          else this.liveTokens.delete(token);
          this.refreshCookie = false;
          return new Response(null, { status: 204 });
        }
        default:
          return errorResponse(404, "request.not_found");
      }
    }

    // `receiveWebhook` (M11): an outside sender's call, authenticated by the hook's own secret.
    if (req.method === "POST" && p.startsWith("/v1/hooks/")) return this.receiveWebhook(req, p.slice("/v1/hooks/".length));

    // An approval link is its own credential (M13, ruling R16), and never a session's.
    const link = approvalLinkCredential(req);
    if (link !== null) return this.routeApprovalLink(req, p, link);

    const token = this.bearer(req);
    if (!token) return errorResponse(401, "auth.unauthenticated");
    const membershipId = this.liveTokens.get(token)!;

    // **The first-admin exception** (M01 section 2 *Operator two-factor*). The session
    // `create_first_admin` hands off has no second factor, because none can exist yet, so until
    // its user confirms enrolment it is admitted only to `getCurrentUser`, the enrolment pair,
    // `logout` and `getSetupStatus`. Every other call is `auth.two_factor_enrolment_required`.
    //
    // The fake enforces it because the wizard's behaviour depends on it: a fake that let this
    // session read `/v1/tenant` would hide a step-2 screen that reaches for the shell's data.
    // It holds the operator only: anybody else may use the product without two-factor.
    if (this.me.is_operator && !this.me.two_factor_enrolled && !FIRST_ADMIN_ALLOWED.has(`${req.method} ${p}`)) {
      return errorResponse(403, "auth.two_factor_enrolment_required");
    }

    // **A member of a workspace that requires two-factor, who has not enrolled** (oaf-api#122). The
    // same refusal as the first-admin exception and a narrower allowance: no `getSetupStatus`. The
    // session is good for enrolling and for leaving, and for nothing else — so a shell that read the
    // workspace or the memberships would be refused, which is exactly what the gate reacts to.
    if (this.requireTwoFactor.has(membershipId) && !this.me.two_factor_enrolled && !ENROLMENT_ALLOWED.has(`${req.method} ${p}`)) {
      return errorResponse(403, "auth.two_factor_enrolment_required");
    }

    const setupRoute = this.routeSetup(req, p);
    if (setupRoute) return setupRoute;

    if (req.method === "GET" && p === "/v1/me") {
      // The operator's setting decides, as the service's `oaf.may_create_workspace()` does.
      const mayCreate = this.me.may_create_workspace && (this.workspaceCreation === "anyone" || this.me.is_operator);
      return json({ ...this.me, membership_id: membershipId, may_create_workspace: mayCreate }, 200, { etag: `"me-${this.me.name}-${this.me.theme}"` });
    }
    if (req.method === "PATCH" && p === "/v1/me") {
      this.me = { ...this.me, ...(req.body as Partial<FakeMe>) };
      return json(this.me);
    }
    if (req.method === "GET" && p === "/v1/me/memberships") return this.listMemberships(req);
    if (req.method === "POST" && p === "/v1/me/workspaces") return this.createMyWorkspace(req);
    if (req.method === "GET" && p === "/v1/tenant") return json(this.tenants[membershipId]);
    // M01 `getTenantAuthPolicy` / `updateTenantAuthPolicy` (oaf-ui#56). Read by any member, changed
    // by the owner alone — an admin is refused `auth.forbidden`, which is why the screen shows them
    // the value and no switch.
    if (p === "/v1/tenant/auth-policy") {
      if (req.method === "GET") return json({ require_two_factor: this.requireTwoFactor.has(membershipId) });
      if (req.method === "PUT") {
        if (this.me.role !== "owner") return errorResponse(403, "auth.forbidden");
        const on = (req.body as { require_two_factor: boolean }).require_two_factor;
        // Nobody's session ends here: the service asks people for a code at their next sign-in.
        if (on) this.requireTwoFactor.add(membershipId);
        else this.requireTwoFactor.delete(membershipId);
        return json({ require_two_factor: on });
      }
    }
    if (req.method === "GET" && p === "/v1/roles") {
      return json(Object.entries(ROLE_ACTIONS).map(([role, actions]) => ({ role, actions })));
    }
    if (req.method === "POST" && p === "/v1/tenant/deletion") return this.deleteTenant(membershipId, req);

    const engineRoute = this.routeEngines(req, p);
    if (engineRoute !== null) return engineRoute;
    const providerRoute = this.routeProvider(req, p);
    if (providerRoute) return providerRoute;

    const catalogueRoute = this.routeCatalogue(req, p);
    if (catalogueRoute) return catalogueRoute;

    const assistantRoute = this.routeAssistant(req, p);
    if (assistantRoute) return assistantRoute;

    const alertRoute = this.routeAlerts(req, p);
    if (alertRoute) return alertRoute;

    const usageRoute = this.routeUsage(req, p);
    if (usageRoute) return usageRoute;

    // M06's specialisation catalogue (design 7.3 step 1), as `listAgentSpecialisations` answers it.
    if (req.method === "GET" && p === "/v1/agent-specialisations") return pageOf(this.specialisations, req, "spcur");

    const agentRoute = this.routeAgent(req, p);
    if (agentRoute) return agentRoute;

    const triggerRoute = this.routeTriggers(req, p);
    if (triggerRoute) return triggerRoute;

    const testRun = this.routeWorkflowTestRun(req, p);
    if (testRun) return testRun;

    this.currentRequest = req;
    const workflowRoute = this.workflowSamples.route(req, p) ?? this.workflows.route(req, p) ?? this.starters.route(req, p);
    if (workflowRoute) return workflowRoute;

    // The definition export and import (oaf-api#98), after the workflow routes: it reads them.
    const definitionRoute = this.definitions.route(req, p);
    if (definitionRoute) return definitionRoute;

    const toolRoute = this.routeTools(req, p) ?? this.routeMembers(req, p);
    if (toolRoute) return toolRoute;

    const threadRoute = this.routeThreads(req, p) ?? this.routeNotes(req, p) ?? this.routeKnowledge(req, p) ?? this.routeHostGrants(req, p) ?? this.routeAgentTests(req, p);
    if (threadRoute) return threadRoute;

    const fileRoute = this.routeFiles(req, p) ?? this.routeFileUpload(req, p);
    if (fileRoute) return fileRoute;

    const runRoute = this.routeRun(req, p);
    if (runRoute) return runRoute;

    const pendingRoute = this.routePendingActions(req, p);
    if (pendingRoute) return pendingRoute;

    const passwordRoute = this.routePasswords(req, p);
    if (passwordRoute) return passwordRoute;

    const invitationRoute = this.routeInvitations(req, p);
    if (invitationRoute) return invitationRoute;

    const settingsRoute = this.routeRunSettings(req, p);
    if (settingsRoute) return settingsRoute;

    const accessRoute = this.access.route(req, p);
    if (accessRoute) return accessRoute;

    const teamRoute = this.teams.route(req, p) ?? this.exports.route(req, p);
    if (teamRoute) return teamRoute;

    const apisRoute = this.apis.route(req, p);
    if (apisRoute) return apisRoute;

    const apiKeyRoute = this.apiKeys.route(req, p);
    if (apiKeyRoute) return apiKeyRoute;

    const notificationRoute = this.notifications.route(req, p);
    if (notificationRoute) return notificationRoute;

    const connectionRoute = this.connections.route(req, p);
    if (connectionRoute) return connectionRoute;

    const stream = /^\/v1\/runs\/([^/]+)\/events\/stream$/.exec(p);
    if (req.method === "GET" && stream) return this.streamEvents(stream[1], req, signal);

    return errorResponse(404, "request.not_found");
  }

  // ---- M17 public addresses (oaf-ui#61) ---------------------------------------------------------

  private currentOrigins(): { api_public_origin: string; ui_origins: string[] } {
    return this.publicOrigins ?? { api_public_origin: this.baseUrl, ui_origins: [this.recordedUiOrigin ?? globalThis.location?.origin ?? "http://localhost"] };
  }

  /** oaf-api's `warnings_for`: `cross_site` when an interface address is on another site (last two labels) than the API's, `not_https` when any address is plain http. */
  private originsWithWarnings(): FakePublicOrigins {
    const { api_public_origin, ui_origins } = this.currentOrigins();
    const site = (origin: string) => {
      const labels = origin.split("://")[1].split(":")[0].split(".");
      return labels.slice(-2).join(".");
    };
    const warnings: FakePublicOrigins["warnings"] = [];
    if (ui_origins.some((ui) => site(ui) !== site(api_public_origin))) warnings.push("cross_site");
    if ([api_public_origin, ...ui_origins].some((o) => o.startsWith("http://"))) warnings.push("not_https");
    return { api_public_origin, ui_origins: [...ui_origins], warnings };
  }

  /** `setPublicOrigins`: the whole pair replaced, with oaf-api's refusals (`check_origins`): more than 32 interface addresses, then any address outside the grammar. */
  private setPublicOrigins(req: RecordedRequest): Response {
    const body = req.body as { api_public_origin?: unknown; ui_origins?: unknown } | undefined;
    if (typeof body?.api_public_origin !== "string" || !Array.isArray(body.ui_origins) || !body.ui_origins.every((o) => typeof o === "string"))
      return errorResponse(422, "request.validation");
    const ui = body.ui_origins as string[];
    if (ui.length > 32) return errorResponse(400, "request.validation", {}, { field: "ui_origins", max: 32 });
    if (![body.api_public_origin, ...ui].every(isFakeOrigin)) return errorResponse(400, "setup.origin_invalid");
    this.publicOrigins = { api_public_origin: body.api_public_origin, ui_origins: [...ui] };
    return json(this.originsWithWarnings());
  }

  // ---- M01 sign-in providers (oaf-ui#61) -----------------------------------------------------------

  /** The last body each provider was configured with, secret included, for tests to read; oaf-api keeps the secret in M3. */
  readonly signInConfigs = new Map<string, { client_id: string; client_secret: string; issuer?: string | null }>();

  /**
   * `configureSignInProvider` with oaf-api's refusals, in its order: the body's schema first, in oaf-kernel's shape
   * (`details.errors[].loc`: the kind in the path, a client ID or secret of the wrong length); then the route's own
   * checks, which name the field as `details.field` (`routes_operator.py`): an issuer missing or sent for Google, the
   * issuer rule, Microsoft's issuer, a blank client ID.
   */
  private configureSignInProvider(kind: string, req: RecordedRequest): Response {
    const schemaRefused = (field: string) =>
      errorResponse(422, "request.validation", {}, { errors: [{ loc: field === "provider" ? ["path", field] : ["body", field], msg: "invalid", type: "value_error" }] });
    const routeRefused = (field: string) => errorResponse(422, "request.validation", {}, { field });
    if (kind !== "google" && kind !== "microsoft" && kind !== "oidc") return schemaRefused("provider");
    const body = req.body as { client_id?: unknown; client_secret?: unknown; issuer?: unknown } | undefined;
    if (typeof body?.client_id !== "string" || body.client_id.length < 1 || body.client_id.length > 200) return schemaRefused("client_id");
    if (typeof body.client_secret !== "string" || body.client_secret.length < 1 || body.client_secret.length > 500) return schemaRefused("client_secret");
    const issuer = body.issuer ?? null;
    if (issuer !== null && (typeof issuer !== "string" || issuer.length > 500)) return schemaRefused("issuer");
    if ((kind !== "google") !== (issuer !== null)) return routeRefused("issuer");
    if (typeof issuer === "string" && !/^https:\/\/[A-Za-z0-9][A-Za-z0-9.-]*(:[0-9]{1,5})?([/?][!-"$-~]*)?$/.test(issuer)) return routeRefused("issuer");
    if (kind === "microsoft" && !/^https:\/\/login[.]microsoftonline[.]com\/([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|organizations|consumers|common)\/v2[.]0$/.test(String(issuer)))
      return routeRefused("issuer");
    if (!body.client_id.trim()) return routeRefused("client_id");
    this.signInConfigs.set(kind, { client_id: body.client_id, client_secret: body.client_secret, issuer: issuer as string | null });
    if (!this.signInProviders.includes(kind)) this.signInProviders = [...this.signInProviders, kind];
    return json({ kind, configured: true });
  }

  // ---- M17 first run, M01 enrolment, M03 master key (the routes) ------------------------------

  /** `getSetupStatus`: whether setup is open, each step's state, and the recorded origins. */
  private setupStatus(): FakeSetupStatus {
    return {
      open: this.setupCompletedAt === null,
      steps: SETUP_STEPS.map((step) => ({ step, state: this.setupSteps[step] })),
      completed_at: this.setupCompletedAt,
      origins: this.recordedUiOrigin === null ? null : { api_public_origin: this.baseUrl, ui_origins: [this.recordedUiOrigin] },
    };
  }

  /** The setup link from `Authorization: Setup <token>`; it is not a platform credential. */
  private setupLink(req: RecordedRequest): string | null {
    const value = req.headers.get("authorization");
    return value?.startsWith("Setup ") ? value.slice("Setup ".length) : null;
  }

  /**
   * `createFirstAdmin`. Checked in the order the service checks: the link, then whether setup is
   * still open, then whether any user already exists, then the origin, then the body.
   *
   * It answers a **handoff code and no cookie** (ADR 0009 point 4), so the browser's session is
   * minted by `completeLogin` with the verifier whose hash arrived here — never from setup.
   */
  private createFirstAdmin(req: RecordedRequest): Response {
    const link = this.setupLink(req);
    if (link === null || link !== this.setupToken) return errorResponse(401, "setup.token_invalid");
    if (this.setupCompletedAt !== null) return errorResponse(409, "setup.already_completed");
    // Step 1 is the services being up, recorded by `first-boot`; nothing is created before it.
    if (this.setupSteps[1] !== "done") return errorResponse(409, "setup.step_out_of_order");
    // Refused once **any** user exists, not only an operator (ruled 2026-10-31) — which is what a
    // double submit of this form looks like from the service.
    if (this.anyUserExists) return errorResponse(409, "auth.setup_already_done");
    const body = req.body as { email?: string; password?: string; name?: string; language?: string; verifier_hash?: string; ui_origin?: string; workspace_name?: string | null };
    if (!/^https?:\/\/[^/\s]+/.test(body.ui_origin ?? "")) return errorResponse(400, "setup.origin_invalid");
    if (!body.email || !body.name || !body.verifier_hash) return errorResponse(422, "request.validation");
    const badHash = badVerifierHash(body.verifier_hash);
    if (badHash) return badHash;
    if ((body.password ?? "").length < 12) return errorResponse(422, "auth.weak_password");
    this.anyUserExists = true;
    this.recordedUiOrigin = body.ui_origin!;
    const workspace = body.workspace_name?.trim() || body.name;
    const membershipId = this.me.membership_id;
    this.accounts.clear();
    this.accounts.set(body.email, { password: body.password!, name: body.name, verified: true });
    this.me = {
      ...this.me,
      user_id: "usr_first_admin",
      name: body.name,
      email: body.email,
      language: body.language === "es" ? "es" : "en",
      role: "owner",
      is_operator: true,
      // No second factor exists yet: this is the first-admin exception, and the step that follows.
      two_factor_enrolled: false,
    };
    this.stepUpDone = false;
    this.memberships = [{ membership_id: membershipId, workspace_name: workspace, role: "owner", state: "active" }];
    this.tenants = { ...this.tenants, [membershipId]: { ...this.tenants[membershipId], name: workspace } };
    const code = `hoc_${this.tokenSeq + 1}`;
    this.loginCodes.set(code, body.verifier_hash);
    return json({ handoff_code: code }, 201);
  }

  /**
   * A finished install whose operator is `me`, with a recovery link printed for them, as
   * `oaf-admin setup-link` does once setup is finished.
   */
  printRecoveryLink(token = FAKE_RECOVERY_TOKEN): void {
    this.recoveryToken = token;
    this.me = { ...this.me, is_operator: true, role: "owner", two_factor_enrolled: true };
    this.accounts.set(this.me.email, { password: FAKE_PASSWORD, name: this.me.name, verified: true });
  }

  /**
   * `recoverOperatorAccess`, in the service's order: the link (a recovery one, setup finished), the
   * body, and only then the address — which spends the link even when it names nobody, so one link
   * answers "is this the operator" once. A reset revokes every session and removes the enrolment.
   */
  private recoverOperatorAccess(req: RecordedRequest): Response {
    const link = this.setupLink(req);
    if (link === null || link !== this.recoveryToken || this.setupCompletedAt === null) return errorResponse(401, "setup.token_invalid");
    const body = req.body as { email?: string; password?: string; verifier_hash?: string };
    if (!body.email || !body.verifier_hash) return errorResponse(422, "request.validation");
    const badHash = badVerifierHash(body.verifier_hash);
    if (badHash) return badHash;
    if ((body.password ?? "").length < 12) return errorResponse(422, "auth.weak_password");
    this.recoveryToken = null;
    if (!this.me.is_operator || body.email !== this.me.email) return errorResponse(404, "auth.user_not_found");
    this.accounts.set(body.email, { password: body.password!, name: this.me.name, verified: true });
    this.me = { ...this.me, two_factor_enrolled: false };
    this.liveTokens.clear();
    this.refreshCookie = false;
    this.stepUpDone = false;
    const code = `hoc_${this.tokenSeq + 1}`;
    this.loginCodes.set(code, body.verifier_hash);
    return json({ handoff_code: code });
  }

  /**
   * Start an enrolment as `startTwoFactorEnrollment` does, and answer its id. Public for a page that
   * opens on a setup already in progress, started by an earlier load of it: the browser holds
   * nothing of it, as after a reload.
   */
  plantPendingEnrolment(): string {
    this.enrolmentSeq += 1;
    const id = `enr_${this.enrolmentSeq}`;
    // As the service does it: one pending secret per person, so a second start replaces the first.
    this.enrolments.clear();
    this.enrolments.add(id);
    return id;
  }

  /**
   * The setup, enrolment and operator-vault routes a session reaches, or `null` when `path` is not
   * one of them. Every operator route asks what `require_operator(recent_second_factor=True)` asks:
   * the installation operator, with a second factor inside the step-up window.
   */
  private routeSetup(req: RecordedRequest, path: string): Response | null {
    const call = `${req.method} ${path}`;

    if (call === "POST /v1/me/two-factor") {
      if (this.me.two_factor_enrolled) return errorResponse(409, "auth.two_factor_already_enrolled");
      const id = this.plantPendingEnrolment();
      const secret = `JBSWY3DPEHPK3PX${"PQRSTUVWXYZ234567"[(this.enrolmentSeq - 1) % 17]}`;
      // The URI carries no real seed: the fake accepts one fixed code, as it does for step-up.
      const label = encodeURIComponent(this.me.email);
      return json({ enrollment_id: id, otpauth_uri: `otpauth://totp/OpenAgenticFramework:${label}?secret=${secret}&issuer=OpenAgenticFramework&algorithm=SHA1&digits=6&period=30` });
    }
    // `getTwoFactorStatus`: whether it is on and whether a started setup waits, never the secret.
    if (call === "GET /v1/me/two-factor") {
      const enrolled = this.me.two_factor_enrolled;
      return json({ enrolled, pending: !enrolled && this.enrolments.size > 0 });
    }
    // `cancelTwoFactorEnrollment`: the pending secret stops working. Nothing pending is no error.
    if (call === "DELETE /v1/me/two-factor/enrollment") {
      if (this.me.two_factor_enrolled) return errorResponse(409, "auth.two_factor_already_enrolled");
      this.enrolments.clear();
      return new Response(null, { status: 204 });
    }
    if (call === "POST /v1/me/two-factor/confirmation") {
      const { enrollment_id: id, code } = req.body as { enrollment_id: string; code: string };
      // A replaced or unknown enrolment answers as a wrong code does.
      if (!this.enrolments.has(id)) return errorResponse(401, "auth.second_factor_invalid");
      if (code !== FAKE_STEP_UP_CODE) return errorResponse(400, "auth.second_factor_invalid");
      this.enrolments.delete(id);
      this.me = { ...this.me, two_factor_enrolled: true };
      // It records the factor's time on the family exactly as a successful step-up does, so
      // `require_operator` passes straight after without a separate step-up (M01 section 2).
      this.stepUpDone = true;
      return new Response(null, { status: 204 });
    }
    // `removeTwoFactor` (oaf-ui#56): a current code, and refused while something requires the
    // enrolment — the workspace's policy, or being the installation operator (design 6.1). Both
    // answer `auth.two_factor_required_for_role`, which is why the screens say *why* themselves
    // rather than leaning on one sentence to cover two reasons.
    if (call === "DELETE /v1/me/two-factor") {
      // Nothing to remove. The document does not say what the service answers, and no screen can
      // reach it: removal is offered only to somebody the profile says is enrolled.
      if (!this.me.two_factor_enrolled) return errorResponse(404, "request.not_found");
      if (this.me.is_operator) return errorResponse(409, "auth.two_factor_required_for_role");
      if (this.requireTwoFactor.has(this.me.membership_id)) return errorResponse(409, "auth.two_factor_required_for_role");
      const { code } = req.body as { code: string };
      if (code !== FAKE_STEP_UP_CODE) return errorResponse(400, "auth.second_factor_invalid");
      this.me = { ...this.me, two_factor_enrolled: false };
      return new Response(null, { status: 204 });
    }

    const operatorOnly = path.startsWith("/v1/setup/") || path.startsWith("/v1/operator/");
    if (operatorOnly) {
      if (!this.me.is_operator) return errorResponse(403, "auth.operator_required");
      if (!this.stepUpDone) return errorResponse(403, "auth.step_up_required");
    }

    if (call === "POST /v1/setup/master-key") {
      if (this.setupCompletedAt !== null) return errorResponse(409, "setup.already_completed");
      if (this.setupSteps[2] !== "done") return errorResponse(409, "setup.step_out_of_order");
      // A second call creates nothing: a reload in the middle of step 3 must not mint a second key.
      if (this.masterKeys.length > 0) return errorResponse(409, "setup.master_key_exists");
      const key = this.createMasterKey();
      return json({ key_id: key.key_id, backup_confirmed: key.backup_confirmed_at !== null });
    }
    if (call === "GET /v1/operator/vault") {
      const active = this.masterKeys.find((k) => k.state === "active");
      return json({
        health: {
          key_file_ok: this.vaultKeyFileOk && active !== undefined,
          missing_key_id: this.vaultKeyFileOk ? null : (active?.key_id ?? null),
          backup_confirmed: active?.backup_confirmed_at !== null && active !== undefined,
          // oaf-api does not fill this yet (`vault_health`); the progress is `getMasterKeyRotation`'s.
          rotation: null,
          retired_backups_to_destroy: this.masterKeys.filter((k) => k.state === "retired" && this.pastRetention.has(k.key_id)).map((k) => k.key_id),
          deletion_bound_days: 30,
          pending_signup_keys_over_5_min: 0,
        },
        master_keys: this.masterKeys,
      });
    }
    const sealed = /^\/v1\/operator\/vault\/master-keys\/([^/]+)\/sealed-backup$/.exec(path);
    if (req.method === "POST" && sealed) {
      const key = this.masterKeys.find((k) => k.key_id === sealed[1]);
      // A retired or destroyed key cannot be exported (oaf-api `lifecycle.py`): only the one in use, or about to be.
      if (!key || (key.state !== "active" && key.state !== "pending")) return errorResponse(404, "vault.key_not_found");
      const passphrase = String((req.body as { passphrase?: unknown }).passphrase ?? "");
      if (!passphrase) return errorResponse(422, "request.validation");
      const bytes = sealedBytes(key.key_id);
      this.sealedBackups.set(key.key_id, { bytes, passphraseDigest: passphraseDigest(passphrase) });
      return new Response(bytes, {
        status: 200,
        headers: { "content-type": "application/octet-stream", "content-disposition": `attachment; filename="${key.key_id}.sealed"` },
      });
    }
    if (call === "POST /v1/operator/vault/master-key-rotations") return this.startMasterKeyRotation();
    if (call === "GET /v1/operator/vault/master-key-rotations/current") return this.masterKeyRotationNow();
    if (call === "POST /v1/operator/vault/installation-key-rotations") {
      if (!this.masterKeys.some((k) => k.state === "active")) return errorResponse(404, "vault.key_not_found");
      this.installationRotations += 1;
      return json({ kind: "installation", rows_left: 0, damaged_rows: 0, started_at: new Date().toISOString() });
    }
    const destruction = /^\/v1\/operator\/vault\/master-keys\/([^/]+)\/destruction$/.exec(path);
    if (req.method === "POST" && destruction) return this.destroyMasterKey(destruction[1]);
    if (call === "POST /v1/operator/vault/backup-confirmation") {
      const form = req.body as { sealed?: string; passphrase?: string };
      // The file that came back has to **be** the file that went out, and open with the passphrase
      // it was sealed with. Anything else is `vault.backup_invalid`: a backup nobody can open again
      // is not a backup, and confirming one would be the whole point of the step, lost.
      const issued = [...this.sealedBackups.entries()].find(([, b]) => b.bytes === form.sealed);
      if (!issued || issued[1].passphraseDigest !== passphraseDigest(form.passphrase ?? "")) return errorResponse(400, "vault.backup_invalid");
      const key = this.masterKeys.find((k) => k.key_id === issued[0])!;
      key.backup_confirmed_at = new Date().toISOString();
      return json(key);
    }

    if (call === "GET /v1/operator/upgrade-check") {
      return this.lastUpgradeCheck === null ? errorResponse(404, "maintenance.not_found") : json(this.lastUpgradeCheck);
    }
    if (call === "POST /v1/setup/runner-check") return this.runRunnerCheck();
    if (call === "GET /v1/operator/health") return json(this.platformHealth);
    if (call === "GET /v1/operator/version") return json(this.installationVersion);
    if (call === "GET /v1/operator/telemetry") return json(this.telemetry);
    if (call === "PUT /v1/operator/telemetry") return this.updateTelemetry(req);
    if (path === "/v1/operator/inbound-email" && this.inboundEmailDown) return errorResponse(503, "platform.unavailable");
    if (call === "GET /v1/operator/inbound-email") return json({ mail_domain: this.inboundMailDomain });
    if (call === "PUT /v1/operator/inbound-email") {
      const domain = (req.body as { mail_domain?: unknown } | undefined)?.mail_domain ?? null;
      // oaf-triggers: trimmed, no trailing dot, lower case; two labels or more, the last one two characters or longer,
      // 4 to 240 characters.
      const normal = typeof domain === "string" ? domain.trim().replace(/\.$/, "").toLowerCase() : domain;
      if (
        normal !== null &&
        (typeof normal !== "string" || normal.length < 4 || normal.length > 240 || !/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(normal))
      )
        return errorResponse(400, "inbound_email.domain_invalid");
      this.inboundMailDomain = normal as string | null;
      return json({ mail_domain: this.inboundMailDomain });
    }
    if (call === "GET /v1/operator/origins") return json(this.originsWithWarnings());
    if (call === "GET /v1/operator/sign-in-settings") return json({ providers: this.signInProviders.map((kind) => ({ kind, configured: true })) });
    const signIn = /^\/v1\/operator\/sign-in\/([^/]+)$/.exec(path);
    if (signIn && req.method === "PUT") return this.configureSignInProvider(signIn[1], req);
    if (call === "PUT /v1/operator/origins") return this.setPublicOrigins(req);
    if (call === "GET /v1/operator/egress-allowlist") return json({ entries: this.egressAllowlist });
    if (call === "PUT /v1/operator/egress-allowlist") return this.updateEgressAllowlist(req);
    if (call === "GET /v1/operator/email-delivery") return json(this.emailDelivery);
    if (call === "PUT /v1/operator/email-delivery") return this.updateEmailDelivery(req);
    if (call === "POST /v1/operator/email-delivery/test") return this.testEmailDelivery(req);

    const step = /^\/v1\/setup\/steps\/(\d+)$/.exec(path);
    if (req.method === "POST" && step) return this.completeSetupStep(Number(step[1]), req);
    if (call === "POST /v1/setup/finish") return this.finishSetup();
    return null;
  }

  /**
   * `completeSetupStep`. Steps are completed in order, only step 5 may be skipped, and a step whose
   * **own work** is not finished is refused with `setup.step_incomplete` until it is — which is the
   * check that makes the wizard's buttons honest rather than decorative.
   */
  private completeSetupStep(step: number, req: RecordedRequest): Response {
    // `require_operator(recent_second_factor=True)` comes first: a second factor older than the window
    // (15 minutes by default) is refused before anything about the step is looked at (oaf-ui#265).
    if (!this.stepUpDone) return errorResponse(401, "auth.step_up_required");
    if (this.setupCompletedAt !== null) return errorResponse(409, "setup.already_completed");
    if (!SETUP_STEPS.includes(step as SetupStepNumber)) return errorResponse(422, "request.validation");
    const wanted = (req.body as { state?: string }).state;
    if (wanted !== "done" && wanted !== "skipped") return errorResponse(422, "request.validation");
    if (wanted === "skipped" && step !== 5) return errorResponse(409, "setup.step_not_skippable");
    for (const earlier of SETUP_STEPS) {
      if (earlier < step && this.setupSteps[earlier] === "pending") return errorResponse(409, "setup.step_out_of_order");
    }
    if (wanted === "done" && !this.stepWorkDone(step as SetupStepNumber)) return errorResponse(409, "setup.step_incomplete");
    this.setupSteps[step as SetupStepNumber] = wanted;
    return json(this.setupStatus());
  }

  /**
   * `runRunnerCheck`: start a test box and report that isolation works, or exactly what is missing.
   *
   * **The latest check decides step 6**, and only while setup is open: a pass completes it, a
   * failure or a check that could not be made puts it back to pending. After the finish it records
   * nothing at all (phase 2 plan ruling G22), so the operator may run it whenever they like.
   *
   * The **key** is served, never the text: `runner.problem.<code>`, in the order the runner found
   * them, which is what lets the UI pick the language.
   */
  private runRunnerCheck(): Response {
    const open = this.setupCompletedAt === null;
    // During setup the check comes after steps 1–5; afterwards it has no place in an order.
    if (open && [1, 2, 3, 4, 5].some((step) => this.setupSteps[step as SetupStepNumber] === "pending")) {
      return errorResponse(409, "setup.step_out_of_order");
    }
    if (this.runnerUnavailable) {
      if (open) this.setupSteps[6] = "pending";
      return errorResponse(503, "platform.unavailable");
    }
    const problems = this.runnerProblems.map((code) => ({ code, message_key: `runner.problem.${code}` }));
    if (open) this.setupSteps[6] = problems.length === 0 ? "done" : "pending";
    // `ok` is true exactly when nothing was found, which is the invariant the published body holds.
    return json({ ok: problems.length === 0, problems } satisfies FakeRunnerCheck);
  }

  /** Whether the step's own work is finished, which is what the service checks before recording it. */
  private stepWorkDone(step: SetupStepNumber): boolean {
    if (step === 2) return this.me.two_factor_enrolled;
    if (step === 3) return this.masterKeys.some((k) => k.state === "active" && k.backup_confirmed_at !== null);
    if (step === 4) return this.providers.some((x) => x.status === "ok");
    if (step === 5) return true;
    // Step 6 is the runner check's alone: `completeSetupStep(6, "done")` is `setup.step_incomplete`
    // while it is pending, and once the latest check has passed it writes the state it already has.
    // Step 7 is recorded by `finishSetup` and nothing else, so it is never accepted from here.
    if (step === 6) return this.setupSteps[6] === "done";
    return false;
  }

  /**
   * `finishSetup`: steps 1–4 and 6 `done` and step 5 `done` or `skipped`; the setup link then dies.
   *
   * Step 6 joined the requirement with oaf-api#384: an install that finished without the runner
   * check would promise isolation nothing had checked.
   */
  private finishSetup(): Response {
    if (this.setupCompletedAt !== null) return errorResponse(409, "setup.already_completed");
    for (const step of [1, 2, 3, 4, 6] as const) if (this.setupSteps[step] !== "done") return errorResponse(409, "setup.step_incomplete");
    if (this.setupSteps[5] === "pending") return errorResponse(409, "setup.step_incomplete");
    this.setupSteps[7] = "done";
    this.setupCompletedAt = new Date().toISOString();
    this.setupToken = null;
    return json(this.setupStatus());
  }

  /**
   * `deleteCurrentTenant`. The typed name is trimmed and then compared exactly, case included, as
   * M02's A62 does; anything else is `tenant.confirmation_mismatch` (400). A workspace with buyers
   * is refused first (409), because that is the order the service checks in.
   */
  private deleteTenant(membershipId: string, req: RecordedRequest): Response {
    if (this.me.role !== "owner") return errorResponse(403, "auth.forbidden");
    const tenant = this.tenants[membershipId];
    const typed = (req.body as { confirm_name?: string }).confirm_name ?? "";
    if (tenant.is_publisher && this.buyerCount > 0) return errorResponse(409, "tenant.has_buyers");
    if (typed.trim() !== tenant.name) return errorResponse(400, "tenant.confirmation_mismatch");
    const purgeAfter = new Date(Date.now() + this.deletionGraceDays * 86_400_000).toISOString();
    this.tenants = { ...this.tenants, [membershipId]: { ...tenant, state: "deleted", purge_after: purgeAfter } };
    return json(this.tenants[membershipId]);
  }

  /**
   * `listMyMemberships`, paged as the service pages it: `limit` (default 50) a page, and a **full**
   * page carries a cursor, so a list that is an exact multiple of the page size ends on an empty
   * page with `next_cursor: null` — following it is how the end is read.
   */
  private listMemberships(req: RecordedRequest): Response {
    const limit = Number(req.query.get("limit") ?? 50);
    const cursor = req.query.get("cursor");
    const start = cursor === null ? 0 : Number(/^mcur_(\d+)$/.exec(cursor)?.[1] ?? NaN);
    if (!Number.isInteger(start)) return errorResponse(400, "request.validation", {}, { field: "cursor" });
    const items = this.memberships.slice(start, start + limit);
    return json({ items, next_cursor: items.length === limit ? `mcur_${start + limit}` : null });
  }

  /** The M04 provider operations, or `null` when `path` is not one of them. */
  // ---- M13 telemetry settings and alert rules ----------------------------------------------------

  /**
   * `updateTelemetrySettings`: exactly `{enabled, endpoint, protocol}` — any other key, a `headers`
   * map among them, is `telemetry.settings_invalid` and nothing is stored; an endpoint carrying a
   * user, password, query or fragment is refused the same way; turning export on names both the
   * endpoint and the protocol.
   */
  /**
   * `updateEgressAllowlist`: the whole list, each entry as the kernel's `EgressAllowlistEntry` and the runner validate it
   * (extra fields refused; target 1-253 characters in its own form: lower case, no trailing dot, no brackets, no
   * wildcard; never a loopback, link-local or metadata address, and an IP target only inside a private range; one port
   * 1-65535; ids of workspaces that exist, or `"all"`; at least one route kind, no repeats, and not `mail`, which the
   * runner refuses until its migration lands; a reason of 1-200 characters). Anything else is
   * `egress.allowlist_entry_invalid` and nothing is stored, as the runner answers it.
   */
  private updateEgressAllowlist(req: RecordedRequest): Response {
    const entries = (req.body as { entries?: unknown } | undefined)?.entries;
    const invalid = () => errorResponse(400, "egress.allowlist_entry_invalid");
    if (!Array.isArray(entries)) return invalid();
    const keys = ["target", "port", "tenants", "route_kinds", "reason"];
    for (const e of entries as Record<string, unknown>[]) {
      if (typeof e !== "object" || e === null || Object.keys(e).some((k) => !keys.includes(k))) return invalid();
      const { target, port, tenants, route_kinds: kinds, reason } = e;
      if (typeof target !== "string" || target.length < 1 || target.length > 253 || target.includes("*") || target !== normalTarget(target) || target.includes("[")) return invalid();
      if (neverAllowed(target) || publicAddress(target)) return invalid();
      if (typeof port !== "number" || !Number.isInteger(port) || port < 1 || port > 65535) return invalid();
      const known = new Set(Object.values(this.tenants).map((t) => t.id));
      if (tenants !== "all" && (!Array.isArray(tenants) || tenants.length === 0 || tenants.some((x) => typeof x !== "string" || !known.has(x)))) return invalid();
      if (!Array.isArray(kinds) || kinds.length === 0 || new Set(kinds).size !== kinds.length || kinds.some((k) => !(OFFERED_ROUTE_KINDS as readonly unknown[]).includes(k))) return invalid();
      if (typeof reason !== "string" || reason.length < 1 || reason.length > 200) return invalid();
    }
    this.egressAllowlist = (entries as EgressEntry[]).map((e) => ({ ...e, tenants: e.tenants === "all" ? "all" : [...e.tenants], route_kinds: [...e.route_kinds] }));
    return json({ entries: this.egressAllowlist });
  }

  /** Whether an allowlist entry lets this workspace's key test reach `baseUrl`. */
  private egressAdmits(baseUrl: string): boolean {
    const address = addressOf(baseUrl);
    const tenant = this.tenants[this.me.membership_id]?.id;
    if (!address || !tenant) return false;
    return this.egressAllowlist.some((e) => sameAddress(e, address.host, address.port) && admits(e, tenant, ["key_test"]));
  }

  private updateEmailDelivery(req: RecordedRequest): Response {
    const body = (req.body ?? {}) as { host?: unknown; port?: unknown; tls?: unknown; from_address?: unknown; credential?: { username?: unknown; password?: unknown } };
    const invalid = (details: Record<string, unknown> = {}) => errorResponse(400, "notify.email_settings_invalid", {}, details);
    const { host, port, tls, from_address: from, credential } = body;
    if (typeof host !== "string" || !/^[A-Za-z0-9.-]+$/.test(host)) return invalid();
    if (typeof port !== "number" || port < 1 || port > 65535) return invalid();
    if (tls !== "starttls" && tls !== "implicit" && tls !== "none") return invalid();
    if (typeof from !== "string" || !/^[^@\s]+@[A-Za-z0-9.-]+$/.test(from)) return invalid();
    if (!credential || typeof credential.username !== "string" || typeof credential.password !== "string" || !credential.password) return invalid();
    // oaf-api admits plaintext only for a host on the install's own networks.
    if (tls === "none" && !/^(10\.|192\.168\.|127\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return invalid({ reason: "plaintext_needs_private_address" });
    this.emailPassword = credential.password;
    this.emailDelivery = { ...this.emailDelivery, configured: true, host, port, tls, from_address: from, last_test_ok: null };
    return json(this.emailDelivery);
  }

  private testEmailDelivery(req: RecordedRequest): Response {
    const to = (req.body as { to?: unknown } | undefined)?.to;
    if (typeof to !== "string") return errorResponse(422, "request.validation");
    if (!this.emailDelivery.configured) return errorResponse(409, "notify.email_settings_invalid");
    if (this.emailTestFailure) {
      this.emailDelivery = { ...this.emailDelivery, last_test_ok: false };
      return errorResponse(502, "notify.email_delivery_failed", {}, { reason: this.emailTestFailure });
    }
    this.emailDelivery = { ...this.emailDelivery, last_test_ok: true };
    return json({ ok: true });
  }

  private updateTelemetry(req: RecordedRequest): Response {
    const body = req.body as Record<string, unknown> | null;
    const invalid = () => errorResponse(400, "telemetry.settings_invalid");
    if (!body || typeof body !== "object" || Object.keys(body).some((k) => !["enabled", "endpoint", "protocol"].includes(k))) return invalid();
    const { enabled, endpoint = null, protocol = null } = body;
    if (typeof enabled !== "boolean") return invalid();
    if (endpoint !== null && (typeof endpoint !== "string" || endpoint.length > 2048 || !TELEMETRY_ENDPOINT.test(endpoint))) return invalid();
    if (protocol !== null && protocol !== "grpc" && protocol !== "http/protobuf") return invalid();
    if (enabled && (endpoint === null || protocol === null)) return invalid();
    this.telemetry = { enabled, endpoint: endpoint as string | null, protocol: protocol as FakeTelemetrySettings["protocol"] };
    return json(this.telemetry);
  }

  /** Raises an alert on `rule`, as M13's event worker would; returns its id. */
  plantAlert(rule: FakeAlertRule, opts: { subjectId?: string; delivery?: FakeAlert["delivery_state"]; times?: number; at?: string } = {}): string {
    this.alertSeq += 1;
    const id = `alt_${this.alertSeq.toString(16).padStart(32, "0")}`;
    const at = opts.at ?? "2026-11-16T08:30:00.000Z";
    const prefix = ALERT_FILTER_PREFIX[rule.condition];
    this.alerts.push({
      id,
      rule_id: rule.id,
      condition: rule.condition,
      subject_kind: { wf: "workflow", trg: "watcher", conn: "connection", prv: "provider" }[prefix]!,
      subject_id: opts.subjectId ?? `${prefix}_${"a".repeat(32)}`,
      raised_at: at,
      last_raised_at: at,
      times_raised: opts.times ?? 1,
      delivery_state: opts.delivery ?? "delivered",
    });
    return id;
  }

  /** Adds a rule as `createAlertRule` would (no checks: a test's own setup). */
  plantAlertRule(rule: Partial<FakeAlertRule> & Pick<FakeAlertRule, "condition">): FakeAlertRule {
    this.alertSeq += 1;
    const now = "2026-11-15T12:00:00.000Z";
    const made: FakeAlertRule = {
      id: `alr_${this.alertSeq.toString(16).padStart(32, "0")}`,
      filter: null,
      channel: "email",
      target: ["admin"],
      enabled: true,
      created_at: now,
      updated_at: now,
      ...rule,
    };
    this.alertRules.push(made);
    return made;
  }

  /**
   * M13's alert routes, behind M1's `alert.read` (reads) and `alert_rule.manage` (writes), both
   * admin and up. Phase 2 delivers on `email` only: any other channel is `alert.channel_unavailable`
   * when a rule is made or changed. An email target is a role list; a filter is the generated id of
   * the kind the condition is about.
   */
  private routeAlerts(req: RecordedRequest, path: string): Response | null {
    const one = /^\/v1\/alert-rules\/([^/]+)$/.exec(path);
    if (path !== "/v1/alert-rules" && path !== "/v1/alerts" && !one) return null;
    const actions = new Set(ROLE_ACTIONS[this.me.role]);
    const read = req.method === "GET";
    if (!actions.has(read ? "alert.read" : "alert_rule.manage")) return errorResponse(403, "auth.forbidden");
    if (read) {
      const condition = req.query.get("condition");
      if (path === "/v1/alerts" && condition !== null && !(ALERT_CONDITIONS as readonly string[]).includes(condition)) {
        return errorResponse(400, "request.validation", {}, { field: "condition" });
      }
      const all = path === "/v1/alerts" ? this.alerts.filter((a) => condition === null || a.condition === condition) : this.alertRules;
      // Newest first for alerts, as a person reading "what happened" wants; rules in creation order.
      const ordered = path === "/v1/alerts" ? [...all].reverse() : all;
      const limit = Number(req.query.get("limit") ?? 50);
      const start = Number(req.query.get("cursor") ?? 0);
      const items = ordered.slice(start, start + limit);
      return json({ items, next_cursor: start + limit < ordered.length ? String(start + limit) : null });
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const badTarget = (target: unknown) => !Array.isArray(target) || target.length < 1 || target.length > 6 || target.some((r) => !ALERT_ROLES.has(String(r)));
    const badFilter = (condition: string, filter: unknown) =>
      filter !== null && filter !== undefined && !new RegExp(`^${ALERT_FILTER_PREFIX[condition]}_[0-9a-f]{32}$`).test(String(filter));
    if (req.method === "POST" && path === "/v1/alert-rules") {
      const condition = String(body.condition);
      if (!(ALERT_CONDITIONS as readonly string[]).includes(condition)) return errorResponse(422, "request.validation");
      if (body.channel !== "email") return errorResponse(400, "alert.channel_unavailable");
      if (badTarget(body.target)) return errorResponse(400, "request.validation", {}, { field: "target" });
      if (badFilter(condition, body.filter)) return errorResponse(400, "request.validation", {}, { field: "filter" });
      const rule = this.plantAlertRule({
        condition: condition as FakeAlertRule["condition"],
        filter: (body.filter as string | null | undefined) ?? null,
        target: [...new Set(body.target as string[])],
      });
      const now = new Date().toISOString();
      Object.assign(rule, { created_at: now, updated_at: now });
      return json(rule, 201);
    }
    if (!one) return errorResponse(405, "request.method_not_allowed");
    const rule = this.alertRules.find((r) => r.id === one[1]);
    if (!rule) return errorResponse(404, "alert.rule_not_found");
    if (req.method === "DELETE") {
      this.alertRules = this.alertRules.filter((r) => r !== rule);
      return new Response(null, { status: 204 });
    }
    if (req.method === "PATCH") {
      if (body.channel !== undefined && body.channel !== null && body.channel !== "email") return errorResponse(400, "alert.channel_unavailable");
      if (body.target !== undefined && body.target !== null && badTarget(body.target)) return errorResponse(400, "request.validation", {}, { field: "target" });
      if (badFilter(rule.condition, body.filter)) return errorResponse(400, "request.validation", {}, { field: "filter" });
      if (typeof body.enabled === "boolean") rule.enabled = body.enabled;
      if (Array.isArray(body.target)) rule.target = [...new Set(body.target as string[])];
      if (typeof body.filter === "string") rule.filter = body.filter;
      rule.updated_at = new Date().toISOString();
      return json(rule);
    }
    return errorResponse(405, "request.method_not_allowed");
  }

  // ---- M13 usage and M04 spend limits --------------------------------------------------------------

  /** Records one LLM call, as M4's `record_usage` would. Defaults: a priced call, now, no version. */
  plantUsage(record: Partial<FakeUsageRecord> & Pick<FakeUsageRecord, "provider_id">): FakeUsageRecord {
    const made: FakeUsageRecord = {
      version_ref: null,
      at: new Date().toISOString(),
      input_tokens: 0,
      output_tokens: 0,
      cached_tokens: 0,
      estimated_cost: "0",
      ...record,
    };
    this.usageRecords.push(made);
    return made;
  }

  /**
   * Every group `getUsage` answers for `groupBy`, as oaf-api's route builds it over M4: grouped by
   * provider id, by the trusted `version_ref` (an `agent` page keeps only `agent:` refs, a
   * `workflow` page every other ref; neither keeps a call with no version), or by UTC day; ordered
   * by key; `from` inclusive, `to` exclusive. Exposed so a browser test can compare a screen with
   * what the API itself answers.
   */
  usageRows(groupBy: "provider" | "agent" | "workflow" | "day", from?: string | null, to?: string | null): FakeUsageRow[] {
    const since = from ? Date.parse(from) : null;
    const until = to ? Date.parse(to) : null;
    const groups = new Map<string | null, FakeUsageRecord[]>();
    for (const r of this.usageRecords) {
      const at = Date.parse(r.at);
      if (since !== null && at < since) continue;
      if (until !== null && at >= until) continue;
      const key = groupBy === "provider" ? r.provider_id : groupBy === "day" ? r.at.slice(0, 10) : r.version_ref;
      if (groupBy === "agent" && !(key ?? "").startsWith("agent:")) continue;
      if (groupBy === "workflow" && (key === null || key.startsWith("agent:"))) continue;
      groups.set(key, [...(groups.get(key) ?? []), r]);
    }
    const scale = 10n ** 10n;
    const units = (d: string) => {
      const [whole, fraction = ""] = d.split(".");
      return BigInt(whole) * scale + BigInt(fraction.padEnd(10, "0").slice(0, 10));
    };
    const decimal = (u: bigint) => `${u / scale}.${(u % scale).toString().padStart(10, "0")}`;
    return [...groups.entries()]
      .sort(([a], [b]) => String(a).localeCompare(String(b)))
      .map(([key, rows]) => ({
        key,
        calls: rows.length,
        input_tokens: rows.reduce((n, r) => n + r.input_tokens, 0),
        output_tokens: rows.reduce((n, r) => n + r.output_tokens, 0),
        cached_tokens: rows.reduce((n, r) => n + r.cached_tokens, 0),
        unknown_usage_calls: rows.filter((r) => r.estimated_cost === null).length,
        estimated_spend: decimal(rows.reduce((n, r) => n + (r.estimated_cost === null ? 0n : units(r.estimated_cost)), 0n)),
      }));
  }

  /**
   * `getUsage` behind M1's `usage.read` (admin and up), and `getSpendLimits` / `setSpendLimits`
   * behind `provider.read` / `provider.manage` (M04 section 3).
   */
  private routeUsage(req: RecordedRequest, path: string): Response | null {
    if (path !== "/v1/usage" && path !== "/v1/spend-limits") return null;
    const actions = new Set(ROLE_ACTIONS[this.me.role]);
    if (path === "/v1/usage") {
      if (req.method !== "GET") return errorResponse(405, "request.method_not_allowed");
      if (!actions.has("usage.read")) return errorResponse(403, "auth.forbidden");
      const groupBy = req.query.get("group_by") ?? "provider";
      if (!["provider", "agent", "workflow", "day"].includes(groupBy)) return errorResponse(422, "request.validation");
      const from = req.query.get("from");
      const to = req.query.get("to");
      if ((from && Number.isNaN(Date.parse(from))) || (to && Number.isNaN(Date.parse(to)))) return errorResponse(422, "request.validation");
      if (from && to && Date.parse(from) >= Date.parse(to)) return errorResponse(400, "usage.bad_range");
      const all = this.usageRows(groupBy as "provider", from, to);
      const limit = Number(req.query.get("limit") ?? 50);
      if (!Number.isInteger(limit) || limit < 1 || limit > 200) return errorResponse(400, "request.validation", {}, { field: "limit", min: 1, max: 200 });
      const start = Number(req.query.get("cursor") ?? 0);
      return json({ items: all.slice(start, start + limit), next_cursor: start + limit < all.length ? String(start + limit) : null });
    }
    if (req.method === "GET") {
      if (!actions.has("provider.read")) return errorResponse(403, "auth.forbidden");
      return json({ limits: this.spendLimits });
    }
    if (req.method !== "PUT") return errorResponse(405, "request.method_not_allowed");
    if (!actions.has("provider.manage")) return errorResponse(403, "auth.forbidden");
    const body = req.body as { limits?: unknown } | null;
    if (!body || typeof body !== "object" || Object.keys(body).some((k) => k !== "limits") || !Array.isArray(body.limits)) return errorResponse(422, "request.validation");
    const limits: FakeSpendLimit[] = [];
    for (const raw of body.limits as Record<string, unknown>[]) {
      if (!raw || typeof raw !== "object" || Object.keys(raw).some((k) => !["period", "amount", "currency"].includes(k))) return errorResponse(422, "request.validation");
      const { period, amount, currency } = raw;
      if ((period !== "day" && period !== "month") || currency !== "USD") return errorResponse(422, "request.validation");
      const text = typeof amount === "number" ? String(amount) : amount;
      if (typeof text !== "string" || !/^\d+(\.\d+)?$/.test(text) || Number(text) <= 0) return errorResponse(422, "request.validation", {}, { field: "amount" });
      // Two limits with the same period: checked by the service, `request.validation`.
      if (limits.some((l) => l.period === period)) return errorResponse(400, "request.validation", {}, { field: "limits" });
      // `numeric(20,6)`, serialised as the Decimal it reads back as.
      const [whole, fraction = ""] = text.split(".");
      limits.push({ period, amount: `${BigInt(whole)}.${fraction.padEnd(6, "0").slice(0, 6)}`, currency: "USD" });
    }
    this.spendLimits = limits;
    return json({ limits: this.spendLimits });
  }

  /**
   * `listEngines` (M07 section 1), which the profile reads to offer **only** the settings the
   * agent's engine declares.
   *
   * Added with the `git` engine setting (oaf-ui#105): without it that control renders nothing in
   * every test and in the screens harness, because an engine it cannot look up is indistinguishable
   * from an engine that does not support the setting -- so a screen would be "tested" by a harness
   * in which it never appears. The declaration mirrors the minimal engine's own
   * (`SUPPORTED_SETTINGS = {"git", "memory.conversation"}`).
   */
  engines: components["schemas"]["Engine"][] = [
    {
      engine_id: "minimal",
      version: "0.4.0",
      can_resume: true,
      needs_git_checkout: true,
      needs_workspace: true,
      optional_events: [],
      supported_settings: ["git", "memory.conversation"],
      supported_provider_protocols: ["openai_chat", "anthropic_messages", "gemini"],
    },
    {
      // A second engine that declares **no** `git`, so a screen offering the setting can be tested
      // against a known engine whose declaration excludes it -- rather than against an engine id
      // the catalogue has never heard of, which proves only that an unknown id renders nothing.
      engine_id: "plain",
      version: "1.0.0",
      can_resume: false,
      needs_git_checkout: false,
      needs_workspace: false,
      optional_events: [],
      supported_settings: ["memory.conversation"],
      supported_provider_protocols: ["openai_chat"],
    },
  ];

  private routeEngines(req: RecordedRequest, path: string): Response | null {
    if (req.method === "GET" && path === "/v1/engines") return json({ items: this.engines, next_cursor: null });
    return null;
  }

  private routeProvider(req: RecordedRequest, path: string): Response | null {
    if (req.method === "GET" && path === "/v1/providers") {
      const limit = Number(req.query.get("limit") ?? 50);
      return json({ items: this.providers.slice(0, limit), next_cursor: this.providers.length > limit ? "cur_more" : null });
    }
    if (req.method === "POST" && path === "/v1/providers") return this.createProvider(req);

    const one = /^\/v1\/providers\/([^/]+)$/.exec(path);
    const key = /^\/v1\/providers\/([^/]+)\/key$/.exec(path);
    const test = /^\/v1\/providers\/([^/]+)\/test$/.exec(path);
    const models = /^\/v1\/providers\/([^/]+)\/models$/.exec(path);
    const refresh = /^\/v1\/providers\/([^/]+)\/models\/refresh$/.exec(path);
    const id = one?.[1] ?? key?.[1] ?? test?.[1] ?? models?.[1] ?? refresh?.[1];
    if (id === undefined) return null;
    const found = this.providers.find((x) => x.id === id);
    if (!found) return errorResponse(404, "provider.not_found");

    if (one && req.method === "GET") return json(found);
    // `listProviderModels`: the catalogue M04 last read from this provider. A provider whose key was
    // refused has none, which is the same count its key test reports — one source, not two.
    if (models && req.method === "GET") {
      const names = this.isRejected(this.providerKeys.get(id)) ? [] : this.listedModelNames();
      // A model with reasoning modes answers its capabilities, as oaf-api's `ModelInfo` does (oaf-ui#52).
      const items: FakeModel[] = names.map((model_name) => {
        const modes = this.reasoningModes.get(model_name);
        return modes
          ? { model_name, provider_id: id, capabilities: { tools: true, embeddings: false, images: false, long_context: false, structured_output_native: false, reasoning_modes: [...modes] } }
          : { model_name, provider_id: id };
      });
      // Paged as the service pages it (1-200 a page, `next_cursor` until the last), so a reader that
      // counts them has to follow the cursor (oaf-ui#138).
      return pageOf(items, req, "pmcur");
    }
    // `refreshProviderModels`: the key is tested again and the outcome stored either way; a refusal is
    // then answered as an error, and otherwise the catalogue is (page one of) what `listProviderModels` gives.
    if (refresh && req.method === "POST") {
      const failure = this.testFailure(found, this.providerKeys.get(id));
      this.withTest(found, failure);
      if (failure !== null) return errorResponse(400, failure);
      return pageOf(
        this.listedModelNames().map((model_name) => ({ model_name, provider_id: id })),
        req,
        "pmcur",
      );
    }
    if (one && req.method === "PATCH") {
      const changes = req.body as Partial<Pick<FakeProvider, "name" | "base_url" | "region">>;
      if (NEEDS_BASE_URL.has(found.kind) && "base_url" in changes && !changes.base_url)
        return errorResponse(400, "provider.base_url_required");
      Object.assign(found, changes, { updated_at: new Date().toISOString() });
      return json(found);
    }
    if (one && req.method === "DELETE") {
      if (this.providersInUse.has(id)) return errorResponse(409, "provider.in_use");
      this.providers.splice(this.providers.indexOf(found), 1);
      this.providerKeys.delete(id);
      return new Response(null, { status: 204 });
    }
    if (key && req.method === "PUT") {
      const sent = (req.body as { key?: unknown }).key;
      // A rejected key changes nothing: the service tests before it stores.
      if (this.isRejected(sent)) return errorResponse(400, "provider.key_rejected");
      this.providerKeys.set(id, sent);
      return json(this.withTest(found, this.testFailure(found, sent)), 200);
    }
    if (test && req.method === "POST") {
      // A provider without a key is tested too (handle None), as the service does.
      const failure = this.testFailure(found, this.providerKeys.get(id));
      const provider = this.withTest(found, failure);
      return json({ ok: failure === null, models_found: failure === null ? this.modelsFound : 0, error_code: failure, tested_at: provider.last_tested_at });
    }
    return null;
  }

  /**
   * `createProvider`, checking what M04 checks and in its order: the kind, then the address, then
   * the key. Bedrock is refused as `provider.kind_unsupported` after its region check, because no
   * SigV4 request can be signed until phase 2 and a key is never stored untested.
   */
  private createProvider(req: RecordedRequest): Response {
    const body = req.body as { kind?: string; name?: string; base_url?: string | null; region?: string | null; key?: unknown };
    const kind = body.kind ?? "";
    if (!(kind in PROTOCOL_BY_KIND)) return errorResponse(400, "provider.kind_unsupported");
    if (NEEDS_BASE_URL.has(kind) && !body.base_url) return errorResponse(400, "provider.base_url_required");
    if (kind === "bedrock" && !body.region) return errorResponse(400, "provider.base_url_required");
    if (body.key == null && kind !== "ollama") return errorResponse(400, "provider.key_required");
    if (kind === "bedrock") return errorResponse(400, "provider.kind_unsupported");
    // The address before the key. A key the provider refuses is still a 201: the provider is stored as
    // `failing` and the refusal is reported in `test`, as the contract describes.
    const row = this.addProvider(
      { kind: kind as FakeProviderKind, name: body.name ?? "", base_url: body.base_url ?? null, region: body.region ?? null },
      body.key ?? null,
    );
    return json(this.withTest(row, this.testFailure(row, body.key ?? null)), 201);
  }

  private isRejected(key: unknown): boolean {
    if (typeof key === "string") return this.rejectedKeys.has(key);
    if (key && typeof key === "object") return Object.values(key).some((v) => typeof v === "string" && this.rejectedKeys.has(v));
    return false;
  }

  /**
   * Why a live test on this provider would fail, or `null` when it passes. The address first and the
   * key second, in M04's order: a provider the service cannot reach never got as far as its key.
   */
  private testFailure(provider: FakeProvider, key: unknown): string | null {
    if (provider.base_url !== null && this.downBaseUrls.has(provider.base_url)) return "provider.unreachable";
    if (provider.base_url !== null && this.unreachableBaseUrls.has(provider.base_url) && !this.egressAdmits(provider.base_url)) return "provider.unreachable";
    return this.isRejected(key) ? "provider.key_rejected" : null;
  }

  /**
   * The provider with the test it just had, as `createProvider` and `replaceProviderKey` answer.
   * `failure` is the code the test reported, or `null` when it passed — not a boolean, so the
   * reported code is the one that was decided and never a stand-in for it.
   */
  private withTest(provider: FakeProvider, failure: string | null): FakeProviderWithTest {
    const ok = failure === null;
    provider.status = ok ? "ok" : "failing";
    provider.last_tested_at = new Date().toISOString();
    provider.last_test_error = failure;
    provider.has_key = this.providerKeys.has(provider.id);
    return {
      ...provider,
      test: { ok, models_found: ok ? this.modelsFound : 0, error_code: failure, tested_at: provider.last_tested_at },
      models: (ok ? this.listedModelNames() : []).map((model_name) => ({ model_name, provider_id: provider.id })),
    };
  }

  // ---- M06 agents: drafts, the edit lock, publish, stop, copy, delete, versions ----------------

  /** M06's five specialisations (contract section 3, `listAgentSpecialisations`; design 6.6). */
  private static readonly SPECIALISATIONS = new Set(["tooling", "reasoning", "conversational", "data_extractor", "coding"]);

  /** The lease of an edit lock (P3S-9): 120 s from the last renewal. */
  static readonly LOCK_LEASE_MS = 120_000;

  /** The agent operations, or `null` when `path` is not one of them. */
  private routeAgent(req: RecordedRequest, path: string): Response | null {
    if (req.method === "GET" && path === "/v1/agents") return this.listAgents(req);
    if (req.method === "POST" && path === "/v1/agents/robot-seeds") return this.suggestRobots(req);
    if (req.method === "POST" && path === "/v1/agents/robots") return this.lookupRobots(req);
    if (req.method === "POST" && path === "/v1/agents") {
      const body = req.body as { name?: string; specialisation?: string | null; avatar_seed?: string } | undefined;
      const specialisation = body?.specialisation ?? null;
      if (specialisation !== null && !FakeApi.SPECIALISATIONS.has(specialisation))
        return errorResponse(404, "agent.specialisation_not_found");
      if (!body?.name) return errorResponse(422, "request.validation", {}, { field: "name" });
      const row = this.newAgent(body.name, this.freeRobotSeed(body.avatar_seed));
      // The creator holds the new draft's lock (slice amendment S0-5).
      this.takeLock(row.id, this.me.user_id);
      return json(this.agentView(row), 201, { etag: this.agentRevisions.get(row.id)! });
    }

    const migrate = /^\/v1\/agents\/([^/]+)\/versions\/(\d+)\/migrate$/.exec(path);
    if (migrate && req.method === "POST") return this.migrateAgent(req, migrate[1], Number(migrate[2]));
    const m = /^\/v1\/agents\/([^/]+)(\/(publish|stop|rollback|copy|lock|lock\/takeover|versions|newer-versions)|\/versions\/(\d+))?$/.exec(path);
    if (!m) return null;
    const id = m[1];
    const sub = m[3] ?? (m[4] !== undefined ? "version" : "");
    // Threads are M06's too, but routed with the thread reads.
    const agent = this.agents.find((a) => a.id === id);
    if (!agent) return errorResponse(404, "agent.not_found");
    const etag = () => ({ etag: this.agentRevisions.get(id)! });

    if (sub === "" && req.method === "GET") {
      // ADR 0008 point 3: the viewer's poll. The tag is the draft revision alone, so a lock taken or
      // freed without a save answers 304 as the service's does.
      // The whole tag is compared (outer spaces and a weak `W/` dropped): a robot change alone answers 200.
      if (req.headers.get("if-none-match")?.trim().replace(/^W\//, "") === this.agentRevisions.get(id)) return new Response(null, { status: 304, headers: etag() });
      const allowed = this.agentAllowedActions.get(id);
      return json(allowed ? { ...this.agentView(agent), allowed_actions: allowed } : this.agentView(agent), 200, etag());
    }
    if (sub === "" && req.method === "DELETE") {
      const referrers = this.agentReferrers.get(id);
      if (referrers && referrers.length > 0) return errorResponse(409, "agent.referenced", {}, { referrers });
      this.agents.splice(this.agents.indexOf(agent), 1);
      this.agentLocks.delete(id);
      return new Response(null, { status: 204 });
    }
    // A published agent's draft is the draft of its next version (OpenAgenticFramework#597): it is
    // written and published like any other, and publishing it makes version N+1 live.
    if ((sub === "" && req.method === "PATCH") || (sub === "publish" && req.method === "POST")) {
      const lock = this.liveLock(id);
      if (lock && lock.holder !== this.me.user_id) return errorResponse(409, "agent.locked", {}, { holder: lock.holder });
      if (!lock) return errorResponse(409, "agent.lock_not_held");
      // The draft revision is the ETag, and a write that does not name the current one is refused
      // **before** anything is changed (M06 section 3; `agent.stale_draft` is 412).
      const stale = this.staleDraft(req, id);
      if (stale) return stale;
      if (sub === "") {
        const changes = req.body as Record<string, unknown>;
        if (Array.isArray(changes.tools)) {
          const known = new Map(this.tools.map((tool) => [tool.tool_id, tool]));
          const tools: FakeAgent["tools"] = [];
          for (const choice of changes.tools as Schemas["AgentToolChoice"][]) {
            const tool = known.get(choice.tool_id);
            if (!tool) return errorResponse(404, "tool.version_not_found", {}, { tool_id: choice.tool_id });
            tools.push({
              tool_id: choice.tool_id,
              schema_version: choice.schema_version ?? tool.schema_version,
              approval_off: choice.approval_off ?? false,
              safe_after_untrusted: choice.safe_after_untrusted ?? false,
            });
          }
          changes.tools = tools;
        }
        // Another robot: stored when free, else a free one in its place (the answer says which).
        if (typeof changes.avatar_seed === "string") changes.avatar_seed = this.freeRobotSeed(changes.avatar_seed, agent.id);
        Object.assign(agent, changes);
        agent.updated_at = this.clock();
        // A robot-only change is metadata (oaf-api#209): the revision stays, so approvals and test results at it hold.
        const robotOnly = Object.keys(changes).length === 1 && "avatar_seed" in changes;
        if (!robotOnly) this.bumpRevision(agent);
        return json(this.agentView(agent), 200, etag());
      }
      if (this.publishRefusal) return errorResponse(this.publishRefusal.status, this.publishRefusal.code, {}, this.publishRefusal.details ?? {});
      // Every test must have passed at this revision, unless an override gives a reason (oaf-api#491).
      const failing = this.failingTests(id);
      const override = (req.body as { override_failing_tests?: { reason?: string } | null } | undefined)?.override_failing_tests;
      if (failing.length > 0 && !override?.reason) return errorResponse(409, "agent.tests_failed", {}, { failing_tests: failing });
      if (failing.length > 0) this.lastPublishOverride = { reason: override!.reason!, failing };
      // Publish. A draft with no model is not refused here: M06's publish checks the model's
      // capabilities, and this fake has no capability catalogue to check them against.
      const version = this.freezeVersion(agent);
      return json(version);
    }
    if (sub === "stop" && req.method === "POST") {
      if (agent.state !== "published") return errorResponse(409, "agent.not_published");
      // `last_live_version` is kept through a stop: it names the version that was live.
      agent.state = "draft";
      agent.current_version = null;
      agent.updated_at = this.clock();
      this.bumpRevision(agent);
      this.lastStop = { agentId: id, cancelRunning: (req.body as { cancel_running?: boolean } | undefined)?.cancel_running ?? false };
      return json(this.agentView(agent));
    }
    if (sub === "rollback" && req.method === "POST") {
      // `rollbackAgent` (#597): a retained version made live; the draft is untouched. Naming the live
      // version changes nothing (it reconnects the entry points).
      if (!ROLE_ACTIONS[this.me.role].includes("agent.publish")) return errorResponse(403, "auth.forbidden");
      if (agent.state !== "published" || agent.current_version == null) return errorResponse(409, "agent.not_published");
      const wanted = (req.body as { version?: unknown } | undefined)?.version;
      if (typeof wanted !== "number" || !Number.isInteger(wanted) || wanted < 1) return errorResponse(422, "request.validation", {}, { field: "version" });
      if (!this.agentVersions.get(id)?.some((v) => v.version === wanted)) return errorResponse(404, "agent.version_not_found");
      this.lastAgentRollback = { agentId: id, version: wanted };
      if (wanted !== agent.current_version) {
        agent.current_version = wanted;
        agent.last_live_version = wanted;
        agent.updated_at = this.clock();
        this.bumpRevision(agent);
      }
      return json(this.agentView(agent), 200, etag());
    }
    if (sub === "copy" && req.method === "POST") {
      const body = req.body as { name?: string | null; avatar_seed?: string } | undefined;
      const name = body?.name ?? `${agent.name} (copy)`;
      // The copy never keeps the original's robot (user decision 2026-12-29).
      const proposed = body?.avatar_seed && body.avatar_seed !== agent.avatar_seed ? body.avatar_seed : undefined;
      const row = this.newAgent(name, this.freeRobotSeed(proposed));
      Object.assign(row, { prompt: agent.prompt, guidelines: agent.guidelines ?? null, model: agent.model ?? null, tools: [...(agent.tools ?? [])], memory: { ...agent.memory } });
      this.takeLock(row.id, this.me.user_id);
      return json(this.agentView(row), 201, { etag: this.agentRevisions.get(row.id)! });
    }
    if (sub === "lock" || sub === "lock/takeover") {
      const lock = this.liveLock(id);
      if (sub === "lock/takeover") {
        if (req.method !== "POST") return null;
        if (!ROLE_ACTIONS[this.me.role].includes("agent.lock_takeover")) return errorResponse(403, "auth.forbidden");
        return json(this.takeLock(id, this.me.user_id));
      }
      if (req.method === "POST") {
        if (lock && lock.holder !== this.me.user_id) return errorResponse(409, "agent.locked", {}, { holder: lock.holder });
        this.lockCalls.acquire += 1;
        return json(lock ? this.renewLock(id) : this.takeLock(id, this.me.user_id));
      }
      if (!lock || lock.holder !== this.me.user_id) return errorResponse(409, "agent.lock_not_held");
      if (req.method === "PUT") {
        this.lockCalls.renew += 1;
        return json(this.renewLock(id));
      }
      if (req.method === "DELETE") {
        this.lockCalls.release += 1;
        this.agentLocks.delete(id);
        return new Response(null, { status: 204 });
      }
      return null;
    }
    if (sub === "versions" && req.method === "GET") {
      // Each row carries its release generation and its newest migration candidate (oaf-ui#138).
      const rows = [...(this.agentVersions.get(id) ?? [])].reverse().map(
        (v): Schemas["AgentVersionSummary"] => ({
          version: v.version,
          created_at: v.created_at,
          created_by: v.created_by,
          release_generation: v.definition.release_generation ?? null,
          migration_candidate: this.migrationCandidateView(id, v.version),
        }),
      );
      return pageOf(rows, req, "vcur", this.currentGenerationField());
    }
    if (sub === "version" && req.method === "GET") {
      const found = this.agentVersions.get(id)?.find((v) => v.version === Number(m[4]));
      return found ? json(found) : errorResponse(404, "agent.version_not_found");
    }
    if (sub === "newer-versions" && req.method === "GET") return json({ child_agents: this.newerChildAgents.get(id) ?? [] });
    return null;
  }

  /**
   * The agent as `getAgent` answers it: the row with its live lock (a published agent's draft has one
   * too, #597), or `null` once the lease ran out, and whether the draft differs from the live version.
   */
  private agentView(agent: FakeAgent): FakeAgent {
    const live = agent.state === "published" && agent.current_version != null ? this.agentFrozenDrafts.get(agent.id)?.get(agent.current_version) : undefined;
    return {
      ...agent,
      lock: this.liveLock(agent.id),
      first_published_at: agent.first_published_at ?? null,
      last_live_version: agent.last_live_version ?? null,
      unpublished_changes: live !== undefined && live !== draftDigest(agent),
    };
  }

  /** The lock on `agentId` while its lease runs, else `null` (a lock past its lease is free). */
  private liveLock(agentId: string): FakeLock | null {
    const lock = this.agentLocks.get(agentId);
    if (!lock || Date.parse(lock.expires_at) <= this.lockNow()) return null;
    return lock;
  }

  private takeLock(agentId: string, holder: string): FakeLock {
    const now = new Date(this.lockNow()).toISOString();
    const lock: FakeLock = { holder, acquired_at: now, renewed_at: now, expires_at: new Date(this.lockNow() + FakeApi.LOCK_LEASE_MS).toISOString() };
    this.agentLocks.set(agentId, lock);
    return lock;
  }

  private renewLock(agentId: string): FakeLock {
    const lock = this.agentLocks.get(agentId)!;
    lock.renewed_at = new Date(this.lockNow()).toISOString();
    lock.expires_at = new Date(this.lockNow() + FakeApi.LOCK_LEASE_MS).toISOString();
    return { ...lock };
  }

  /** The lease clock: the wall clock, so a screen's 30 s renewal and a test's fake timers agree. */
  private lockNow(): number {
    return Date.now();
  }

  /** Freezes `agent`'s draft as its next version and makes it live (`publishAgent`). */
  /**
   * `migrateAgentGeneration`: the publish role, the ETag, then the planted refusal; otherwise the
   * source version's definition becomes the next version, live, frozen against "the current
   * generation" (a fixed digest here).
   */
  private migrateAgent(req: RecordedRequest, id: string, version: number): Response {
    const agent = this.agents.find((a) => a.id === id);
    if (!agent) return errorResponse(404, "agent.not_found");
    if (!ROLE_ACTIONS[this.me.role].includes("agent.publish")) return errorResponse(403, "auth.forbidden");
    const stale = this.staleDraft(req, id);
    if (stale) return stale;
    const source = this.agentVersions.get(id)?.find((v) => v.version === version);
    if (!source) return errorResponse(404, "agent.version_not_found");
    const reason = (req.body as { override_failing_tests?: { reason?: string } } | undefined)?.override_failing_tests?.reason ?? null;
    const refusal = this.agentMigrationRefusal;
    if (refusal) return errorResponse(refusal.status, refusal.code, {}, refusal.details ?? {});
    const tests = migrationTestsRefusal(this.agentMigrationTests, reason);
    if (tests?.tests_started === true) {
      // The call that starts the tests freezes the candidate they run on.
      const frozen = this.agentMigrationCandidates.get(id) ?? new Map();
      frozen.set(version, { snapshot_id: tests.snapshot_id as string, tests: [...this.agentMigrationTests!.tests], created_at: this.clock() });
      this.agentMigrationCandidates.set(id, frozen);
    }
    if (tests) return errorResponse(409, "agent.tests_failed", {}, tests);
    const number = (this.agentVersions.get(id)?.at(-1)?.version ?? 0) + 1;
    const made = { ...structuredClone(source), version: number, created_at: this.clock(), created_by: this.me.user_id };
    made.definition.release_generation = this.currentReleaseGeneration ?? FAKE_CURRENT_GENERATION;
    this.agentVersions.set(id, [...(this.agentVersions.get(id) ?? []), made]);
    agent.state = "published";
    agent.current_version = number;
    agent.last_live_version = number;
    agent.updated_at = this.clock();
    this.bumpRevision(agent);
    this.lastAgentMigration = { agentId: id, version, made: number, reason };
    return json(made, 201, { etag: this.agentRevisions.get(id)! });
  }

  /**
   * `MigrationCandidate` for one version, as the service reads it: over the agent's current tests,
   * each one's latest outcome on the candidate's snapshot. A test written after the candidate was
   * frozen makes it `outdated`; else any still running makes it `pending`, any failed `failed`, and
   * all passed `passed`. Once the planted tests are done, a test with no recorded outcome counts as
   * the service answered it (failing or not).
   */
  private migrationCandidateView(agentId: string, version: number): Schemas["MigrationCandidate"] | null {
    const candidate = this.agentMigrationCandidates.get(agentId)?.get(version);
    if (!candidate) return null;
    const done = this.agentMigrationTests?.state === "done";
    const failing = new Set(this.agentMigrationTests?.failing ?? []);
    let passed = 0;
    let failed = 0;
    let pending = 0;
    let outdated = false;
    for (const test of this.agentTests.get(agentId) ?? []) {
      if (!candidate.tests.includes(test.id)) {
        outdated = true;
        continue;
      }
      const latest = this.agentTestResults.filter((r) => r.test_id === test.id && this.resultSnapshot(r) === candidate.snapshot_id).at(-1);
      const state = latest ? latest.status : done ? (failing.has(test.id) ? "failed" : "passed") : "pending";
      if (state === "passed") passed += 1;
      else if (state === "failed") failed += 1;
      else pending += 1;
    }
    const status = outdated ? "outdated" : pending > 0 ? "pending" : failed > 0 ? "failed" : "passed";
    return {
      snapshot_id: candidate.snapshot_id,
      target_generation: FAKE_CURRENT_GENERATION,
      status,
      tests_passed: passed,
      tests_failed: failed,
      tests_pending: pending,
      created_at: candidate.created_at,
    };
  }

  /**
   * The test snapshot an outcome ran on (oaf-ui#138): the one it was recorded with, else the one its
   * run executed (`definition.test_snapshot_id`), which is the column the service keeps.
   */
  private resultSnapshot(result: FakeAgentTestResult): string | null {
    if (result.snapshot_id) return result.snapshot_id;
    const run = result.run_id ? this.runs.get(result.run_id) : undefined;
    return run?.run.definition.test_snapshot_id ?? null;
  }

  private freezeVersion(agent: FakeAgent): Schemas["AgentVersion"] {
    const number = (this.agentVersions.get(agent.id)?.at(-1)?.version ?? 0) + 1;
    const model = agent.model ?? { provider_id: this.providers[0]?.id ?? "prv_1", model_name: "model-1" };
    const version: Schemas["AgentVersion"] = {
      agent_id: agent.id,
      version: number,
      created_at: this.clock(),
      created_by: this.me.user_id,
      definition: {
        configuration: { name: agent.name, prompt: agent.prompt, guidelines: agent.guidelines ?? null },
        engine_id: agent.engine?.engine_id ?? "minimal",
        engine_version: agent.engine?.version ?? "0.3.0",
        engine_settings: agent.engine_settings ?? {},
        model: { model, provider_ids: [model.provider_id], fallback: [] },
        memory: { conversation: agent.memory?.conversation ?? false, notes: false, notes_scope: "agent" },
        tools: (agent.tools ?? []).map((tool) => ({
          pin: { tool_id: tool.tool_id, schema_version: tool.schema_version, package: null, package_version: null, identity_digest: null },
          approval_off: tool.approval_off,
          safe_after_untrusted: tool.safe_after_untrusted,
        })),
        limits: { idle_pause_s: 600, max_steps: 50, max_run_time_s: agent.max_run_time ?? 900, max_spend: null },
        examples: [],
        allowed_hosts: [],
        bound_connection_ids: [],
        child_agents: [],
        runner_labels: [],
        summary_only: false,
        long_lived: false,
        // Not in the pinned document's `FrozenAgent` yet (#593): added the way the API will send it.
        ...((agent.input_schema ? { input_schema: agent.input_schema } : {}) as object),
      },
    };
    this.agentVersions.set(agent.id, [...(this.agentVersions.get(agent.id) ?? []), version]);
    const frozen = this.agentFrozenDrafts.get(agent.id) ?? new Map<number, string>();
    frozen.set(number, draftDigest(agent));
    this.agentFrozenDrafts.set(agent.id, frozen);
    agent.state = "published";
    agent.current_version = number;
    agent.last_live_version = number;
    agent.first_published_at ??= this.clock();
    agent.updated_at = this.clock();
    this.bumpRevision(agent);
    // A publish ends the edit: the lock is given back (the next version is edited by choosing Edit).
    this.agentLocks.delete(agent.id);
    return version;
  }

  /**
   * Plants somebody else's edit lock on `agentId`, as a second person who opened it first would
   * hold it. `ageMs` back-dates its last renewal, so a test can plant one that is about to run out.
   */
  plantLock(agentId: string, holder: string, ageMs = 0): FakeLock {
    const renewed = this.lockNow() - ageMs;
    const lock: FakeLock = {
      holder,
      acquired_at: new Date(renewed).toISOString(),
      renewed_at: new Date(renewed).toISOString(),
      expires_at: new Date(renewed + FakeApi.LOCK_LEASE_MS).toISOString(),
    };
    this.agentLocks.set(agentId, lock);
    return lock;
  }

  /** Publishes a planted draft as `publishAgent` would: its next version, made live. */
  publishDraft(agentId: string): FakeAgentVersion {
    return this.freezeVersion(this.agents.find((a) => a.id === agentId)!);
  }

  /** The holder's save, behind the screen: what a viewer's poll should pick up. */
  saveAsHolder(agentId: string, changes: Partial<Pick<FakeAgent, "name" | "prompt" | "guidelines">>): void {
    const agent = this.agents.find((a) => a.id === agentId)!;
    Object.assign(agent, changes);
    agent.updated_at = this.clock();
    this.bumpRevision(agent);
  }

  /**
   * `listAgents`: `q` matches the name without regard to case, `state` narrows to drafts or published
   * agents, and the newest change comes first. The contract does not fix an order; most recently
   * updated first is what a list of things somebody is working on wants, and it is stable here
   * because every write takes its own tick of `clock()`.
   *
   * `created_by` keeps one actor's agents, `me` being the signed-in person (oaf-api#125), before
   * paging as the service does. Each row carries `created_by` and `unpublished_changes` as
   * `getAgent` answers them (`agentView`).
   */
  private listAgents(req: RecordedRequest): Response {
    const q = req.query.get("q")?.trim().toLowerCase() ?? "";
    const state = req.query.get("state");
    if (state !== null && state !== "draft" && state !== "published") return errorResponse(422, "request.validation", {}, { field: "state" });
    const by = req.query.get("created_by");
    const author = by === "me" ? this.me.user_id : by;
    const rows = this.agents
      .filter((a) => (q === "" || a.name.toLowerCase().includes(q)) && (state === null || a.state === state) && (author === null || a.created_by === author))
      .sort((a, b) => (b.updated_at ?? "").localeCompare(a.updated_at ?? "") || b.id.localeCompare(a.id))
      .map((a) => ({
        id: a.id,
        name: a.name,
        state: a.state,
        updated_at: a.updated_at!,
        current_version: a.current_version ?? null,
        created_by: a.created_by,
        unpublished_changes: this.agentView(a).unpublished_changes === true,
        avatar_seed: a.avatar_seed,
        avatar_file_id: a.avatar_file_id ?? null,
      }));
    return pageOf(rows, req, "acur");
  }

  /** `listTools` (M05): the catalogue, filtered by `q` on the name, a page at a time. */
  private routeTools(req: RecordedRequest, path: string): Response | null {
    if (req.method !== "GET" || path !== "/v1/tools") return null;
    const q = req.query.get("q")?.trim().toLowerCase() ?? "";
    return pageOf(this.tools.filter((tool) => q === "" || tool.name.toLowerCase().includes(q)), req, "tlcur");
  }

  // ---- M11 triggers (served by oaf-triggers through the gateway) ---------------------------------

  /** May the signed-in person do `action`, by their role's grant (the fake's whole authorization model). */
  private may(action: string): boolean {
    return ROLE_ACTIONS[this.me.role].includes(action);
  }

  /** The trigger administration operations, or `null` when `path` is not one of them. */
  private routeTriggers(req: RecordedRequest, path: string): Response | null {
    const all = /^\/v1\/workflows\/([^/]+)\/triggers\/(start|stop)$/.exec(path);
    if (all && req.method === "POST") return this.switchWorkflowTriggers(all[1], all[2] === "start", req);
    if (path === "/v1/triggers") {
      if (req.method === "GET") {
        if (!this.may("trigger.read")) return errorResponse(403, "auth.forbidden");
        const kind = req.query.get("target_kind");
        const id = req.query.get("target_id");
        return pageOf(this.triggers.filter((tr) => (kind === null || tr.target.kind === kind) && (id === null || tr.target.id === id)), req, "trcur");
      }
      if (req.method === "POST") return this.createTrigger(req);
      return null;
    }
    const m = /^\/v1\/triggers\/([^/]+)(?:\/(enable|disable|rotate-secret|test|firings))?$/.exec(path);
    if (!m) return null;
    const trigger = this.triggers.find((tr) => tr.id === m[1]);
    if (!trigger) return errorResponse(404, "trigger.not_found");
    const sub = m[2] ?? "";
    if (sub === "" && req.method === "GET") return json(trigger);
    if (sub === "firings" && req.method === "GET") return pageOf([], req, "fcur");
    if (sub === "test" && req.method === "POST") {
      if (!this.may("trigger.test")) return errorResponse(403, "auth.forbidden");
      // A trigger a person stopped still fires once by hand (OpenAgenticFramework#656).
      const given = (req.body as { input?: Record<string, unknown> | null } | undefined)?.input ?? null;
      const firing = { kind: trigger.kind, id: trigger.id, firing_key: `test_${this.triggerSeq}` };
      if (trigger.target.kind === "workflow") {
        const input = given ?? this.ownSample(trigger);
        if (input instanceof Response) return input;
        const runId = this.startWorkflowRun({ kind: "workflow", id: trigger.target.id, version: trigger.target.version } as PendingSchemas["DefinitionRef"], input, firing);
        this.triggerTests.push({ triggerId: trigger.id, input: given ?? {}, given: given !== null });
        return json({ run_id: runId }, 202);
      }
      const runId = this.plantRun({ agentId: trigger.target.id, version: trigger.target.version, trigger: firing });
      this.triggerTests.push({ triggerId: trigger.id, input: given ?? {} });
      return json({ run_id: runId }, 202);
    }
    if (!this.may("trigger.edit")) return errorResponse(403, "auth.forbidden");
    if (sub === "" && req.method === "DELETE") {
      this.triggers.splice(this.triggers.indexOf(trigger), 1);
      return new Response(null, { status: 204 });
    }
    if (sub === "disable" && req.method === "POST") {
      trigger.enabled = false;
      return json(trigger);
    }
    if (sub === "enable" && req.method === "POST") {
      const refused = this.unpublishedTarget(trigger.target);
      if (refused) return refused;
      trigger.enabled = true;
      return json(trigger);
    }
    if (sub === "rotate-secret" && req.method === "POST") {
      if (trigger.kind !== "webhook") return errorResponse(409, "trigger.no_secret");
      this.triggerSeq += 1;
      const secret = `whsec_rotated_${this.triggerSeq}`;
      this.webhookSecrets.set(trigger.id, secret);
      trigger.spec_view = { ...trigger.spec_view, credential_set: true };
      return json({ secret });
    }
    return null;
  }

  /**
   * `startWorkflowTriggers` / `stopWorkflowTriggers` (OpenAgenticFramework#656): every trigger of the
   * live version at once. `version` must name the live version, as the contract says, and nothing is
   * published either way. The answer is the live version and how many of its triggers are on.
   */
  private switchWorkflowTriggers(workflowId: string, on: boolean, req: RecordedRequest): Response {
    const row = this.workflows.row(workflowId);
    if (!row) return errorResponse(404, "workflow.not_found");
    if (!this.may("trigger.edit")) return errorResponse(403, "auth.forbidden");
    if (row.state !== "published" || row.published_version == null) return errorResponse(409, "workflow.not_published");
    const wanted = (req.body as { version?: unknown } | undefined)?.version;
    if (typeof wanted !== "number" || !Number.isInteger(wanted) || wanted < 1) return errorResponse(422, "request.validation", {}, { field: "version" });
    if (wanted !== row.published_version) return errorResponse(409, "trigger.target_not_published");
    const mine = this.triggers.filter((tr) => tr.target.kind === "workflow" && tr.target.id === workflowId && tr.target.version === row.published_version);
    for (const trigger of mine) trigger.enabled = on;
    const state: Schemas["WorkflowTriggersState"] = { workflow_id: workflowId, version: row.published_version, enabled: on, on: mine.filter((tr) => tr.enabled).length };
    return json(state);
  }

  /** M11: an agent target must name the agent's live version (`trigger.target_not_published`). */
  private unpublishedTarget(target: FakeTrigger["target"]): Response | null {
    if (target.kind === "workflow") {
      // A workflow's triggers are made by its publish; enabling one holds it to the live version.
      const row = this.workflows.row(target.id);
      if (!row || row.state !== "published" || row.published_version !== target.version) return errorResponse(409, "trigger.target_not_published");
      return null;
    }
    if (target.kind !== "agent") return errorResponse(400, "trigger.kind_not_available");
    const agent = this.agents.find((a) => a.id === target.id);
    if (!agent || agent.state !== "published" || agent.current_version !== target.version) return errorResponse(409, "trigger.target_not_published");
    return null;
  }

  private createTrigger(req: RecordedRequest): Response {
    // oaf-triggers#29: create asks for `agent.run` on the agent too, and refuses it as not published.
    if (!this.may("trigger.edit")) return errorResponse(403, "auth.forbidden");
    const body = req.body as Schemas["TriggerCreate"];
    if (!this.may("agent.run")) return errorResponse(409, "trigger.target_not_published");
    const refused = this.unpublishedTarget(body.target);
    if (refused) return refused;
    const kinds = (["webhook", "schedule", "watcher", "email"] as const).filter((k) => body[k]);
    if (kinds.length !== 1) return errorResponse(422, "request.validation");
    const kind = kinds[0];
    if (kind === "watcher" || kind === "email") return errorResponse(400, "trigger.kind_not_available");
    let spec: Record<string, unknown>;
    if (kind === "schedule") {
      const sc = body.schedule!;
      const forms = [sc.cron, sc.daily_at, sc.every_minutes].filter((v) => v !== null && v !== undefined);
      if (forms.length !== 1) return errorResponse(400, "trigger.schedule_invalid");
      if (sc.cron != null && !/^\S+(\s+\S+){4}$/.test(sc.cron)) return errorResponse(400, "trigger.schedule_invalid");
      try {
        new Intl.DateTimeFormat("en", { timeZone: sc.time_zone });
      } catch {
        return errorResponse(400, "trigger.time_zone_invalid");
      }
      spec = { cron: sc.cron ?? null, daily_at: sc.daily_at ?? null, every_minutes: sc.every_minutes ?? null, missed: sc.missed ?? "run_once", time_zone: sc.time_zone };
    } else {
      const w = body.webhook!;
      spec = { auth_mode: w.auth_mode ?? "signature", response_mode: w.response_mode ?? "at_once", timeout_s: w.timeout_s ?? 30, credential_set: true };
    }
    this.triggerSeq += 1;
    const id = `trg_${this.triggerSeq}`;
    const trigger: FakeTrigger = {
      id,
      kind,
      target: body.target,
      enabled: true,
      limits: { max_running: body.max_running ?? 10, max_starts_per_minute: body.max_starts_per_minute ?? 60 },
      spec_view: spec,
      url: kind === "webhook" ? `${this.baseUrl}/v1/hooks/hk_${this.triggerSeq}abc` : null,
      address: null,
      created_at: this.clock(),
    };
    this.triggers.push(trigger);
    if (kind === "webhook") this.webhookSecrets.set(id, `whsec_once_${this.triggerSeq}`);
    return json({ trigger, secret: kind === "webhook" ? `whsec_once_${this.triggerSeq}` : null }, 201);
  }

  /** A run's definition, trigger and status, as a test reads what a firing started; `null` if none. */
  runOf(id: string): { definition: unknown; trigger: unknown; status: string; input: unknown } | null {
    const state = this.runs.get(id);
    if (!state) return null;
    const run = this.runView(state);
    return { definition: run.definition, trigger: run.trigger, status: run.status, input: run.input };
  }

  /** Each webhook's live secret or header key, by trigger id: what oaf-triggers checks a call with. */
  readonly webhookSecrets = new Map<string, string>();
  /** Every call `receiveWebhook` answered, and with what status. */
  readonly webhookCalls: { triggerId: string; status: number; runId: string | null }[] = [];

  /**
   * A publish arms the workflow's triggers as oaf-triggers does (M11, workflow trigger nodes): one
   * trigger per webhook, schedule, watcher or email step, targeting the new version, each naming its
   * step as `spec_view.source_node_id`. A webhook has **no secret** until a person makes one
   * (`rotate_webhook_secret`). The previous version's are replaced.
   */
  private armWorkflowTriggers(workflowId: string, version: number, nodes: readonly Schemas["Node"][]): void {
    for (let i = this.triggers.length - 1; i >= 0; i--) if (this.triggers[i].target.kind === "workflow" && this.triggers[i].target.id === workflowId) this.triggers.splice(i, 1);
    const kinds: Record<string, FakeTrigger["kind"]> = { "trigger.webhook": "webhook", "trigger.schedule": "schedule", "trigger.watcher": "watcher", "trigger.email": "email" };
    for (const node of nodes) {
      const kind = kinds[node.kind.slug];
      if (!kind) continue;
      this.triggerSeq += 1;
      const settings = (node.settings ?? {}) as Record<string, unknown>;
      const webhook = kind === "webhook";
      this.triggers.push({
        id: `trg_${this.triggerSeq}`,
        kind,
        target: { kind: "workflow", id: workflowId, version },
        enabled: true,
        limits: { max_running: 10, max_starts_per_minute: 60 },
        spec_view: webhook
          ? {
              auth_mode: settings.auth_mode ?? "signature",
              response_mode: settings.response_mode ?? "at_once",
              timeout_s: settings.timeout_s ?? 30,
              credential_set: false,
              source_node_id: node.id,
            }
          : { ...settings, source_node_id: node.id },
        url: webhook ? `${this.baseUrl}/v1/hooks/hk${String(this.triggerSeq).padStart(4, "0")}${"x".repeat(40)}` : null,
        address: null,
        created_at: this.clock(),
      });
    }
  }

  /**
   * What `testTrigger` with no `input` fires a workflow's trigger with (M11 *Amendments
   * (2026-11-28)*, "Run now"): a feed's newest item, a schedule's current slot. A webhook, an email or
   * a connector watcher answers `trigger.input_required`. `feedFailure` makes a feed's fetch fail with
   * that reason (`trigger.sample_failed`).
   */
  feedSample: { item: Record<string, unknown>; item_key: string; title: string } = { item: { title: "Hello from the feed", link: "https://example.test/hello" }, item_key: "https://example.test/hello", title: "Hello from the feed" };
  feedFailure: string | null = null;

  private ownSample(trigger: FakeTrigger): Record<string, unknown> | Response {
    if (trigger.kind === "schedule") return { slot: this.clock().slice(0, 16) };
    if (trigger.kind === "watcher" && typeof trigger.spec_view.source === "string") {
      if (this.feedFailure !== null) return errorResponse(502, "trigger.sample_failed", {}, { reason: this.feedFailure });
      return { ...this.feedSample.item };
    }
    return errorResponse(422, "trigger.input_required");
  }

  /** Every `startWorkflowTestRun` body, in order. */
  readonly workflowTestRuns: { workflowId: string; body: Record<string, unknown> }[] = [];

  /**
   * `startWorkflowTestRun` (M08 *Amendments (2026-11-28, OpenAgenticFramework#612)*): the input given,
   * or with none a sample from the entry node (the first `trigger.api`, else `trigger.manual`, else
   * the first trigger): a feed's newest item, a schedule's slot, `{}` for a start that asks for no
   * field; otherwise `workflow.test_input_required`. A feed that cannot be read answers
   * `workflow.trigger_sample_failed` with `{node_id, reason}`. The answer names the sample used.
   */
  private routeWorkflowTestRun(req: RecordedRequest, path: string): Response | null {
    const m = /^\/v1\/workflows\/([^/]+)\/test-runs$/.exec(path);
    if (!m || req.method !== "POST") return null;
    const row = this.workflows.row(m[1]);
    if (!row) return errorResponse(404, "workflow.not_found");
    if (!this.may("workflow.edit")) return errorResponse(403, "auth.forbidden");
    const body = (req.body ?? {}) as { input?: Record<string, unknown> | null; input_source?: string | null };
    this.workflowTestRuns.push({ workflowId: row.id, body: { ...body } });
    const snapshot = `wts_${this.runSeq + 1}`;
    this.workflows.freezeForTest(row.id, snapshot);
    const start = (input: Record<string, unknown>, sample: Schemas["WorkflowTestRunSample"]) => {
      const runId = this.startWorkflowRun({ kind: "workflow", id: row.id, version: null, test_snapshot_id: snapshot } as PendingSchemas["DefinitionRef"], input);
      return json({ run_id: runId, test_snapshot_id: snapshot, sample }, 202);
    };
    if (body.input_source !== "trigger" && body.input != null) return start(body.input, { source: "given" });
    const triggers = (row.graph.nodes ?? []).filter((n) => n.kind.slug.startsWith("trigger."));
    const node = triggers.find((n) => n.kind.slug === "trigger.api") ?? triggers.find((n) => n.kind.slug === "trigger.manual") ?? triggers[0];
    if (!node) return errorResponse(422, "workflow.test_input_required");
    const settings = (node.settings ?? {}) as Record<string, unknown>;
    const slug = node.kind.slug;
    if (slug === "trigger.watcher" && typeof settings.source === "string") {
      if (this.feedFailure !== null) return errorResponse(502, "workflow.trigger_sample_failed", {}, { node_id: node.id, reason: this.feedFailure });
      return start({ ...this.feedSample.item }, { source: "trigger", node_id: node.id, kind: slug, item_key: this.feedSample.item_key, title: this.feedSample.title, fetched_at: this.clock() });
    }
    if (slug === "trigger.schedule") return start({ slot: this.clock().slice(0, 16) }, { source: "trigger", node_id: node.id, kind: slug, fetched_at: this.clock() });
    if (slug === "trigger.api" || slug === "trigger.manual") {
      const schema = settings.input_schema as { required?: unknown } | undefined;
      if (Array.isArray(schema?.required) && schema.required.length > 0) return errorResponse(422, "workflow.test_input_required", {}, { node_id: node.id, kind: slug });
      return start({}, { source: "trigger", node_id: node.id, kind: slug });
    }
    return errorResponse(422, "workflow.test_input_required", {}, { node_id: node.id, kind: slug });
  }

  /** A run of a published workflow (or a test run of a draft), started as M9 starts one. */
  startWorkflowRun(definition: PendingSchemas["DefinitionRef"], input: Record<string, unknown>, trigger: Record<string, string> | null = null): string {
    const state = this.newRun(definition, input, this.runOutcome);
    state.run.kind = "workflow";
    state.run.trigger = trigger;
    if (definition.test_snapshot_id) state.run.test = true;
    return state.run.id;
  }

  /**
   * `receiveWebhook` as oaf-triggers answers it (its `oaf` signature profile): a hook with no secret
   * or key answers `webhook.address_not_found`; a header-key hook needs `OAF-Webhook-Key`; a signed
   * one needs `OAF-Webhook-Timestamp`, `OAF-Webhook-Signature: v1=<hex HMAC-SHA256>` over
   * `v1:<timestamp>:<Idempotency-Key>:<raw body>`, within five minutes, and an `Idempotency-Key`.
   * Accepted: 202 with the run it started.
   */
  private async receiveWebhook(req: RecordedRequest, token: string): Promise<Response> {
    const trigger = this.triggers.find((tr) => tr.kind === "webhook" && tr.url?.endsWith(`/v1/hooks/${token}`));
    const secret = trigger ? this.webhookSecrets.get(trigger.id) : undefined;
    const answer = (status: number, response: Response, runId: string | null = null) => {
      if (trigger) this.webhookCalls.push({ triggerId: trigger.id, status, runId });
      return response;
    };
    if (!trigger || !trigger.enabled || secret === undefined) return answer(404, errorResponse(404, "webhook.address_not_found"));
    const raw = req.raw ?? "";
    const key = req.headers.get("idempotency-key");
    if (trigger.spec_view.auth_mode === "header_key") {
      if (req.headers.get("oaf-webhook-key") !== secret) return answer(401, errorResponse(401, "webhook.unauthenticated"));
    } else {
      const stamp = req.headers.get("oaf-webhook-timestamp") ?? "";
      const offered = /^v1=([0-9a-f]{64})$/i.exec(req.headers.get("oaf-webhook-signature") ?? "")?.[1]?.toLowerCase();
      if (!/^[0-9]{1,12}$/.test(stamp) || !offered || Math.abs(Date.now() / 1000 - Number(stamp)) > 300) return answer(401, errorResponse(401, "webhook.unauthenticated"));
      const mac = await hmacSha256Hex(secret, `v1:${stamp}:${key ?? ""}:${raw}`);
      if (mac !== offered) return answer(401, errorResponse(401, "webhook.unauthenticated"));
      if (!key) return answer(400, errorResponse(400, "request.validation"));
    }
    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      return answer(400, errorResponse(400, "request.validation"));
    }
    const state = this.newRun(trigger.target as PendingSchemas["DefinitionRef"], { payload }, this.runOutcome);
    state.run.trigger = { kind: "webhook", id: trigger.id, firing_key: key ?? `wh_${this.runSeq}` };
    return answer(202, json({ run_id: state.run.id, status_url: `/v1/runs/${state.run.id}` }, 202), state.run.id);
  }

  /**
   * `listMembers` (M01): the workspace's members, which is where a lock holder's name comes from,
   * and the two calls that change one: `updateMemberRole` and `removeMember` (oaf-ui#63).
   *
   * Both are the service's to refuse, and the fake refuses as it does: only an admin or owner may
   * make them (`auth.forbidden`), never against somebody ranked above the caller, and never handing
   * out a role above the caller's own (`auth.role_too_high`). Changing yourself is not modelled.
   * A removal also drops the person's live sessions, so their next request is `auth.unauthenticated`
   * — the behaviour the UI promises when it says they lose access.
   */
  private routeMembers(req: RecordedRequest, path: string): Response | null {
    if (req.method === "GET" && path === "/v1/members") {
      const me: FakeMember = { user_id: this.me.user_id, membership_id: this.me.membership_id, name: this.me.name, email: this.me.email, role: this.me.role, language: this.me.language };
      const team = req.query.get("team_id");
      // An unknown team is refused, as the service does, not answered with nobody.
      if (team !== null && !this.access.teams.some((t) => t.team_id === team)) return errorResponse(404, "auth.team_not_found");
      const everybody = [me, ...this.members];
      return pageOf(team === null ? everybody : everybody.filter((m) => this.teams.membersOf(team).includes(m.membership_id)), req, "mbcur");
    }
    const one = /^\/v1\/members\/([^/]+)$/.exec(path);
    if (!one || (req.method !== "PATCH" && req.method !== "DELETE")) return null;
    const order = ["viewer", "operator", "builder", "admin", "owner"];
    if (this.me.role !== "admin" && this.me.role !== "owner") return errorResponse(403, "auth.forbidden");
    if (one[1] === this.me.membership_id) return errorResponse(403, "auth.forbidden");
    const target = this.members.find((m) => m.membership_id === one[1]);
    if (!target) return errorResponse(404, "auth.membership_not_found");
    if (order.indexOf(target.role) > order.indexOf(this.me.role)) return errorResponse(403, "auth.role_too_high");
    if (req.method === "DELETE") {
      this.members.splice(this.members.indexOf(target), 1);
      this.teams.forget(target.membership_id);
      for (const [token, membership] of [...this.liveTokens]) if (membership === target.membership_id) this.liveTokens.delete(token);
      return new Response(null, { status: 204 });
    }
    const role = (req.body as { role?: unknown } | undefined)?.role;
    if (typeof role !== "string" || !order.includes(role)) return errorResponse(422, "request.validation", {}, { field: "role" });
    if (order.indexOf(role) > order.indexOf(this.me.role)) return errorResponse(403, "auth.role_too_high");
    target.role = role as FakeMember["role"];
    return json(target);
  }
  // ---- M06 threads (slices 3 and 4: the two public reads) --------------------------------------

  /** Tenant admins read every thread; nobody else reads a thread that is not their own (M06 section 3). */
  private isAdmin(): boolean {
    return this.me.role === "owner" || this.me.role === "admin";
  }

  /** `listThreads` and `listThreadMessages`, or `null` when `path` is neither. */
  private routeThreads(req: RecordedRequest, path: string): Response | null {
    if (req.method !== "GET") return null;
    const list = /^\/v1\/agents\/([^/]+)\/threads$/.exec(path);
    if (list) {
      if (!this.agents.some((a) => a.id === list[1])) return errorResponse(404, "agent.not_found");
      const rows = this.threads
        .filter((t) => t.agent_id === list[1] && (t.creator_user_id === this.me.user_id || this.isAdmin()))
        .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
      return pageOf(rows, req, "tcur");
    }
    const messages = /^\/v1\/threads\/([^/]+)\/messages$/.exec(path);
    if (messages) {
      const thread = this.threads.find((t) => t.id === messages[1]);
      // Somebody else's thread is "not found" to a non-admin, never "forbidden": its existence is
      // not theirs to learn.
      if (!thread || (thread.creator_user_id !== this.me.user_id && !this.isAdmin())) return errorResponse(404, "thread.not_found");
      const rows = [...(this.threadMessages.get(thread.id) ?? [])].sort((a, b) => a.seq - b.seq);
      return pageOf(rows, req, "mcur");
    }
    return null;
  }

  // ---- M06 notes (oaf-api#481) and knowledge (oaf-api#482) ---------------------------------------

  /** Every note by agent, newest last, as runs saved them (`saveAgentNote`). */
  readonly notes: FakeNote[] = [];
  private noteSeq = 0;

  /**
   * Plants a note a run saved: agent-wide (`threadId` null) or in one thread. Answers its id.
   */
  plantNote(agentId: string, text: string, threadId: string | null = null): string {
    this.noteSeq += 1;
    const note: FakeNote = { id: `note_${this.noteSeq}`, agent_id: agentId, text, thread_id: threadId, run_id: `run_note_${this.noteSeq}`, created_at: this.clock() };
    this.notes.push(note);
    return note.id;
  }

  /**
   * The notes a run of `agentId` in `threadId` is handed (M06 `list_notes`): the agent-wide ones and
   * its own thread's. What "deleted for agent runs" is measured against.
   */
  notesForRun(agentId: string, threadId: string | null = null): string[] {
    return this.notes.filter((n) => n.agent_id === agentId && (n.thread_id == null || n.thread_id === threadId)).map((n) => n.text);
  }

  /**
   * `listAgentNotes` and `deleteAgentNote`, or `null`. A person sees the agent-wide notes and the notes
   * of threads **they own**, admins included (oaf-api#481 ruling 8); naming another caller's thread is
   * `thread.not_found`. Deleting needs `note.delete`.
   */
  private routeNotes(req: RecordedRequest, path: string): Response | null {
    const m = /^\/v1\/agents\/([^/]+)\/notes(?:\/([^/]+))?$/.exec(path);
    if (!m) return null;
    const agentId = m[1];
    if (!this.agents.some((a) => a.id === agentId)) return errorResponse(404, "agent.not_found");
    const owned = (threadId: string) => this.threads.some((t) => t.id === threadId && t.creator_user_id === this.me.user_id);
    if (m[2] === undefined && req.method === "GET") {
      const threadId = req.query.get("thread_id");
      if (threadId !== null && !owned(threadId)) return errorResponse(404, "thread.not_found");
      const rows = this.notes
        .filter((n) => n.agent_id === agentId && (threadId === null ? n.thread_id == null || owned(n.thread_id) : n.thread_id === threadId))
        .reverse();
      return pageOf(rows, req, "ncur");
    }
    if (m[2] !== undefined && req.method === "DELETE") {
      if (!ROLE_ACTIONS[this.me.role].includes("note.delete")) return errorResponse(403, "auth.forbidden");
      const at = this.notes.findIndex((n) => n.id === m[2] && n.agent_id === agentId && (n.thread_id == null || owned(n.thread_id)));
      if (at < 0) return errorResponse(404, "note.not_found");
      this.notes.splice(at, 1);
      return new Response(null, { status: 204 });
    }
    return null;
  }

  /** Each agent's knowledge sources, oldest first. */
  readonly knowledgeSources = new Map<string, FakeKnowledgeSource[]>();
  /** Each agent's current set, as `getAgentKnowledge` reports it; absent while it has no sources. */
  readonly knowledgeSets = new Map<string, FakeKnowledgeSet>();
  /**
   * The workspace's embedding model (M4 defaults), or `null` for text-only knowledge. A set built
   * while it is set is embedded with it.
   */
  embeddingModel: string | null = "embed-small";
  /** When set, the next set built finishes `failed` with this reason code. */
  knowledgeFailure: string | null = null;
  /** How many `getAgentKnowledge` reads a building set takes to finish (the ingestion run). */
  knowledgeBuildReads = 1;
  /** File ids the signed-in person may not read (another member's, or another workspace's). */
  readonly unreadableFiles = new Set<string>();
  private knowledgeSeq = 0;
  private pendingBuilds = new Map<string, number>();

  /** Plants a ready source on `agentId` and builds its set at once (no reads to wait for). */
  plantKnowledge(agentId: string, source: { name: string; kind?: FakeKnowledgeSource["kind"]; tokens: number; embedded?: boolean; mode?: FakeKnowledgeSet["mode"]; pagesWithoutText?: number[] }): void {
    this.knowledgeSeq += 1;
    const row: FakeKnowledgeSource = {
      id: `ksrc_${this.knowledgeSeq}`,
      kind: source.kind ?? "text",
      name: source.name,
      language: "english",
      status: "ready",
      token_count: source.tokens,
      file_id: null,
      url: source.kind === "url" ? "https://example.test/handbook" : null,
      created_at: this.clock(),
      pages_without_text: source.pagesWithoutText,
    };
    this.knowledgeSources.set(agentId, [...(this.knowledgeSources.get(agentId) ?? []), row]);
    this.buildKnowledge(agentId, 0);
    const set = this.knowledgeSets.get(agentId)!;
    if (source.embedded === false) Object.assign(set, { embedding_model: null, embedding_dimension: null });
    if (source.mode) set.mode = source.mode;
  }

  /** A new set for `agentId`'s sources, building for `reads` reads (0: finished now). */
  private buildKnowledge(agentId: string, reads: number): void {
    const sources = this.knowledgeSources.get(agentId) ?? [];
    if (sources.length === 0) {
      this.knowledgeSets.delete(agentId);
      return;
    }
    this.knowledgeSeq += 1;
    this.knowledgeSets.set(agentId, {
      id: `kset_${this.knowledgeSeq}`,
      agent_id: agentId,
      status: "building",
      mode: "prompt",
      token_count: 0,
      embedding_model: this.embeddingModel,
      embedding_dimension: this.embeddingModel ? 768 : null,
      reason_code: null,
      created_at: this.clock(),
      finished_at: null,
    });
    for (const s of sources) if (s.status !== "ready") s.status = "pending";
    this.pendingBuilds.set(agentId, reads);
    if (reads === 0) this.finishKnowledge(agentId);
  }

  private finishKnowledge(agentId: string): void {
    const set = this.knowledgeSets.get(agentId);
    if (!set) return;
    this.pendingBuilds.delete(agentId);
    const sources = this.knowledgeSources.get(agentId) ?? [];
    if (this.knowledgeFailure) {
      Object.assign(set, { status: "failed", reason_code: this.knowledgeFailure, finished_at: this.clock() });
      this.knowledgeFailure = null;
      for (const s of sources) if (s.status === "pending") s.status = "failed";
      return;
    }
    for (const s of sources) if (s.status === "pending") s.status = "ready";
    const tokens = sources.reduce((sum, s) => sum + (s.token_count ?? 0), 0);
    // ADR 0005 rule 1's cap: the set's own mode is the hint against 20,000 tokens.
    Object.assign(set, { status: "ready", token_count: tokens, mode: tokens > 20_000 ? "indexed" : "prompt", finished_at: this.clock() });
  }

  /**
   * `listAgentHostGrants` and `revokeAgentHostGrant` (OpenAgenticFramework#55), or `null`. Removing
   * one needs `agent.edit`; a host the agent has no grant for is `agent.host_grant_not_found`.
   */
  private routeHostGrants(req: RecordedRequest, path: string): Response | null {
    const m = /^\/v1\/agents\/([^/]+)\/host-grants(?:\/([^/]+))?$/.exec(path);
    if (!m) return null;
    const agent = this.agents.find((a) => a.id === m[1]);
    if (!agent) return errorResponse(404, "agent.not_found");
    if (m[2] === undefined) return req.method === "GET" ? json({ items: this.hostGrants.filter((g) => g.agent_id === agent.id) }) : null;
    if (req.method !== "DELETE") return null;
    if (!ROLE_ACTIONS[this.me.role].includes("agent.edit")) return errorResponse(403, "auth.forbidden");
    const host = decodeURIComponent(m[2]);
    const at = this.hostGrants.findIndex((g) => g.agent_id === agent.id && g.host === host);
    if (at < 0) return errorResponse(404, "agent.host_grant_not_found");
    this.hostGrants.splice(at, 1);
    return new Response(null, { status: 204 });
  }

  /** `getAgentKnowledge`, `addKnowledgeSource` and `removeKnowledgeSource`, or `null`. */
  private routeKnowledge(req: RecordedRequest, path: string): Response | null {
    const m = /^\/v1\/agents\/([^/]+)\/knowledge(?:\/sources(?:\/([^/]+))?)?$/.exec(path);
    if (!m) return null;
    const agent = this.agents.find((a) => a.id === m[1]);
    if (!agent) return errorResponse(404, "agent.not_found");
    const view = (): Response => {
      const set = this.knowledgeSets.get(agent.id) ?? null;
      return json({
        agent_id: agent.id,
        sources: (this.knowledgeSources.get(agent.id) ?? []).map((s) => ({ ...s })),
        knowledge_set: set ? { ...set } : null,
        mode: set?.mode ?? null,
        token_count: set?.token_count ?? 0,
        embedding_model: this.embeddingModel,
        status: set?.status ?? "none",
      });
    };
    if (path.endsWith("/knowledge") && req.method === "GET") {
      const left = this.pendingBuilds.get(agent.id);
      if (left !== undefined) {
        if (left <= 1) this.finishKnowledge(agent.id);
        else this.pendingBuilds.set(agent.id, left - 1);
      }
      return view();
    }
    if (path.endsWith("/knowledge")) return null;
    // Source changes are draft writes: the draft (a published agent's next version too, #597), whose
    // live lock the caller holds (oaf-api#482).
    if (!ROLE_ACTIONS[this.me.role].includes("agent.edit")) return errorResponse(403, "auth.forbidden");
    const lock = this.liveLock(agent.id);
    if (!lock) return errorResponse(409, "agent.lock_not_held");
    if (lock.holder !== this.me.user_id) return errorResponse(409, "agent.locked", {}, { holder: lock.holder });
    const sources = this.knowledgeSources.get(agent.id) ?? [];
    if (m[2] === undefined && req.method === "POST") {
      const body = (req.body ?? {}) as { text?: string | null; file_id?: string | null; url?: string | null; name?: string | null; language?: FakeKnowledgeSource["language"] };
      const given = [body.text, body.file_id, body.url].filter((v) => v != null);
      if (given.length !== 1) return errorResponse(422, "request.validation");
      let kind: FakeKnowledgeSource["kind"] = "text";
      let name = body.name ?? null;
      let tokens: number;
      if (body.file_id != null) {
        // A file source needs a file the caller can read: missing, unreadable and malformed all
        // answer the same `file.not_found` (oaf-api#482).
        const file = this.files.get(body.file_id);
        if (!file || this.unreadableFiles.has(body.file_id) || file.state !== "stored") return errorResponse(404, "file.not_found");
        kind = "file";
        name ??= file.name;
        tokens = Math.ceil(file.size / 4);
      } else if (body.url != null) {
        kind = "url";
        name ??= body.url;
        tokens = 1200;
      } else {
        name ??= (body.text ?? "").slice(0, 40);
        tokens = Math.ceil((body.text ?? "").length / 4);
      }
      this.knowledgeSeq += 1;
      const row: FakeKnowledgeSource = {
        id: `ksrc_${this.knowledgeSeq}`,
        kind,
        name: name ?? "",
        language: body.language ?? "simple",
        status: "pending",
        token_count: tokens,
        file_id: body.file_id ?? null,
        url: body.url ?? null,
        created_at: this.clock(),
      };
      this.knowledgeSources.set(agent.id, [...sources, row]);
      this.bumpRevision(agent);
      this.buildKnowledge(agent.id, this.knowledgeBuildReads);
      return json({ ...row }, 201);
    }
    if (m[2] !== undefined && req.method === "DELETE") {
      if (!sources.some((s) => s.id === m[2])) return errorResponse(404, "knowledge.source_not_found");
      this.knowledgeSources.set(agent.id, sources.filter((s) => s.id !== m[2]));
      this.bumpRevision(agent);
      this.buildKnowledge(agent.id, this.knowledgeBuildReads);
      return new Response(null, { status: 204 });
    }
    return null;
  }

  // ---- M06 agent tests (oaf-api#491) -------------------------------------------------------------

  /** Each agent's saved tests, oldest first. */
  readonly agentTests = new Map<string, FakeAgentTest[]>();
  /** Every recorded outcome, oldest first, as `agent_test_results` holds them. */
  readonly agentTestResults: FakeAgentTestResult[] = [];
  /** What a test run of `input` answers (its output); the default echoes the message. */
  testAnswer: (input: Record<string, unknown>) => Record<string, unknown> = (input) => ({
    answer: `Re: ${typeof input.message === "string" ? input.message : JSON.stringify(input)}`,
  });
  /** How many `listAgentTestResults` reads a pending outcome takes to be recorded (M9's run end). */
  testResultReads = 1;
  /** The last publish that went ahead over failing tests: its reason and the failing ids. */
  lastPublishOverride: { reason: string; failing: string[] } | null = null;
  private agentTestSeq = 0;
  private agentTestResultSeq = 0;
  private pendingResults = new Map<string, number>();

  /** Plants a saved test on `agentId`, as the builder would have written it. Answers its id. */
  plantAgentTest(agentId: string, test: { name: string; input: Record<string, unknown>; assertions: FakeAgentTest["assertions"] }): string {
    this.agentTestSeq += 1;
    const row: FakeAgentTest = { id: `atst_${this.agentTestSeq}`, agent_id: agentId, name: test.name, input: test.input, assertions: test.assertions, created_by: this.me.user_id, created_at: this.clock(), updated_at: this.clock() };
    this.agentTests.set(agentId, [...(this.agentTests.get(agentId) ?? []), row]);
    return row.id;
  }

  /** Records an outcome for `testId` at the agent's current draft revision, as a finished run would. */
  plantAgentTestResult(agentId: string, testId: string, passed: boolean): void {
    const test = this.agentTests.get(agentId)?.find((t) => t.id === testId);
    if (!test) throw new Error(`no test ${testId}`);
    this.agentTestResultSeq += 1;
    this.agentTestResults.push({
      id: `atr_${this.agentTestResultSeq}`,
      agent_id: agentId,
      test_id: testId,
      run_id: null,
      draft_revision: this.agentRevisionNumbers.get(agentId) ?? null,
      version: null,
      status: passed ? "passed" : "failed",
      details: test.assertions.map((a, index) => ({ index, passed, reason_key: passed ? null : a.type === "reviewer_judges" ? "testformat.reviewer_unavailable" : "testformat.text_missing" })),
      created_at: this.clock(),
      completed_at: this.clock(),
    });
  }

  /**
   * The kernel's `evaluate`, for the four assertion kinds over a run's output: exact top-level fields,
   * contains at a dotted path, the schema's `required` keys present, and a reviewer agent never a
   * pass while reviewer runs do not exist (`testformat.reviewer_unavailable`).
   */
  private evaluateTest(test: FakeAgentTest, output: Record<string, unknown>): FakeAgentTestResult["details"] {
    const at = (path: string) => path.split(".").reduce<unknown>((v, k) => (v !== null && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined), output);
    return test.assertions.map((a, index) => {
      if (a.type === "exact_fields") {
        const passed = Object.entries(a.fields).every(([k, v]) => JSON.stringify(output[k]) === JSON.stringify(v));
        return { index, passed, reason_key: passed ? null : "testformat.field_mismatch" };
      }
      if (a.type === "contains") {
        const value = at(a.path);
        const haystack = typeof value === "string" ? value : JSON.stringify(value ?? "");
        const passed = a.case_sensitive ? haystack.includes(a.text) : haystack.toLowerCase().includes(a.text.toLowerCase());
        return { index, passed, reason_key: passed ? null : "testformat.text_missing" };
      }
      if (a.type === "matches_schema") {
        const required = Array.isArray(a.schema.required) ? (a.schema.required as string[]) : [];
        const passed = required.every((k) => k in output);
        return { index, passed, reason_key: passed ? null : "testformat.schema_mismatch" };
      }
      return { index, passed: false, reason_key: "testformat.reviewer_unavailable" };
    });
  }

  private settleResults(agentId: string): void {
    for (const result of this.agentTestResults) {
      if (result.agent_id !== agentId || result.status !== "pending") continue;
      const left = this.pendingResults.get(result.id) ?? 0;
      if (left > 1) {
        this.pendingResults.set(result.id, left - 1);
        continue;
      }
      this.pendingResults.delete(result.id);
      const test = this.agentTests.get(agentId)?.find((t) => t.id === result.test_id);
      const run = result.run_id ? this.runs.get(result.run_id) : undefined;
      const input = (run?.run.input ?? test?.input ?? {}) as Record<string, unknown>;
      const details = test ? this.evaluateTest(test, this.testAnswer(input)) : [];
      Object.assign(result, { status: details.length > 0 && details.every((d) => d.passed) ? "passed" : "failed", details, completed_at: this.clock() });
    }
  }

  /** The tests whose latest outcome at the current draft revision is not a pass (publish's check). */
  failingTests(agentId: string): string[] {
    const revision = this.agentRevisionNumbers.get(agentId) ?? null;
    return (this.agentTests.get(agentId) ?? [])
      .filter((test) => {
        const latest = this.agentTestResults.filter((r) => r.test_id === test.id && r.draft_revision === revision).at(-1);
        return latest?.status !== "passed";
      })
      .map((t) => t.id);
  }

  /** A test run of the draft as it stands (M9 with `test: true`); the run plays like any other. */
  private startTestRun(agent: FakeAgent, input: Record<string, unknown>): FakeRunState {
    const output = this.testAnswer(input);
    const state = this.newRun({ kind: "agent", id: agent.id, version: agent.current_version ?? 0 }, input, this.runOutcome, null);
    state.run.test = true;
    // The run answers what `testAnswer` says, so a saved test from it can be checked against it.
    for (const step of state.script) for (const e of step.events) if (e.type === "run.output.produced") e.payload = { ...e.payload, answer: output.answer };
    return state;
  }

  /** The eight test routes, or `null`. Writes are draft writes: a draft, its lock held by the caller. */
  private routeAgentTests(req: RecordedRequest, path: string): Response | null {
    const m = /^\/v1\/agents\/([^/]+)\/(test-runs|tests(?:\/(from-run|results|run|[^/]+))?)$/.exec(path);
    if (!m) return null;
    const agent = this.agents.find((a) => a.id === m[1]);
    if (!agent) return errorResponse(404, "agent.not_found");
    const tests = this.agentTests.get(agent.id) ?? [];
    const sub = m[2] === "test-runs" ? "test-runs" : (m[3] ?? "");
    const role = ROLE_ACTIONS[this.me.role];
    if (sub === "" && req.method === "GET") return pageOf(tests, req, "atcur");
    if (sub === "results" && req.method === "GET") {
      this.settleResults(agent.id);
      // Each outcome names the snapshot it ran on, and `snapshot_id` keeps one snapshot's (oaf-ui#138).
      const only = req.query.get("snapshot_id");
      const rows = [...this.agentTestResults]
        .filter((r) => r.agent_id === agent.id)
        .map((r) => ({ ...r, snapshot_id: this.resultSnapshot(r) }))
        .filter((r) => only === null || r.snapshot_id === only)
        .reverse();
      return pageOf(rows, req, "arcur");
    }
    if ((sub === "test-runs" || sub === "run") && !role.includes("agent.test")) return errorResponse(403, "auth.forbidden");
    if (sub === "test-runs" && req.method === "POST") {
      const body = req.body as { input?: Record<string, unknown> } | undefined;
      if (!body?.input) return errorResponse(422, "request.validation");
      return json({ run_id: this.startTestRun(agent, body.input).run.id });
    }
    if (sub === "run" && req.method === "POST") {
      const ids = (req.body as { test_ids?: string[] | null } | undefined)?.test_ids ?? tests.map((t) => t.id);
      const runs = [];
      const snapshotId = `snap_${this.agentTestResultSeq + 1}`;
      for (const testId of ids) {
        const test = tests.find((t) => t.id === testId);
        if (!test) return errorResponse(404, "agent_test.not_found");
        const state = this.startTestRun(agent, test.input);
        this.agentTestResultSeq += 1;
        const result: FakeAgentTestResult = {
          id: `atr_${this.agentTestResultSeq}`, agent_id: agent.id, test_id: test.id, run_id: state.run.id,
          draft_revision: this.agentRevisionNumbers.get(agent.id) ?? null, version: null, status: "pending", details: [],
          created_at: this.clock(), completed_at: null, snapshot_id: snapshotId,
        };
        this.agentTestResults.push(result);
        this.pendingResults.set(result.id, this.testResultReads);
        runs.push({ test_id: test.id, run_id: state.run.id });
      }
      return json({ agent_id: agent.id, snapshot_id: snapshotId, draft_revision: this.agentRevisionNumbers.get(agent.id) ?? 0, runs });
    }
    // The rest write tests (`agent.edit`): a draft whose live lock the caller holds, and each write
    // moves the revision.
    if (!role.includes("agent.edit")) return errorResponse(403, "auth.forbidden");
    const lock = this.liveLock(agent.id);
    if (!lock) return errorResponse(409, "agent.lock_not_held");
    if (lock.holder !== this.me.user_id) return errorResponse(409, "agent.locked", {}, { holder: lock.holder });
    const write = (rows: FakeAgentTest[]) => {
      this.agentTests.set(agent.id, rows);
      this.bumpRevision(agent);
    };
    if (sub === "" && req.method === "POST") {
      const body = req.body as { name?: string | null; input?: Record<string, unknown>; assertions?: FakeAgentTest["assertions"] } | undefined;
      if (!body?.input || !body.assertions?.length) return errorResponse(422, "request.validation");
      this.agentTestSeq += 1;
      const row: FakeAgentTest = { id: `atst_${this.agentTestSeq}`, agent_id: agent.id, name: body.name ?? `Test ${this.agentTestSeq}`, input: body.input, assertions: body.assertions, created_by: this.me.user_id, created_at: this.clock(), updated_at: this.clock() };
      write([...tests, row]);
      return json(row, 201);
    }
    if (sub === "from-run" && req.method === "POST") {
      const runId = (req.body as { run_id?: string } | undefined)?.run_id ?? "";
      const state = this.runs.get(runId);
      if (!state || state.run.definition.id !== agent.id) return errorResponse(422, "request.validation");
      if (state.run.summary_only) return errorResponse(409, "agent.run_data_not_kept");
      const output = this.runView(state).output ?? {};
      this.agentTestSeq += 1;
      const row: FakeAgentTest = {
        id: `atst_${this.agentTestSeq}`, agent_id: agent.id, name: `Test ${this.agentTestSeq}`, input: state.run.input ?? {},
        assertions: [{ type: "exact_fields", fields: output }], created_by: this.me.user_id, created_at: this.clock(), updated_at: this.clock(),
      };
      write([...tests, row]);
      return json(row, 201);
    }
    const test = tests.find((t) => t.id === sub);
    if (!test) return errorResponse(404, "agent_test.not_found");
    if (req.method === "PATCH") {
      const body = (req.body ?? {}) as { name?: string | null; input?: Record<string, unknown> | null; assertions?: FakeAgentTest["assertions"] | null };
      const next = { ...test, name: body.name ?? test.name, input: body.input ?? test.input, assertions: body.assertions ?? test.assertions, updated_at: this.clock() };
      write(tests.map((t) => (t.id === test.id ? next : t)));
      return json(next);
    }
    if (req.method === "DELETE") {
      write(tests.filter((t) => t.id !== test.id));
      return new Response(null, { status: 204 });
    }
    return null;
  }

  /**
   * M18 `createFile` and `uploadFileContent`: a reserved file with a signed upload link on the API's
   * origin, then its bytes through that link (the link's three query fields, no bearer needed).
   */
  private routeFileUpload(req: RecordedRequest, path: string): Response | null {
    if (req.method === "POST" && path === "/v1/files") {
      const body = req.body as { owner?: { kind: string; id: string }; name?: string; content_type?: string; size?: number } | undefined;
      if (!body?.owner || !body.name || !body.content_type || typeof body.size !== "number") return errorResponse(422, "request.validation");
      if (body.owner.kind === "agent" && !this.agents.some((a) => a.id === body.owner!.id)) return errorResponse(404, "file.owner_not_found");
      this.fileSeq += 1;
      const id = `fil_${this.fileSeq}`;
      const file: FakeFile = {
        id,
        owner: { kind: body.owner.kind as FakeFile["owner"]["kind"], id: body.owner.id },
        name: body.name,
        content_type: body.content_type,
        size: body.size,
        state: "pending",
        pinned: false,
        expires_at: null,
        created_at: this.clock(),
      };
      this.files.set(id, file);
      const url = `${this.baseUrl}/v1/files/${id}/content?link=lnk_up_${id}&secret=fake-secret&sig=fake-sig`;
      return json({ file: { ...file }, upload: { url, expires_at: new Date(Date.now() + 15 * 60_000).toISOString() } }, 201);
    }
    const content = /^\/v1\/files\/([^/]+)\/content$/.exec(path);
    if (content && req.method === "PUT") {
      const file = this.files.get(content[1]);
      if (!file || req.query.get("link") !== `lnk_up_${file.id}` || !req.query.get("secret") || !req.query.get("sig")) return errorResponse(403, "file.link_invalid");
      if (file.state !== "pending") return errorResponse(409, "file.already_uploaded");
      file.state = "stored";
      return json({ ...file });
    }
    return null;
  }

  /** The caller's own thread of `agentId` with `key`, created if absent (M06 `open_thread`). */
  private openThread(agentId: string, key: string): FakeThread {
    const own = this.threads.find((t) => t.agent_id === agentId && t.thread_key === key && t.creator_user_id === this.me.user_id);
    if (own) return own;
    this.threadSeq += 1;
    const thread: FakeThread = { id: `thr_${this.threadSeq}`, agent_id: agentId, thread_key: key, creator_user_id: this.me.user_id, created_at: this.clock() };
    this.threads.push(thread);
    this.threadMessages.set(thread.id, []);
    return thread;
  }

  /**
   * Plants a thread as an earlier run would have left it: `turns` are `[question, answer]` pairs.
   * `creator` lets a test plant somebody else's thread, which an admin can read and nobody can write.
   */
  plantThread(agentId: string, key: string, turns: [string, string][] = [], creator = this.me.user_id): FakeThread {
    this.threadSeq += 1;
    const thread: FakeThread = { id: `thr_${this.threadSeq}`, agent_id: agentId, thread_key: key, creator_user_id: creator, created_at: this.clock() };
    this.threads.push(thread);
    const rows: FakeThreadMessage[] = [];
    turns.forEach(([question, answer], i) => {
      const runId = `run_planted_${thread.id}_${i}`;
      rows.push({ seq: rows.length + 1, role: "user", text: question, parts: [{ type: "text", text: question }], run_id: runId, created_at: this.clock() });
      rows.push({ seq: rows.length + 1, role: "assistant", text: answer, parts: [{ type: "text", text: answer }], run_id: runId, created_at: this.clock() });
    });
    this.threadMessages.set(thread.id, rows);
    return thread;
  }

  /**
   * `If-Match` names the revision only (oaf-api#209, `_TAG`): `"<rev>-<hex 1..16, any case>"`, `"<rev>"` or a bare
   * `<rev>`, optionally weak; the robot part is not compared.
   */
  private staleDraft(req: RecordedRequest, agentId: string): Response | null {
    const sent = /^(?:W\/)?"?(\d{1,19})(?:-[0-9a-fA-F]{1,16})?"?$/.exec(req.headers.get("if-match")?.trim() ?? "");
    if (sent && Number(sent[1]) === this.agentRevisionNumbers.get(agentId)) return null;
    return errorResponse(412, "agent.stale_draft");
  }

  /** The agent's ETag now (see `agentRevisions`), or `undefined` for an agent this fake does not know. */
  private agentTag(agentId: string): string | undefined {
    const revision = this.agentRevisionNumbers.get(agentId);
    const agent = this.agents.find((a) => a.id === agentId);
    if (revision === undefined || !agent) return undefined;
    return robotTag(revision, agent.avatar_seed);
  }

  /** The ETag revision `n` of the first agent carried, with its robot now: how a test names an earlier revision. */
  revisionTag(n: number, agentId: string = this.agents[0]?.id ?? ""): string {
    return robotTag(n, this.agents.find((a) => a.id === agentId)?.avatar_seed ?? "");
  }

  private bumpRevision(agent: FakeAgent): void {
    const next = (this.agentRevisionNumbers.get(agent.id) ?? 0) + 1;
    this.agentRevisionNumbers.set(agent.id, next);
    agent.revision = next;
  }

  // ---- M09 pending actions ----------------------------------------------------------------------

  /**
   * `listPendingActions`, `getPendingAction`, `approvePendingAction` and `rejectPendingAction`, held
   * to M09's rules in the order the service checks them: not found, expired, already answered
   * (409 `pending_action.already_answered`), then the creator rule — an action **a person** created
   * is never answered by that person (403 `pending_action.self_answer`); a run-created one may be
   * answered by anybody permitted, the person who started the run included.
   */
  private routePendingActions(req: RecordedRequest, path: string): Response | null {
    if (req.method === "GET" && path === "/v1/pending-actions") {
      const status = req.query.get("status");
      const kind = req.query.get("kind");
      const runId = req.query.get("run_id");
      const rows = [...this.pendingActions]
        .reverse()
        .filter((a) => (status === null || a.status === status) && (kind === null || a.kind === kind) && (runId === null || a.run_id === runId));
      return pageOf(rows.map(withoutCall), req, "pcur");
    }
    const one = /^\/v1\/pending-actions\/([^/]+)$/.exec(path);
    const answer = /^\/v1\/pending-actions\/([^/]+)\/(approve|reject|submit)$/.exec(path);
    const id = one?.[1] ?? answer?.[1];
    if (id === undefined) return null;
    const action = this.pendingActions.find((a) => a.id === id);
    if (!action) return errorResponse(404, "pending_action.not_found");
    if (one && req.method === "GET") return json(action);
    if (!answer || req.method !== "POST") return null;
    if (action.status === "expired") return errorResponse(409, "pending_action.expired");
    if (action.status !== "open") return errorResponse(409, "pending_action.already_answered", {}, { status: action.status });
    if (action.created_by_kind !== "run" && action.created_by_subject === this.me.user_id) return errorResponse(403, "pending_action.self_answer");
    // An assistant request is bound to the draft revision it was asked at (R26): a draft edited since
    // is refused, and stays open, rather than letting an approval cover a graph nobody was shown.
    if (answer[2] === "approve" && (this.workflowAssistant.stale(action) || this.agentAssistant.stale(action))) return errorResponse(409, "pending_action.changed_since_approval");
    // An assistant's connection form is approved only once the account is connected (M09 #667).
    const connectionKind = action.kind === "form" && action.created_by_run ? action.form_schema?.["x-oaf-connection-kind"] : undefined;
    if (answer[2] !== "reject" && typeof connectionKind === "string" && !this.connections.connections.some((c) => c.kind === connectionKind && c.status === "ok"))
      return errorResponse(422, "pending_action.form_invalid", {}, { reason: "not_connected", connection_kind: connectionKind });
    const comment = (req.body as { comment?: unknown } | undefined)?.comment;
    const scopeRefused = this.answerHostScope(action, answer[2], req.body);
    if (scopeRefused) return scopeRefused;
    if (answer[2] === "submit") {
      // M09 section 9: the values are checked against the node's `form_schema`; a non-form has none.
      const values = (req.body as { values?: unknown } | undefined)?.values;
      const valid = action.kind === "form" && values !== null && typeof values === "object" && !Array.isArray(values) && checkValue(action.form_schema ?? { type: "object" }, values).length === 0;
      if (!valid) return errorResponse(422, "pending_action.form_invalid");
      this.formSubmissions.push({ actionId: action.id, values: values as Record<string, unknown> });
      this.applyAnswer(action, "approve", typeof comment === "string" ? comment : null, { kind: "user", id: this.me.user_id });
      action.form_values = values as Record<string, unknown>;
      return json(action);
    }
    this.applyAnswer(action, answer[2] as "approve" | "reject", typeof comment === "string" ? comment : null, { kind: "user", id: this.me.user_id });
    return json(action);
  }

  /**
   * M09's `host_scope` (OpenAgenticFramework#55), checked before the answer is written: only on a site
   * card's approve; `always` only on an agent run's card, and it stores the grant on the agent first.
   * Anything else that names a scope is `pending_action.host_scope_invalid`.
   */
  private answerHostScope(action: FakePendingAction, decision: string, body: unknown): Response | null {
    const scope = (body as { host_scope?: unknown } | undefined)?.host_scope ?? null;
    if (action.kind !== "host_access" || decision !== "approve") return scope === null ? null : errorResponse(422, "pending_action.host_scope_invalid");
    if (scope === null || scope === "once") return null;
    if (scope !== "always") return errorResponse(422, "request.validation", {}, { field: "host_scope" });
    const run = action.run_id ? this.runs.get(action.run_id)?.run : undefined;
    if (!run || run.definition.kind !== "agent") return errorResponse(422, "pending_action.host_scope_invalid");
    const host = this.siteCardHosts.get(action.id);
    if (host && !this.hostGrants.some((g) => g.agent_id === run.definition.id && g.host === host))
      this.hostGrants.push({ agent_id: run.definition.id, host, from_run_id: run.id, granted_by: { kind: "user", id: this.me.user_id }, granted_at: this.clock() });
    return null;
  }

  /** Every form answer that reached the fake, in order: what a test proves nothing invalid was sent with. */
  readonly formSubmissions: { actionId: string; values: Record<string, unknown> }[] = [];

  /** Approval links issued, by credential (M13 sends them, M01 mints them; ruling R16). */
  readonly approvalLinks = new Map<string, { actionId: string; recipient: string; expired: boolean; revoked: boolean }>();
  private approvalLinkSeq = 0;

  /**
   * An `approval_link` credential for `actionId`, in the bearer format every credential has
   * (`oafa_ten_<tenant hex>_<64 hex>`, README C73). `expired` is one past its lifetime; `revoked` one
   * whose recipient has since lost the role to answer (M01 re-reads it at answer time).
   */
  issueApprovalLink(actionId: string, opts: { recipient?: string; expired?: boolean; revoked?: boolean; credential?: string } = {}): string {
    this.approvalLinkSeq += 1;
    const credential = opts.credential ?? `oafa_ten_${"0".repeat(31)}1_${this.approvalLinkSeq.toString(16).padStart(64, "a")}`;
    this.approvalLinks.set(credential, { actionId, recipient: opts.recipient ?? this.me.user_id, expired: opts.expired ?? false, revoked: opts.revoked ?? false });
    return credential;
  }

  /**
   * A call under an approval link, held to M01's `authorize` step 1 for the kind (oaf-api#495): an
   * unknown or expired link is `auth.unauthenticated`; anything but its own pending action, or that
   * action once it is no longer open, or a recipient who lost the role, is `auth.forbidden`. **Nothing
   * is spent at the check**: the link dies because the answer closes its action.
   *
   * `getPendingAction` is admitted here for the link's own open action, which oaf-api#495 does not
   * admit yet (only `pending_action.answer` under approve and reject): the approval page has to show
   * what it asks before it is answered. Listed as missing in the pull request.
   */
  private routeApprovalLink(req: RecordedRequest, path: string, credential: string): Response {
    const link = this.approvalLinks.get(credential);
    if (!link || link.expired) return errorResponse(401, "auth.unauthenticated");
    const one = /^\/v1\/pending-actions\/([^/]+)$/.exec(path);
    const answer = /^\/v1\/pending-actions\/([^/]+)\/(approve|reject)$/.exec(path);
    const read = one !== null && req.method === "GET";
    const decide = answer !== null && req.method === "POST";
    const id = one?.[1] ?? answer?.[1];
    if ((!read && !decide) || id !== link.actionId || link.revoked) return errorResponse(403, "auth.forbidden");
    const action = this.pendingActions.find((a) => a.id === id);
    if (!action || action.status !== "open") return errorResponse(403, "auth.forbidden");
    if (read) return json(withoutCall(action));
    if (answer![2] === "approve" && (this.workflowAssistant.stale(action) || this.agentAssistant.stale(action))) return errorResponse(409, "pending_action.changed_since_approval");
    const comment = (req.body as { comment?: unknown } | undefined)?.comment;
    this.applyAnswer(action, answer![2] as "approve" | "reject", typeof comment === "string" ? comment : null, { kind: "user", id: link.recipient });
    action.answered_by_kind = "approval_link";
    return json(withoutCall(action));
  }

  /** Records an answer and, for a run waiting on it, lets the run go on: to the end on a yes, to a failure on a no. */
  private applyAnswer(action: FakePendingAction, decision: "approve" | "reject", comment: string | null, by: { kind: "user"; id: string }): void {
    const status = decision === "approve" ? "approved" : "rejected";
    Object.assign(action, { status, answered_by: by, answered_by_kind: "session", comment, answered_at: this.clock() });
    // A site card never moves its run; a denied one's host is recorded on the run.
    if (action.kind === "host_access") {
      const host = this.siteCardHosts.get(action.id);
      const run = action.run_id ? this.runs.get(action.run_id)?.run : undefined;
      if (decision === "reject" && host && run && !run.denied_hosts.includes(host)) run.denied_hosts.push(host);
      return;
    }
    // An assistant run waiting on its own request goes on as the assistant does, not to its end.
    if (this.workflowAssistant.answered(action) || this.agentAssistant.answered(action)) return;
    const state = action.run_id ? this.runs.get(action.run_id) : undefined;
    if (!state || this.runView(state).status !== "waiting") return;
    const answered = { type: `run.pending_action.${status}`, payload: { pending_action_id: action.id, kind: action.kind, run_id: action.run_id, by } };
    const rest: RunStep[] =
      decision === "approve"
        ? [
            { status: "running", events: [answered] },
            { status: "succeeded", events: [{ type: "run.run.succeeded", payload: { answer: FAKE_RUN_ANSWER } }] },
          ]
        : [{ status: "failed", events: [answered, { type: "run.run.failed", payload: { reason: "pending_action.rejected" } }] }];
    state.script = [...state.script.slice(0, state.position), ...rest];
  }

  // ---- M01 invitations and the sign-up policy ------------------------------------------------------

  /**
   * `createInvitation`, `listInvitations`, `revokeInvitation` and `acceptInvitation` (admins and
   * owners only, `auth.forbidden` otherwise; no role above the caller's, `auth.role_too_high`), and
   * the operator's `getSignUpPolicy` / `updateSignUpPolicy`, whose gate is `routeSetup`'s. The link
   * comes back only when the install sends no email, as the service does. A created invitation is
   * also planted in `invitations`, so `signUp` with its token behaves as it would for a real one.
   */
  /**
   * Accepting an invite, wherever it happens (`acceptInvitation`, or confirming the address of an
   * account that signed up with it): the row is spent and the person becomes a member of that
   * workspace, so switching to it works as it would. Answers the new membership.
   */
  private acceptInvitationRow(row: (typeof this.invitationRows)[number]): string {
    row.state = "accepted";
    const planted = this.invitations.get(row.token);
    if (planted) planted.used = true;
    const membership = `mem_${row.invitation_id}`;
    const name = row.workspace_name ?? "Invited workspace";
    this.memberships = [...this.memberships, { membership_id: membership, workspace_name: name, role: row.role, state: "active" }];
    this.tenants[membership] = { id: `ten_${row.invitation_id}`, name, state: "active", kind: "standard", is_publisher: false, has_parent: false, purge_after: null };
    return membership;
  }

  /** `createMyWorkspace`: a new workspace the caller owns, active at once (the fake keys nothing). */
  private createMyWorkspace(req: RecordedRequest): Response {
    if (this.workspaceCreation === "operator" && !this.me.is_operator) return errorResponse(403, "auth.operator_required");
    const name = ((req.body as { name?: unknown } | undefined)?.name ?? "").toString().trim();
    if (!name || name.length > 200) return errorResponse(422, "request.validation");
    const n = this.memberships.length + 1;
    const membership = `mem_new_${n}`;
    const row: FakeMembership = { membership_id: membership, workspace_name: name, role: "owner", state: "active" };
    this.memberships = [...this.memberships, row];
    this.tenants[membership] = { id: `ten_new_${n}`, name, state: "active", kind: "standard", is_publisher: false, has_parent: false, purge_after: null };
    return json(row, 201);
  }

  /** Password changes received (`changePassword`), so a test can assert what was sent. */
  readonly passwordChanges: { current_password: string; new_password: string; code?: string | null }[] = [];

  /**
   * `changePassword` and `createPasswordResetLink` (M01 section 3). The reset link is returned only
   * on an install with no email, as `createInvitation`'s is; the target must rank below the caller.
   */
  private routePasswords(req: RecordedRequest, path: string): Response | null {
    const call = `${req.method} ${path}`;
    if (call === "POST /v1/me/password") {
      const body = (req.body ?? {}) as { current_password?: string; new_password?: string; code?: string | null };
      this.passwordChanges.push({ current_password: body.current_password ?? "", new_password: body.new_password ?? "", code: body.code });
      const account = this.accounts.get(this.me.email);
      if (!account || body.current_password !== account.password) return errorResponse(400, "auth.current_password_invalid");
      if ((body.new_password ?? "").length < 12) return errorResponse(400, "auth.weak_password");
      if (this.me.two_factor_enrolled && body.code !== FAKE_STEP_UP_CODE) return errorResponse(401, "auth.second_factor_invalid");
      account.password = body.new_password ?? "";
      return new Response(null, { status: 204 });
    }
    const reset = /^\/v1\/members\/([^/]+)\/password-reset-link$/.exec(path);
    if (reset && req.method === "POST") {
      const order = ["viewer", "operator", "builder", "admin", "owner"];
      if (this.me.role !== "admin" && this.me.role !== "owner") return errorResponse(403, "auth.forbidden");
      const target = this.members.find((m) => m.membership_id === reset[1]);
      if (!target) return errorResponse(404, "auth.membership_not_found");
      if (order.indexOf(target.role) >= order.indexOf(this.me.role)) return errorResponse(403, "auth.role_too_high");
      if (this.resetRefused.has(target.membership_id)) return errorResponse(403, "auth.reset_link_not_allowed");
      const token = `rst_${target.membership_id}`;
      this.resetTokens.set(token, target.email);
      const noEmail = this.verificationDelivery === "not_configured";
      return json({ link: noEmail ? `/auth/reset-password#token=${token}` : null, sent: !noEmail });
    }
    return null;
  }

  /** Members whose reset the service refuses (`auth.reset_link_not_allowed`: two-factor, another workspace). */
  readonly resetRefused = new Set<string>();

  private routeInvitations(req: RecordedRequest, path: string): Response | null {
    const call = `${req.method} ${path}`;
    if (call === "GET /v1/operator/workspace-creation") return json({ mode: this.workspaceCreation });
    if (call === "PUT /v1/operator/workspace-creation") {
      const mode = (req.body as { mode?: unknown } | undefined)?.mode;
      if (mode !== "anyone" && mode !== "operator") return errorResponse(422, "request.validation");
      this.workspaceCreation = mode;
      return json({ mode });
    }
    if (call === "GET /v1/operator/sign-up-policy") return json({ signup_mode: this.signInOptions.sign_up, signup_email_domains: this.signUpDomains });
    if (call === "PUT /v1/operator/sign-up-policy") {
      const body = req.body as { signup_mode?: unknown; signup_email_domains?: unknown } | undefined;
      const mode = body?.signup_mode;
      const domains = body?.signup_email_domains;
      if ((mode !== "open" && mode !== "invite_only") || !Array.isArray(domains)) return errorResponse(422, "request.validation");
      if (domains.some((d) => typeof d !== "string" || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d))) return errorResponse(422, "request.validation", {}, { field: "signup_email_domains" });
      this.signInOptions = { ...this.signInOptions, sign_up: mode };
      this.signUpDomains = [...(domains as string[])];
      return json({ signup_mode: mode, signup_email_domains: this.signUpDomains });
    }
    if (call === "POST /v1/invitations/acceptance") {
      const token = (req.body as { token?: string } | undefined)?.token ?? "";
      const row = this.invitationRows.find((r) => r.token === token);
      if (!row || row.state !== "pending") return errorResponse(400, "auth.invitation_invalid");
      if (Date.parse(row.expires_at) <= this.clockAt) return errorResponse(400, "auth.invitation_expired");
      if (row.email.toLowerCase() !== this.me.email.toLowerCase()) return errorResponse(400, "auth.invitation_email_mismatch");
      return json({ membership_id: this.acceptInvitationRow(row) });
    }
    if (path !== "/v1/invitations" && !path.startsWith("/v1/invitations/")) return null;
    const isAdmin = this.me.role === "admin" || this.me.role === "owner";
    if (!isAdmin) return errorResponse(403, "auth.forbidden");
    if (call === "GET /v1/invitations") {
      const state = req.query.get("state");
      const rows = this.invitationRows
        .filter((r) => state === null || r.state === state)
        .map((r) => ({ ...invitationView(r), link: null, ...(r.delivery_error ? { delivery_error: r.delivery_error } : {}) }));
      return pageOf(rows, req, "icur");
    }
    if (call === "POST /v1/invitations") {
      const body = req.body as { email?: string; role?: string; team_ids?: string[] } | undefined;
      const email = (body?.email ?? "").trim();
      const order = ["viewer", "operator", "builder", "admin", "owner"];
      const role = body?.role as (typeof this.invitationRows)[number]["role"];
      if (!email.includes("@") || !order.includes(role)) return errorResponse(422, "request.validation");
      if (order.indexOf(role) > order.indexOf(this.me.role)) return errorResponse(403, "auth.role_too_high");
      if (email.toLowerCase() === this.me.email.toLowerCase()) return errorResponse(409, "auth.already_member");
      const id = `inv_${this.invitationRows.length + 1}`;
      const token = `tok_${id}`;
      const workspace_name = this.tenants[this.me.membership_id]?.name;
      const noEmail = this.verificationDelivery === "not_configured";
      // The operator gets the link and a code on a server with email too.
      const shown = noEmail || this.me.is_operator;
      const code = shown ? `K7P2-${String(this.invitationRows.length + 1).padStart(4, "0")}` : undefined;
      const row = { invitation_id: id, email, role, team_ids: body?.team_ids ?? [], state: "pending" as const, expires_at: new Date(this.clockAt + 7 * 86_400_000).toISOString(), token, workspace_name, code, code_guesses: 0 };
      this.invitationRows.push(row);
      this.invitations.set(token, { email, used: false });
      return json({ ...invitationView(row), link: shown ? `/auth/invitation#token=${token}` : null, code: code ?? null, sent: !noEmail }, 201);
    }
    const one = /^\/v1\/invitations\/([^/]+)$/.exec(path);
    if (one && req.method === "DELETE") {
      const row = this.invitationRows.find((r) => r.invitation_id === one[1]);
      if (!row || row.state !== "pending") return errorResponse(400, "auth.invitation_invalid");
      row.state = "revoked";
      const planted = this.invitations.get(row.token);
      if (planted) planted.used = true;
      return new Response(null, { status: 204 });
    }
    return null;
  }

  // ---- M09 run settings and the operator's run caps ----------------------------------------------

  /**
   * `getRunSettings` / `updateRunSettings` (retention 1–365, refused **400**
   * `run_settings.retention_out_of_range` by the service, not as a schema 422), the two operator
   * caps (1–1,000, `run_settings.cap_out_of_range`; an unknown workspace is `tenant.not_found`), and
   * `listWorkspacesForOperator` for the override's choice of workspace. The operator gate itself is
   * `routeSetup`'s, which every `/v1/operator/` path passes first.
   */
  private routeRunSettings(req: RecordedRequest, path: string): Response | null {
    const call = `${req.method} ${path}`;
    if (call === "GET /v1/settings/runs") return json({ retention_days: this.retentionDays });
    if (call === "GET /v1/settings/web-access") return json({ mode: this.webAccess });
    if (call === "PUT /v1/settings/web-access") {
      // An admin's session only (API keys read it); the service decides by role, as here.
      if (this.me.role !== "admin" && this.me.role !== "owner") return errorResponse(403, "auth.forbidden");
      const mode = (req.body as { mode?: unknown } | undefined)?.mode;
      if (!WEB_ACCESS_MODES.includes(mode as FakeWebAccessMode)) return errorResponse(422, "request.validation", {}, { field: "mode" });
      this.webAccess = mode as FakeWebAccessMode;
      return json({ mode: this.webAccess });
    }
    if (call === "PUT /v1/settings/runs") {
      const days = (req.body as { retention_days?: unknown } | undefined)?.retention_days;
      if (!Number.isInteger(days)) return errorResponse(422, "request.validation", {}, { field: "retention_days" });
      if ((days as number) < 1 || (days as number) > 365) return errorResponse(400, "run_settings.retention_out_of_range");
      this.retentionDays = days as number;
      return json({ retention_days: this.retentionDays });
    }
    if (call === "GET /v1/operator/directory/workspaces") {
      const search = (req.query.get("search") ?? "").trim().toLowerCase();
      const rows = Object.values(this.tenants)
        .filter((t) => !search || t.name.toLowerCase().includes(search))
        .map((t) => {
          const members = this.directoryUsers.filter((u) => u.memberships.some((m) => m.tenant_id === t.id));
          const owners = members.filter((u) => u.memberships.some((m) => m.tenant_id === t.id && m.role === "owner"));
          return { id: directoryId(t.id), name: t.name, kind: t.kind, state: t.state, created_at: "2026-11-01T09:00:00.000Z", member_count: members.length, owners: owners.map((u) => ({ id: u.id, name: u.name, email: u.email })) };
        });
      return pageOf(rows, req, "dwcur");
    }
    if (call === "GET /v1/operator/directory/users") {
      const search = (req.query.get("search") ?? "").trim().toLowerCase();
      const names = new Map(Object.values(this.tenants).map((t) => [t.id, t.name]));
      const rows = this.directoryUsers
        .filter((u) => !search || u.name.toLowerCase().includes(search) || u.email.toLowerCase().includes(search))
        .map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          state: u.state,
          created_at: "2026-11-01T09:00:00.000Z",
          two_factor_enrolled: u.two_factor_enrolled,
          last_sign_in_at: u.last_sign_in_at,
          workspaces: u.memberships.map((m) => ({ workspace_id: directoryId(m.tenant_id), workspace_name: names.get(m.tenant_id) ?? null, role: m.role })),
        }));
      return pageOf(rows, req, "ducur");
    }
    if (call === "GET /v1/operator/workspaces") {
      const state = req.query.get("state");
      const rows: FakeWorkspaceSummary[] = Object.values(this.tenants)
        .filter((t) => state === null || t.state === state)
        .map((t) => ({ id: t.id, name: t.name, kind: t.kind, state: t.state, created_at: "2026-11-01T09:00:00.000Z" }));
      return pageOf(rows, req, "wcur");
    }
    const suspension = /^\/v1\/operator\/workspaces\/([^/]+)\/(suspension|reactivation)$/.exec(path);
    if (suspension && req.method === "POST") return this.setWorkspaceSuspended(suspension[1], suspension[2] === "suspension", req);
    if (call === "PUT /v1/operator/run-cap") {
      const cap = (req.body as { cap?: unknown } | undefined)?.cap;
      if (!Number.isInteger(cap)) return errorResponse(422, "request.validation", {}, { field: "cap" });
      if ((cap as number) < 1 || (cap as number) > 1000) return errorResponse(400, "run_settings.cap_out_of_range");
      this.defaultRunCap = cap as number;
      return json({ cap: this.defaultRunCap });
    }
    const workspace = /^\/v1\/operator\/workspaces\/([^/]+)\/run-cap$/.exec(path);
    if (workspace && req.method === "PUT") {
      const body = req.body as { cap?: unknown } | undefined;
      if (!body || !("cap" in body)) return errorResponse(422, "request.validation", {}, { field: "cap" });
      if (!Object.values(this.tenants).some((t) => t.id === workspace[1])) return errorResponse(404, "tenant.not_found");
      const cap = body.cap;
      if (cap === null) {
        this.workspaceRunCaps.delete(workspace[1]);
        return json({ cap: null });
      }
      if (!Number.isInteger(cap)) return errorResponse(422, "request.validation", {}, { field: "cap" });
      if ((cap as number) < 1 || (cap as number) > 1000) return errorResponse(400, "run_settings.cap_out_of_range");
      this.workspaceRunCaps.set(workspace[1], cap as number);
      return json({ cap });
    }
    return null;
  }

  /** Workspaces suspended by the operator, with the reason given: oaf-api keeps it in the audit log only, as here. */
  readonly suspensionReasons = new Map<string, string | null>();

  /**
   * `suspendWorkspaceAsOperator` and `reactivateWorkspaceAsOperator`, with oaf-api's refusals: the operator's own
   * workspace is `auth.forbidden` (`_not_own_workspace`), an unknown one `tenant.not_found`, and suspending a suspended
   * or deleted one, or reactivating one that is not suspended, `tenant.invalid_state` (A64's definer).
   */
  private setWorkspaceSuspended(id: string, suspend: boolean, req: RecordedRequest): Response {
    const reason = (req.body as { reason?: unknown } | undefined)?.reason;
    // Characters, as pydantic counts them, not UTF-16 units.
    if (suspend && reason !== undefined && reason !== null && (typeof reason !== "string" || [...reason].length > 500))
      return errorResponse(422, "request.validation", {}, { field: "reason" });
    // oaf-api parses the id with `to_uuid(id, "ten")` (`_target`): anything but `ten_` and 32 lowercase hex digits, the
    // directory's plain UUID included, is `tenant.not_found`.
    if (!/^ten_[0-9a-f]{32}$/.test(id)) return errorResponse(404, "tenant.not_found");
    const entry = Object.entries(this.tenants).find(([, t]) => t.id === id);
    if (entry && entry[0] === this.me.membership_id) return errorResponse(403, "auth.forbidden");
    if (!entry) return errorResponse(404, "tenant.not_found");
    const [membership, tenant] = entry;
    if (tenant.state === "deleted" || (suspend ? tenant.state === "suspended" : tenant.state !== "suspended")) return errorResponse(409, "tenant.invalid_state");
    this.tenants = { ...this.tenants, [membership]: { ...tenant, state: suspend ? "suspended" : "active" } };
    if (suspend) this.suspensionReasons.set(id, typeof reason === "string" ? reason : null);
    else this.suspensionReasons.delete(id);
    const summary: FakeWorkspaceSummary = { id, name: tenant.name, kind: tenant.kind, state: suspend ? "suspended" : "active", created_at: "2026-11-01T09:00:00.000Z" };
    return json(summary);
  }

  // ---- M18 files (a run's outputs, and their download links) -----------------------------------

  /**
   * `listFiles` for one owner (both query fields required, 422 otherwise, as FastAPI answers a
   * missing required query) and `createDownloadLink`: 404 `file.not_found`, 409 `file.not_uploaded`
   * for a file that is not `stored`, and otherwise a link on the API's origin that a test can see
   * but that names no real credential.
   */
  private routeFiles(req: RecordedRequest, path: string): Response | null {
    if (req.method === "GET" && path === "/v1/files") {
      const kind = req.query.get("owner_kind");
      const id = req.query.get("owner_id");
      if (!kind || !id) return errorResponse(422, "request.validation", {}, { field: kind ? "owner_id" : "owner_kind" });
      if (kind === "run" && !this.runs.has(id)) return errorResponse(404, "file.owner_not_found");
      const rows = [...this.files.values()].filter((f) => f.owner.kind === kind && f.owner.id === id);
      return pageOf(rows, req, "fcur");
    }
    // `getFile`: the file's metadata.
    const meta = /^\/v1\/files\/([^/]+)$/.exec(path);
    if (meta && req.method === "GET") {
      const file = this.files.get(meta[1]);
      return file ? json(file) : errorResponse(404, "file.not_found");
    }
    // The bytes, through a download link minted below (no bearer needed; the link's fields are checked).
    const bytes = /^\/v1\/files\/([^/]+)\/content$/.exec(path);
    if (bytes && req.method === "GET") {
      const file = this.files.get(bytes[1]);
      if (!file || req.query.get("link") !== `lnk_${file.id}` || !req.query.get("secret") || !req.query.get("sig")) return errorResponse(403, "file.link_invalid");
      return new Response(this.fileBytes.get(file.id) ?? new Uint8Array(file.size), { status: 200, headers: { "content-type": "application/octet-stream", "content-disposition": "attachment" } });
    }
    // `deleteFile`: a tombstone at once (the bytes go after the grace); a file already gone is not found (M18 rule 3).
    if (meta && req.method === "DELETE") {
      const file = this.files.get(meta[1]);
      if (!file || file.state === "tombstoned") return errorResponse(404, "file.not_found");
      file.state = "tombstoned";
      return new Response(null, { status: 204 });
    }
    // `pinFile` / `unpinFile`: kept past the owner's retention, or back to it; `expires_at` stays as it was.
    const pin = /^\/v1\/files\/([^/]+)\/pin$/.exec(path);
    if (pin && (req.method === "POST" || req.method === "DELETE")) {
      const file = this.files.get(pin[1]);
      if (!file || file.state === "tombstoned") return errorResponse(404, "file.not_found");
      file.pinned = req.method === "POST";
      return json({ ...file });
    }
    // `createUploadLink`: a fresh link for a file still pending; 409 once stored, 404 once gone.
    const again = /^\/v1\/files\/([^/]+)\/upload-link$/.exec(path);
    if (again && req.method === "POST") {
      const file = this.files.get(again[1]);
      if (!file || file.state === "tombstoned") return errorResponse(404, "file.not_found");
      if (file.state === "stored") return errorResponse(409, "file.already_uploaded");
      const url = `${this.baseUrl}/v1/files/${file.id}/content?link=lnk_up_${file.id}&secret=fake-secret&sig=fake-sig`;
      return json({ url, expires_at: new Date(Date.now() + 15 * 60_000).toISOString() });
    }
    const link = /^\/v1\/files\/([^/]+)\/download-link$/.exec(path);
    if (link && req.method === "POST") {
      const file = this.files.get(link[1]);
      if (!file) return errorResponse(404, "file.not_found");
      if (file.state !== "stored") return errorResponse(409, "file.not_uploaded");
      const origin = this.downloadOrigin ?? this.baseUrl;
      const url = `${origin}/v1/files/${file.id}/content?link=lnk_${file.id}&secret=fake&sig=fake`;
      return json({ url, expires_at: new Date(Date.now() + 15 * 60_000).toISOString() });
    }
    return null;
  }

  // ---- M09 runs (start, read, and the event batch the timeline is built from) -------------------

  /** The run operations, or `null` when `path` is not one of them. */
  private routeRun(req: RecordedRequest, path: string): Response | null {
    if (req.method === "POST" && path === "/v1/runs") return this.startRun(req);
    if (req.method === "GET" && path === "/v1/runs") return this.listRuns(req);

    const one = /^\/v1\/runs\/([^/]+)$/.exec(path);
    const steps = /^\/v1\/runs\/([^/]+)\/steps$/.exec(path);
    if (steps && req.method === "GET") {
      const state = this.runs.get(steps[1]);
      if (!state) return errorResponse(404, "run.not_found");
      if (this.runStepsFailures > 0) {
        this.runStepsFailures -= 1;
        return errorResponse(503, "service.unavailable");
      }
      // A step is listed once it has started (or been skipped): what the stream has said so far.
      const seen = new Set(state.events.map((e) => (e.payload as { step_id?: unknown }).step_id).filter((v): v is string => typeof v === "string"));
      // A node row is listed with its first item row (its own id is in no event).
      const all = this.runSteps.get(steps[1]) ?? [];
      const listed = new Set(all.filter((r) => seen.has(r.id)).flatMap((r) => [r.id, r.parent_step_id ?? r.id]));
      const rows = all.filter((r) => listed.has(r.id));
      // Every row is checked; a refusal is recorded, so the test or harness reading it fails with this message (review
      // #284 P2-B), and the read fails too.
      const odd = rows.find((r) => !isStep(r));
      const wrong = odd ? [`listRunSteps: this row is not a Step (oaf-api's document, fake.steps.ts): ${JSON.stringify(odd)}`] : checkStepList(rows).map((w) => `listRunSteps: ${w}`);
      if (wrong.length) {
        wrong.forEach(recordShapeFailure);
        throw new Error(wrong.join("\n"));
      }
      return pageOf(rows, req, "scur");
    }
    const events = /^\/v1\/runs\/([^/]+)\/events$/.exec(path);
    const cancel = /^\/v1\/runs\/([^/]+)\/cancel$/.exec(path);
    const id = one?.[1] ?? events?.[1] ?? cancel?.[1];
    if (id === undefined) return null;
    const state = this.runs.get(id);
    if (!state) return errorResponse(404, "run.not_found");
    if (one && req.method === "GET") return json(this.runView(state));
    if (events && req.method === "GET") return this.readRunEvents(state, req);
    if (cancel && req.method === "POST") return this.cancelRun(state, req);
    return null;
  }

  /**
   * `startRun`, with the two refusals a UI can actually provoke: a definition that is not there, and
   * one that is not published. The `Idempotency-Key` is **held to its promise** rather than recorded:
   * the same key answers with the run it already started, so a screen that sends one twice — a
   * double click, a retried request — cannot start two runs. A fake that only recorded the header
   * would let that defect through.
   */
  private startRun(req: RecordedRequest): Response {
    // Optional on the public form: oaf-orchestrator mints one when it is left out (`auto.` + a new id),
    // so a start without one is accepted and simply not deduplicated against a retry.
    const key = req.headers.get("idempotency-key") ?? `auto.${newId()}`;
    // oaf-orchestrator's `StartRunBody.parent_link`: `awaited` without `parent_run_id` is refused,
    // checked with the body before the key is looked up, so a retry cannot hide it.
    const raw = req.body as { awaited?: unknown; parent_run_id?: unknown } | undefined;
    if (raw && raw.awaited !== undefined && (raw.parent_run_id === undefined || raw.parent_run_id === null)) {
      return errorResponse(400, "request.validation", {}, { field: "awaited" });
    }
    const already = this.runsByIdempotencyKey.get(key);
    if (already) return json(this.runView(this.runs.get(already)!), 202);
    const body = req.body as { definition?: PendingSchemas["DefinitionRef"]; input?: Record<string, unknown>; thread_key?: string | null } | undefined;
    const definition = body?.definition;
    if (!definition) return errorResponse(422, "request.validation", {}, { field: "definition" });
    const threadKey = body?.thread_key ?? null;
    // The key's pattern is checked with the rest of the request, before anything is looked up (M09
    // *Slices 3 and 4 additions*, step 1).
    if (threadKey !== null && !THREAD_KEY.test(threadKey)) return errorResponse(400, "thread.key_invalid");
    if (definition.kind === "workflow") {
      // M09: a person starts a published workflow with `workflow.edit` on it; the version is the one
      // asked for, and it must be the live one.
      const row = this.workflows.row(definition.id);
      if (!row || !this.may("workflow.edit")) return errorResponse(404, "run.definition_not_found");
      if (row.state !== "published" || row.published_version !== definition.version) return errorResponse(409, "run.definition_not_published");
      const runId = this.startWorkflowRun(definition, body?.input ?? {});
      this.runsByIdempotencyKey.set(key, runId);
      return json(this.runView(this.runs.get(runId)!), 202);
    }
    const agent = this.agents.find((a) => a.id === definition.id);
    if (!agent) return errorResponse(404, "run.definition_not_found");
    // An agent run may leave the version out: it is the live one at queue time (P3S-17).
    if (definition.kind === "agent" && (definition.version === undefined || definition.version === null) && agent.state === "published")
      definition.version = agent.current_version;
    if (agent.state !== "published" || agent.current_version !== definition.version)
      return errorResponse(409, "run.definition_not_published");
    // M09 #601: the agent's declared defaults fill every absent top-level key before the check, and
    // the run keeps the filled input (the kernel's `apply_input_defaults`).
    const sent = body?.input ?? {};
    const input = definition.kind === "agent" ? withInputDefaults(agent.input_schema, sent) : sent;
    // M09 #593: an agent run's input meets the version's `input_schema` (the fake keeps one copy of
    // an agent, so the draft's stands in), and `message` is a string whatever the schema says. Only
    // the checks a form can miss are modelled: a missing required key and a non-string message.
    if (definition.kind === "agent") {
      const errors: { path: string; reason: string }[] = [];
      if (input.message !== undefined && typeof input.message !== "string") errors.push({ path: "/message", reason: "must be a string" });
      const required = Array.isArray(agent.input_schema?.required) ? (agent.input_schema.required as unknown[]) : [];
      for (const name of required) if (typeof name === "string" && !(name in input)) errors.push({ path: "", reason: `'${name}' is a required property` });
      if (errors.length > 0) return errorResponse(400, "request.validation", {}, { field: "input", errors });
    }
    if (threadKey === null) {
      const state = this.newRun(definition, input, this.runOutcome);
      this.runsByIdempotencyKey.set(key, state.run.id);
      return json(this.runView(state), 202);
    }
    // The memory check is on the version being run. The fake keeps one copy of an agent, so the
    // draft's setting stands in for the frozen one.
    if (agent.memory?.conversation !== true) return errorResponse(409, "agent.memory_off");
    const thread = this.openThread(agent.id, threadKey);
    // One run at a time per thread: any run on it that has not ended refuses the next one.
    const inFlight = [...this.runs.values()].some((s) => s.run.thread_id === thread.id && !isRunOver(this.runView(s)));
    if (inFlight) return errorResponse(409, "thread.busy");
    const question = typeof input.message === "string" ? input.message : JSON.stringify(input);
    const answer = this.threadAnswer(question, this.threadMessages.get(thread.id) ?? []);
    const state = this.newRun(definition, input, this.runOutcome, { id: thread.id, answer });
    this.runsByIdempotencyKey.set(key, state.run.id);
    return json(this.runView(state), 202);
  }

  /**
   * `listRuns`, newest first, with the filters a screen in this repository sends (`agent_id`,
   * `status`) and the rest of M09's query held to the same equality. A run of another kind never
   * matches `agent_id`. `definition_kind` matches `definition.kind`, and `started_by` an actor id.
   */
  private listRuns(req: RecordedRequest): Response {
    const agentId = req.query.get("agent_id");
    const workflowId = req.query.get("workflow_id");
    const parent = req.query.get("parent_run_id");
    const status = req.query.get("status");
    const after = req.query.get("started_after");
    const definitionKind = req.query.get("definition_kind");
    const startedBy = req.query.get("started_by");
    if (definitionKind !== null && !["agent", "workflow", "assistant"].includes(definitionKind)) return errorResponse(422, "request.validation", {}, { field: "definition_kind" });
    if (startedBy === "") return errorResponse(422, "request.validation", {}, { field: "started_by" });
    if (after !== null && Number.isNaN(Date.parse(after))) return errorResponse(422, "request.validation", {}, { field: "started_after" });
    if (status !== null && !(RUN_STATUSES as readonly string[]).includes(status)) return errorResponse(422, "request.validation", {}, { field: "status" });
    const rows = [...this.runs.values()]
      .map((s) => this.runView(s))
      .filter((r) => (agentId === null || (r.definition.kind === "agent" && r.definition.id === agentId)) && (status === null || r.status === status))
      .filter((r) => after === null || (r.started_at !== null && Date.parse(r.started_at) > Date.parse(after)))
      .filter((r) => parent === null || r.parent_run_id === parent)
      .filter((r) => workflowId === null || (r.definition.kind === "workflow" && r.definition.id === workflowId))
      .filter((r) => definitionKind === null || r.definition.kind === definitionKind)
      .filter((r) => startedBy === null || r.started_by.id === startedBy)
      .sort((a, b) => (b.started_at ?? "").localeCompare(a.started_at ?? "") || b.id.localeCompare(a.id))
      .map((r) => ({
        id: r.id,
        kind: r.kind,
        definition: r.definition,
        status: r.status,
        trigger_id: null,
        parent_run_id: r.parent_run_id,
        test: r.test,
        started_at: r.started_at,
        ended_at: r.ended_at,
        started_by: r.started_by,
      }));
    return pageOf(rows, req, "rcur");
  }

  /**
   * `cancelRun`: a run that has not ended stops where it is, with `run.run.cancelled` as its last
   * event (carrying the reason when one was given); one that has ended is **409**
   * `run.not_cancellable` (M09 section 3). The rest of its script never happens, whatever
   * `holdRuns` says, because a cancelled run does not wait for a reader to move it on.
   */
  private cancelRun(state: FakeRunState, req: RecordedRequest): Response {
    if (isRunOver(this.runView(state))) return errorResponse(409, "run.not_cancellable");
    const reason = (req.body as { reason?: unknown } | undefined)?.reason;
    const payload = typeof reason === "string" && reason !== "" ? { reason } : {};
    state.script = [...state.script.slice(0, state.position), { status: "cancelled", events: [{ type: "run.run.cancelled", payload }] }];
    this.advanceRun(state, state.script.length);
    return json(this.runView(state));
  }

  /**
   * A succeeded run's output, as M09 keeps it: the `answer` and `data` of the last
   * `run.output.produced` the run reported (S15 stores `data.pull_request` there).
   */
  private outputOf(state: FakeRunState): Record<string, unknown> {
    const produced = state.script.flatMap((step) => step.events).filter((e) => e.type === "run.output.produced").at(-1);
    if (!produced) return { answer: FAKE_RUN_ANSWER };
    const { answer, data } = produced.payload;
    return data === undefined ? { answer } : { answer, data };
  }

  /** The run as it stands at the step last answered: its status, and its output once it has ended. */
  private runView(state: FakeRunState): FakeRun {
    const step = state.position > 0 ? state.script[state.position - 1] : undefined;
    const status = step?.status ?? "queued";
    // Which statuses have ended is M09's rule and lives in one place, not in a second list here.
    const ended = isRunOver({ status });
    const failure = step?.events.find((e) => e.type === "run.run.failed");
    return {
      ...state.run,
      status,
      // A failure's reason, or one the run was planted with (an assistant run's idle `paused`).
      status_reason: (failure?.payload.reason as string | undefined) ?? state.run.status_reason ?? null,
      output: status === "succeeded" && !state.run.summary_only ? this.outputOf(state) : null,
      ended_at: ended ? new Date().toISOString() : null,
    };
  }

  /**
   * `listRunEvents`: one step further than the caller already is, then up to `limit` events after its cursor.
   *
   * **How far the run has got is decided by the cursor the caller presents, not by how many times
   * this fake has been asked.** The difference is load-bearing. Under `StrictMode` a screen's effect
   * is mounted, dropped and mounted again, so the first poll's answer is thrown away — and a fake
   * that advanced per call would spend the run's `queued` state on a reader that no longer existed,
   * leaving the first state no test and no person could ever see. Deriving it from the cursor makes a
   * discarded poll cost nothing, which is also how a real service behaves.
   */
  private readRunEvents(state: FakeRunState, req: RecordedRequest): Response {
    const after = req.query.get("after");
    const raw = req.query.get("limit");
    const limit = raw === null ? RUN_EVENTS_DEFAULT_LIMIT : Number(raw);
    if (raw !== null && !/^-?\d+$/.test(raw)) return errorResponse(422, "request.validation", {}, { errors: [{ loc: ["query", "limit"], type: "int_parsing" }] });
    if (limit < 1 || limit > RUN_EVENTS_MAX_LIMIT)
      return errorResponse(422, "request.validation", {}, { errors: [{ loc: ["query", "limit"], type: limit < 1 ? "greater_than_equal" : "less_than_equal" }] });
    if (after !== null && !/^[0-9]{1,19}\.[0-9]{1,19}$/.test(after)) return errorResponse(400, "run.event_cursor_invalid");
    // A cursor from another epoch names an event of a stream that was rebuilt: the caller is told to
    // drop what it holds and is answered from the start (ADR 0015 rule 7).
    const [epoch, seq] = after ? after.split(".").map(Number) : [state.epoch, 0];
    const reset = epoch !== state.epoch;
    const from = reset ? 0 : seq;
    if (!this.holdRuns) this.advanceRun(state, this.stepsBehind(state, from) + 1);
    // At most `limit` events, oldest first, 50 when not asked: the service's page (oaf-orchestrator `list_run_events`,
    // oaf-kernel `DEFAULT_LIMIT` and `MAX_LIMIT`), which says nothing of a next page (review #286 P2).
    const items = state.events.filter((e) => e.seq > from).slice(0, limit);
    // The run.step.* events in the contract's shape, checked as the rows are (review #284 P2-A, P2-B).
    const odd = items.find((e) => !isStepEvent(JSON.parse(JSON.stringify(e))));
    if (odd) {
      const message = `readRunEvents: this event is not in M09's shape (fake.steps.ts isStepEvent): ${JSON.stringify(odd)}`;
      recordShapeFailure(message);
      throw new Error(message);
    }
    // And around each agent step, the child's events and the run's own wait, over the stream so far (review #286 P2).
    const stream = JSON.parse(JSON.stringify(state.events)) as { type: string; payload: Record<string, unknown> }[];
    const waits = checkAgentWaits(stream, this.runView(state).status, this.agentNodesOf(state));
    if (waits.length) {
      const message = `readRunEvents: this run's agent steps are not sent as the service sends them (fake.steps.ts checkAgentWaits): ${waits.join("; ")}`;
      recordShapeFailure(message);
      throw new Error(message);
    }
    return json({ items, reset });
  }

  /** The nodes of a workflow run's graph that run an agent (`agent.*` kinds), for `checkAgentWaits`. */
  private agentNodesOf(state: FakeRunState): Set<string> {
    const definition = state.run.definition;
    if (definition.kind !== "workflow" || !definition.id) return new Set();
    const frozen = this.workflows.versions.get(definition.id)?.find((v) => v.version === definition.version)?.frozen;
    const nodes = frozen?.nodes ?? this.workflows.row(definition.id)?.graph.nodes ?? [];
    return new Set(nodes.filter((n) => n.kind.slug.startsWith("agent.")).map((n) => n.id));
  }

  /** How many whole steps of the script a caller holding this cursor has already been given. */
  private stepsBehind(state: FakeRunState, seq: number): number {
    let covered = 0;
    let cumulative = 0;
    for (const step of state.script) {
      cumulative += step.events.length;
      if (cumulative > seq) break;
      covered += 1;
    }
    return covered;
  }

  /** Makes the run's first `through` steps have happened, writing their events into the stream. */
  private advanceRun(state: FakeRunState, through: number): void {
    while (state.position < Math.min(through, state.script.length)) {
      for (const event of state.script[state.position].events) {
        this.runEventSeq += 1;
        state.events.push({
          id: `evt_${this.runEventSeq}`,
          run_id: state.run.id,
          seq: state.events.length + 1,
          epoch: state.epoch,
          type: event.type,
          time: new Date().toISOString(),
          actor: { kind: "system", id: "m09" },
          tenant_id: null,
          scope: "tenant",
          payload: event.payload,
          schema_version: 1,
        });
      }
      state.position += 1;
    }
    this.appendTurnsOnSuccess(state);
  }

  /**
   * M09's append after success: a run with a thread that has **succeeded** writes its question and
   * its answer, once, as the next two `seq` numbers. A failed or cancelled run never appends.
   */
  private appendTurnsOnSuccess(state: FakeRunState): void {
    const threadId = state.run.thread_id;
    if (!threadId || state.appended || this.runView(state).status !== "succeeded") return;
    state.appended = true;
    const rows = this.threadMessages.get(threadId) ?? [];
    const input = state.run.input ?? {};
    const question = typeof input.message === "string" ? input.message : JSON.stringify(input);
    // As the engine stores the turn: the message, then the input's other keys as JSON after a blank line.
    const { message, ...others } = input;
    const stored = typeof message === "string" && Object.keys(others).length > 0 ? `${message}\n\n${JSON.stringify(others)}` : question;
    const answer = this.outputOf(state).answer;
    const text = typeof answer === "string" ? answer : JSON.stringify(this.outputOf(state));
    const at = this.clock();
    rows.push({ seq: rows.length + 1, role: "user", text: stored, parts: [{ type: "text", text: stored }], run_id: state.run.id, created_at: at });
    this.threadToolCalls(question).forEach((call, i) => {
      const id = `call_${state.run.id}_${i}`;
      rows.push({ seq: rows.length + 1, role: "assistant", text: "", parts: [{ type: "tool_call", id, name: call.name, arguments: call.arguments }], run_id: state.run.id, created_at: at });
      rows.push({ seq: rows.length + 1, role: "tool", text: "", parts: [{ type: "tool_result", tool_call_id: id, content: call.result, is_error: call.isError ?? false }], run_id: state.run.id, created_at: at });
    });
    rows.push({ seq: rows.length + 1, role: "assistant", text, parts: [{ type: "text", text }], run_id: state.run.id, created_at: at });
    this.threadMessages.set(threadId, rows);
  }

  // ---- M04 catalogue and defaults ---------------------------------------------------------------

  /**
   * The workspace's catalogue as `listModels` answers it: the models of every provider whose last
   * key test passed (`model-1` … `model-<modelsFound>`, the names a key test reports), each with
   * tool calling unless its name is in `modelsWithoutTools` or its provider in `providersWithoutTools`;
   * a name in `embeddingModels` is an embedding model instead.
   */
  private catalogue(): FakeModel[] {
    return this.providers
      .filter((p) => p.status === "ok")
      .flatMap((p) =>
        this.listedModelNames().map((name) => {
          const embeddings = this.embeddingModels.has(name);
          return { model_name: name, provider_id: p.id, capabilities: { tools: !embeddings && !this.modelsWithoutTools.has(name) && !this.providersWithoutTools.has(p.id), embeddings, images: false, long_context: false, structured_output_native: false, reasoning_modes: [] } };
        }),
      );
  }

  private inCatalogue(ref: { provider_id: string; model_name: string }): FakeModel | undefined {
    return this.catalogue().find((m) => m.provider_id === ref.provider_id && m.model_name === ref.model_name);
  }

  /** `listModels`, `getModelDefaults` and `setModelDefaults`, or `null` for any other path. */
  private routeCatalogue(req: RecordedRequest, path: string): Response | null {
    if (path !== "/v1/models" && path !== "/v1/model-defaults") return null;
    const actions = new Set(ROLE_ACTIONS[this.me.role]);
    if (req.method === "GET") {
      if (!actions.has("provider.read")) return errorResponse(403, "auth.forbidden");
      if (path === "/v1/model-defaults") return json(this.modelDefaults);
      const capability = req.query.get("capability");
      const items = this.catalogue().filter((m) => (capability !== "tools" || m.capabilities?.tools) && (capability !== "embeddings" || m.capabilities?.embeddings));
      return json({ items, next_cursor: null });
    }
    if (req.method === "PUT" && path === "/v1/model-defaults") {
      if (!actions.has("provider.manage")) return errorResponse(403, "auth.forbidden");
      const body = req.body as Schemas["ModelDefaultsUpdate"];
      if (!Array.isArray(body.fallback_order)) return errorResponse(422, "request.validation");
      const assistant = body.assistant_model ?? null;
      if (assistant) {
        const model = this.inCatalogue(assistant);
        if (!model) return errorResponse(404, "model.not_found");
        // M04 refuses an assistant default that cannot call tools (M15 rule 2 depends on it).
        if (!model.capabilities?.tools) return errorResponse(400, "model.capability_missing");
      }
      // The first three are replaced in one write; `embedding_model` only when the body names it.
      this.modelDefaults = {
        assistant_model: assistant,
        new_agent_model: body.new_agent_model ?? null,
        fallback_order: body.fallback_order,
        embedding_model: "embedding_model" in body ? (body.embedding_model ?? null) : this.modelDefaults.embedding_model,
      };
      return json(this.modelDefaults);
    }
    return null;
  }

  // ---- M15 meta assistant -----------------------------------------------------------------------

  /** `getAssistantStatus`, decided as the service decides it (oaf-api#484 rulings 1). */
  assistantStatus(): FakeAssistantStatus {
    const model = this.modelDefaults.assistant_model;
    if (this.providers.length === 0 || !model) return { state: "needs_provider" };
    if (!this.inCatalogue(model)?.capabilities?.tools) return { state: "model_cannot_use_tools", model };
    return { state: "ready", model };
  }

  /** The onboarding profile of `userId`, created empty on first read as the service does. */
  onboardingProfile(userId = this.me.user_id): FakeOnboardingProfile {
    let profile = this.onboardingProfiles.get(userId);
    if (!profile) {
      profile = { user_id: userId, user_type: null, technical_level: null, goals: null, completed: false, skipped: false, questions_asked: 0, suggestion: null };
      this.onboardingProfiles.set(userId, profile);
    }
    return profile;
  }

  /** Puts the install where the assistant is ready: one provider that passed, a capable default. */
  makeAssistantReady(): void {
    const provider = this.providers.find((p) => p.status === "ok") ?? this.addProvider({ kind: "anthropic", name: "Anthropic", status: "ok" });
    this.modelDefaults = { ...this.modelDefaults, assistant_model: { provider_id: provider.id, model_name: "model-1" } };
  }

  /** A conversation as if `userId` had started it, with its turns, for a test of somebody else's. */
  plantConversation(opts: { userId?: string; mode?: FakeConversation["mode"]; turns?: [FakeTurn["message"]["role"], string | FakeTurn["message"]["parts"]][]; state?: FakeConversation["state"] } = {}): FakeConversation {
    const conversation = this.newConversation(opts.userId ?? this.me.user_id, opts.mode ?? "build_agent", null);
    conversation.state = opts.state ?? "open";
    for (const [role, said] of opts.turns ?? []) this.appendTurn(conversation, { role, parts: typeof said === "string" ? [{ type: "text", text: said }] : said });
    return conversation;
  }

  /** The assistant's run writes `text` into a conversation, as if it had answered behind the screen. */
  assistantSays(conversationId: string, text: string): void {
    const conversation = this.assistantConversations.find((c) => c.id === conversationId);
    if (!conversation) throw new Error(`no conversation ${conversationId}`);
    this.appendTurn(conversation, { role: "assistant", parts: [{ type: "text", text }] });
  }

  /**
   * M9 approves an assistant run's request at creation, as the workspace's *Act without asking* or a
   * build's own rule does (OpenAgenticFramework#572, #591): the action is stored approved by
   * `setting`, the run's `run.pending_action.approved` event names the rule as `approval`, and the
   * approval is queued as the run's next input, stored as a user turn. Returns the action's id.
   */
  approvedBySetting(conversationId: string, approval: string, subject: string): string {
    const conversation = this.assistantConversations.find((c) => c.id === conversationId);
    if (!conversation) throw new Error(`no conversation ${conversationId}`);
    const id = this.plantPendingAction({
      kind: "assistant_change",
      run_id: conversation.run_id,
      subject,
      status: "approved",
      // The pinned document predates `setting` (it is served since OpenAgenticFramework#572).
      answered_by_kind: "setting" as unknown as FakePendingAction["answered_by_kind"],
      answered_by: { kind: "user", id: this.me.user_id },
      answered_at: this.clock(),
    });
    if (this.runs.has(conversation.run_id)) this.runEmits(conversation.run_id, "run.pending_action.approved", { pending_action_id: id, kind: "assistant_change", run_id: conversation.run_id, approval });
    this.appendTurn(conversation, { role: "user", parts: [{ type: "text", text: JSON.stringify({ approved_action_id: id }) }] });
    return id;
  }

  /** A run writes one event into its stream, as M09 does behind the screen (`run.pending_action.created`, …). */
  runEmits(runId: string, type: string, payload: Record<string, unknown> = {}): void {
    const state = this.runs.get(runId);
    if (!state) throw new Error(`no run ${runId}`);
    state.script = [...state.script.slice(0, state.position), { status: state.run.status as FakeRunStatus, events: [{ type, payload }] }];
    this.advanceRun(state, Infinity);
  }

  /**
   * The conversation's run fails with `reason` and the service's run-end job closes the conversation
   * (`run_ended`, oaf-api#599). The failed run is readable, so a screen can say why it stopped.
   */
  assistantRunFails(conversationId: string, reason: string, engineMessage?: string): void {
    const conversation = this.assistantConversations.find((c) => c.id === conversationId);
    if (!conversation) throw new Error(`no conversation ${conversationId}`);
    const state = this.newRun({ kind: "assistant", id: conversation.id, version: null } as PendingSchemas["DefinitionRef"], {}, "failed");
    const engine = engineMessage === undefined ? [] : [{ type: "run.engine.failed", payload: { code: reason, message: engineMessage } }];
    state.script = [{ status: "failed", events: [...engine, { type: "run.run.failed", payload: { reason } }] }];
    this.advanceRun(state, Infinity);
    conversation.run_id = state.run.id;
    conversation.state = "closed";
  }

  /**
   * An open conversation whose long-lived assistant run sits in `waiting`, shaped as M9 stores it
   * (oaf-api's `OrchestratorAssistantRuns.start`): `definition` names the platform's one assistant
   * definition (`kind: "assistant", id: "assistant"`), never the conversation, and the input carries the
   * mode and target only. So the conversation is found by its `run_id`, as the run page has to.
   * `paused` is the idle pause (`status_reason: "paused"`); `action` also plants an open pending action
   * the run waits on, as an assistant change awaiting a person does.
   */
  plantAssistantRun(
    opts: { mode?: FakeConversation["mode"]; targetId?: string | null; paused?: boolean; userId?: string; action?: Partial<FakePendingAction> } = {},
  ): { runId: string; conversationId: string; actionId: string | null } {
    const mode = opts.mode ?? "build_agent";
    const conversation = this.newConversation(opts.userId ?? this.me.user_id, mode, opts.targetId ?? null);
    const state = this.newRun({ kind: "assistant", id: "assistant", version: 1 } as PendingSchemas["DefinitionRef"], { mode, target_id: opts.targetId ?? null }, "succeeded");
    state.run.long_lived = true;
    state.run.started_by = { kind: "user", id: conversation.user_id };
    state.run.status_reason = opts.paused ? "paused" : null;
    state.script = [
      { status: "running", events: [{ type: "run.run.started", payload: {} }] },
      { status: "waiting", events: [] },
    ];
    this.advanceRun(state, Infinity);
    conversation.run_id = state.run.id;
    const actionId = opts.action ? this.plantPendingAction({ kind: "assistant_change", run_id: state.run.id, created_by_run: state.run.id, ...opts.action }) : null;
    return { runId: state.run.id, conversationId: conversation.id, actionId };
  }

  turnsOf(conversationId: string): FakeTurn[] {
    return this.assistantTurns.get(conversationId) ?? [];
  }

  /** `listAssistantBuilds`' row for one open build: its never-published draft, or that it waits on the person. */
  private buildInProgress(conversation: FakeConversation): Schemas["AssistantBuild"] | null {
    // The service's `_OWN_CREATES`: only the create of the kind the mode builds; another kind's is no draft of it.
    const own = conversation.mode === "build_agent" ? "createAgent" : "createWorkflow";
    // Oldest first, as the service orders a build's creates, so a tie on `updated_at` keeps the earliest made.
    const created = [...this.agentAssistant.list({ conversationId: conversation.id, targetId: null }), ...this.workflowAssistant.list({ conversationId: conversation.id, targetId: null })]
      .filter((c) => c.operation_id === own)
      .reverse();
    // The service's `_draft_of`: of what the build made and did not undo, the never-published drafts, the one touched last.
    const drafts: NonNullable<Schemas["AssistantBuild"]["draft"]>[] = [];
    for (const c of created) {
      if (c.state === "undone") continue;
      const row = own === "createAgent" ? this.agents.find((a) => a.id === c.target_id) : this.workflows.rows.find((w) => w.id === c.target_id);
      if (row && !row.first_published_at) drafts.push({ kind: own === "createAgent" ? "agent" : "workflow", id: row.id, name: row.name, updated_at: row.updated_at });
    }
    if (created.length > 0) {
      const draft = drafts.reduce<(typeof drafts)[number] | null>((latest, d) => (latest && Date.parse(latest.updated_at) >= Date.parse(d.updated_at) ? latest : d), null);
      return draft ? { conversation, draft, waiting: false } : null;
    }
    const last = this.turnsOf(conversation.id).at(-1)?.message;
    const asks = last?.role === "assistant" && !last.parts.some((p) => p.type === "tool_call") && /\?\s*$/.test(last.parts.map((p) => (p.type === "text" ? p.text : "")).join(""));
    const card = this.pendingActions.some((a) => a.status === "open" && a.run_id === conversation.run_id);
    return asks || card ? { conversation, draft: null, waiting: true } : null;
  }

  private newConversation(userId: string, mode: FakeConversation["mode"], targetId: string | null): FakeConversation {
    const n = ++this.conversationSeq;
    const conversation: FakeConversation = {
      id: `asc_${String(n).padStart(32, "0")}`,
      user_id: userId,
      mode,
      target_id: targetId,
      run_id: `run_asst_${n}`,
      build_without_asking: false,
      state: "open",
      created_at: this.clock(),
    };
    this.assistantConversations.push(conversation);
    this.assistantTurns.set(conversation.id, []);
    return conversation;
  }

  private appendTurn(conversation: FakeConversation, message: FakeTurn["message"]): void {
    const rows = this.assistantTurns.get(conversation.id)!;
    rows.push({ id: `atn_${String(++this.turnSeq).padStart(32, "0")}`, conversation_id: conversation.id, seq: rows.length + 1, run_id: conversation.run_id, message, created_at: this.clock() });
  }

  /**
   * The onboarding tool's `onboarding.ask`: counts one question and refuses a sixth, writing
   * nothing (M15 rule 3). After the fifth answer the fake assistant saves the profile and completes
   * it, reading the technical level from what the person said, as the onboarding tool would.
   */
  private onboardingTurn(conversation: FakeConversation): void {
    const profile = this.onboardingProfile(conversation.user_id);
    if (profile.questions_asked >= 5) {
      const answers = this.turnsOf(conversation.id).filter((t) => t.message.role === "user").map((t) => textOf(t.message)).join(" ");
      const technical = /\b(developer|engineer|technical|json)\b/i.test(answers) ? "technical" : "non-technical";
      const said = this.turnsOf(conversation.id).filter((t) => t.message.role === "user").map((t) => textOf(t.message));
      const suggestion = this.onboardingSuggests ? fakeSuggestion(said) : null;
      if (this.onboardingSaveAfterReads === 0) {
        profile.technical_level = technical;
        profile.completed = true;
        profile.suggestion = suggestion;
      } else this.pendingProfileSave = { userId: conversation.user_id, readsLeft: this.onboardingSaveAfterReads, technical, suggestion };
      // A model that ignores the refused sixth `onboarding.ask` writes the question anyway.
      const text = this.assistantIgnoresQuestionLimit ? (this.onboardingQuestions[profile.questions_asked] ?? "One more question?") : "Thanks, that's all I needed.";
      this.appendTurn(conversation, { role: "assistant", parts: [{ type: "text", text }] });
      return;
    }
    profile.questions_asked += 1;
    this.appendTurn(conversation, {
      role: "assistant",
      parts: [
        { type: "tool_call", id: `call_${this.turnSeq + 1}`, name: "onboarding.ask", arguments: { n: profile.questions_asked } },
        { type: "text", text: this.onboardingQuestions[profile.questions_asked - 1] ?? "Tell me more?" },
      ],
    });
  }

  /**
   * An `explain` conversation's turn (oaf-ui#21): the assistant reads its target (`runs.get` or
   * `agents.get`) and says what it found. It writes nothing.
   */
  private explainTurn(conversation: FakeConversation): void {
    const id = conversation.target_id ?? "";
    const callId = `call_${this.turnSeq + 1}`;
    const state = this.runs.get(id);
    if (state) {
      const run = this.runView(state);
      this.appendTurn(conversation, { role: "assistant", parts: [{ type: "tool_call", id: callId, name: "runs.get", arguments: { run_id: id } }] });
      this.appendTurn(conversation, { role: "tool", parts: [{ type: "tool_result", tool_call_id: callId, content: JSON.stringify({ status: run.status }), is_error: false }] });
      const why = run.status === "failed" ? `It failed because the AI provider could not be reached (${FAKE_RUN_FAILURE_CODE}). Check the provider's key and address on the connections screen, then run it again.` : `It ended as ${run.status}.`;
      this.appendTurn(conversation, { role: "assistant", parts: [{ type: "text", text: `I read this run. ${why}` }] });
      return;
    }
    const agent = this.agents.find((a) => a.id === id);
    this.appendTurn(conversation, { role: "assistant", parts: [{ type: "tool_call", id: callId, name: "agents.get", arguments: { agent_id: id } }] });
    this.appendTurn(conversation, { role: "tool", parts: [{ type: "tool_result", tool_call_id: callId, content: JSON.stringify({ found: agent !== undefined }), is_error: false }] });
    this.appendTurn(conversation, {
      role: "assistant",
      parts: [
        {
          type: "text",
          text: !agent ? "I can't find that agent." : (this.explainAnswer?.(agent) ?? `${agent.name} is a ${agent.state} agent. Its instructions are: ${agent.prompt || "none yet"}.`),
        },
      ],
    });
  }

  /** The conversation `id` if the caller may read it: its owner, or an admin (M15 section 3). */
  private readableConversation(id: string): FakeConversation | null {
    const found = this.assistantConversations.find((c) => c.id === id);
    if (!found) return null;
    return found.user_id === this.me.user_id || this.isAdmin() ? found : null;
  }

  /** The M15 operations oaf-api#484 serves, or `null` when `path` is not one of them. */
  private routeAssistant(req: RecordedRequest, path: string): Response | null {
    if (!path.startsWith("/v1/assistant/")) return null;
    const actions = new Set(ROLE_ACTIONS[this.me.role]);
    const need = (action: string) => (actions.has(action) ? null : errorResponse(403, "auth.forbidden"));
    if (req.method === "GET" && path === "/v1/assistant/status") return need("assistant.read") ?? json(this.assistantStatus());
    if (path === "/v1/assistant/settings") {
      if (req.method === "GET") return need("assistant.read") ?? json(this.readAssistantSettings());
      if (req.method === "PUT") {
        const refused = need("assistant.settings.manage");
        if (refused) return refused;
        const on = (req.body as { act_without_asking?: unknown }).act_without_asking;
        if (typeof on !== "boolean") return errorResponse(422, "request.validation");
        // A write of the same value is answered unchanged and records nothing (M15 section 3), so
        // a `true` while it is on does not extend its 24 hours.
        if (on !== this.readAssistantSettings().act_without_asking) {
          const at = this.clock();
          this.assistantSettings = { act_without_asking: on, changed_by: this.me.user_id, changed_at: at, ends_at: on ? new Date(Date.parse(at) + FakeApi.ACT_WITHOUT_ASKING_LIFETIME_MS).toISOString() : null };
        }
        return json(this.readAssistantSettings());
      }
    }
    if (path === "/v1/assistant/profile") {
      if (req.method === "GET") {
        const refused = need("assistant.read");
        if (refused) return refused;
        const save = this.pendingProfileSave;
        if (save && save.userId === this.me.user_id && save.readsLeft !== null && save.readsLeft-- <= 0) {
          const profile = this.onboardingProfile();
          profile.technical_level = save.technical;
          profile.completed = true;
          profile.suggestion = save.suggestion;
          this.pendingProfileSave = null;
        }
        return json(this.onboardingProfile());
      }
      if (req.method === "PUT") {
        const refused = need("assistant.profile");
        if (refused) return refused;
        const body = req.body as Schemas["OnboardingProfileIn"];
        const profile = this.onboardingProfile();
        // The suggestion in M15's order (OpenAgenticFramework#569): a counted question may not carry
        // one; a skip clears it; the save that completes the wizard sets it, null when absent; a
        // save of it alone sets it and completes nothing.
        const sentSuggestion = "suggestion" in body;
        if (body.question_asked && sentSuggestion) return errorResponse(422, "request.validation");
        if (body.question_asked) {
          if (profile.questions_asked >= 5) return errorResponse(409, "assistant.onboarding_question_limit");
          profile.questions_asked += 1;
        }
        const answered = body.user_type != null || body.technical_level != null || body.goals != null;
        if (body.user_type != null) profile.user_type = body.user_type;
        if (body.technical_level != null) profile.technical_level = body.technical_level;
        if (body.goals != null) profile.goals = body.goals;
        if (body.skipped != null) profile.skipped = body.skipped;
        if (body.skipped === true) profile.suggestion = null;
        else if (!body.question_asked && (answered || sentSuggestion)) profile.suggestion = body.suggestion ?? null;
        return json(profile);
      }
      return null;
    }
    const switchMatch = /^\/v1\/assistant\/conversations\/([^/]+)\/settings$/.exec(path);
    if (switchMatch && req.method === "PUT") {
      // updateAssistantConversationSettings (OpenAgenticFramework#591): the conversation's own
      // user, builder+, a build mode only; a write of the same value records nothing.
      const conversation = this.assistantConversations.find((c) => c.id === switchMatch[1]);
      if (!conversation) return errorResponse(404, "assistant.conversation_not_found");
      if (conversation.user_id !== this.me.user_id) return this.isAdmin() ? errorResponse(403, "auth.forbidden") : errorResponse(404, "assistant.conversation_not_found");
      const refused = need("assistant.build_settings");
      if (refused) return refused;
      if (conversation.state !== "open") return errorResponse(409, "assistant.conversation_closed");
      // A change conversation admits it too (OpenAgenticFramework#634); turning it on there needs
      // the target's publish action.
      const publish = conversation.mode === "change_agent" ? "agent.publish" : conversation.mode === "change_workflow" ? "workflow.publish" : null;
      if (conversation.mode !== "build_agent" && conversation.mode !== "build_workflow" && publish === null) return errorResponse(409, "assistant.build_switch_unavailable");
      const on = (req.body as { build_without_asking?: unknown }).build_without_asking;
      if (typeof on !== "boolean") return errorResponse(422, "request.validation");
      if (publish !== null && on) {
        const cannot = need(publish);
        if (cannot) return cannot;
      }
      const switched = conversation as typeof conversation & { build_without_asking?: boolean; build_without_asking_at?: string | null };
      if ((switched.build_without_asking ?? false) !== on) {
        switched.build_without_asking = on;
        switched.build_without_asking_at = on ? this.clock() : null;
        this.buildSwitchWrites.push({ conversation_id: conversation.id, build_without_asking: on });
      }
      return json(switched);
    }
    if (path === "/v1/assistant/conversations") {
      if (req.method === "GET") {
        const refused = need("assistant.read");
        if (refused) return refused;
        const mode = req.query.get("mode");
        // The caller's own conversations only, newest first, and never a start that failed.
        const items = this.assistantConversations.filter((c) => c.user_id === this.me.user_id && (!mode || c.mode === mode)).reverse();
        return json({ items, next_cursor: null });
      }
      if (req.method === "POST") {
        const refused = need("assistant.converse");
        if (refused) return refused;
        const body = req.body as Schemas["CreateConversationRequest"];
        const status = this.assistantStatus();
        if (status.state !== "ready") return errorResponse(409, `assistant.${status.state}`);
        const workflowMode = body.mode === "build_workflow" || body.mode === "change_workflow";
        const agentBuild = this.agentAssistantEnabled && (body.mode === "build_agent" || body.mode === "change_agent");
        if (workflowMode && !this.workflowAssistantEnabled) return errorResponse(400, "assistant.mode_unavailable");
        if (body.mode === "change_workflow" && !this.workflows.row(body.target_id ?? "")) return errorResponse(404, "assistant.target_not_found");
        if (body.mode === "change_agent" && agentBuild && !this.agents.some((a) => a.id === body.target_id)) return errorResponse(404, "assistant.target_not_found");
        if (workflowMode || agentBuild) {
          const conversation = this.newConversation(this.me.user_id, body.mode, body.target_id ?? null);
          // The long-lived assistant run whose tool calls are the live log pane.
          const state = this.newRun({ kind: "assistant", id: conversation.id, version: null } as PendingSchemas["DefinitionRef"], {}, "succeeded");
          state.run.long_lived = true;
          state.script = [{ status: "running", events: [{ type: "run.run.started", payload: {} }] }];
          this.advanceRun(state, Infinity);
          conversation.run_id = state.run.id;
          this.assistantRunModels.set(state.run.id, { ...status.model });
          if (agentBuild) this.agentAssistant.start(conversation.id, state.run.id, body.target_id ?? null);
          else this.workflowAssistant.start(conversation.id, state.run.id, body.target_id ?? null);
          return json(conversation, 201);
        }
        if (body.mode === "change_agent" || body.mode === "explain") {
          const target = body.target_id ?? "";
          if (!this.agents.some((a) => a.id === target) && !this.runs.has(target)) return errorResponse(404, "assistant.target_not_found");
        }
        const conversation = this.newConversation(this.me.user_id, body.mode, body.target_id ?? null);
        this.assistantRunModels.set(conversation.run_id, { ...status.model });
        // The run starts and, in onboarding, asks its first question.
        if (body.mode === "onboarding") this.onboardingTurn(conversation);
        return json(conversation, 201);
      }
      return null;
    }
    if (req.method === "GET" && path === "/v1/assistant/builds") {
      const refused = need("assistant.read");
      if (refused) return refused;
      const mode = req.query.get("mode");
      const mine = this.assistantConversations.filter((c) => c.user_id === this.me.user_id && c.state === "open" && (mode ? c.mode === mode : c.mode === "build_agent" || c.mode === "build_workflow"));
      return json({ items: mine.reverse().flatMap((c) => this.buildInProgress(c) ?? []).slice(0, 20) });
    }
    const discarded = /^\/v1\/assistant\/conversations\/([^/]+)\/discard$/.exec(path);
    if (discarded && req.method === "POST") {
      const refused = need("assistant.converse");
      if (refused) return refused;
      const conversation = this.assistantConversations.find((c) => c.id === discarded[1] && c.user_id === this.me.user_id);
      if (!conversation) return errorResponse(404, "assistant.conversation_not_found");
      conversation.state = "closed"; // the draft is not touched
      // The service cancels the conversation's run (reason `conversation_discarded`); its open requests end
      // with it (`cancelled`, M09), so none is left waiting for a person on Home.
      for (const action of this.pendingActions) if (action.run_id === conversation.run_id && action.status === "open") action.status = "cancelled";
      return json(conversation);
    }
    if (req.method === "GET" && path === "/v1/assistant/changes") {
      const refused = need("assistant.read");
      if (refused) return refused;
      // The caller's own conversations' changes (an admin reads anybody's, as for turns).
      const mine = (id: string) => this.readableConversation(id) !== null;
      const filter = { conversationId: req.query.get("conversation_id"), targetId: req.query.get("target_id") };
      const rows = [...this.agentAssistant.list(filter), ...this.workflowAssistant.list(filter)].filter((c) => mine(c.conversation_id));
      return pageOf(rows, req, "chcur");
    }
    const undo = /^\/v1\/assistant\/changes\/([^/]+)\/undo$/.exec(path);
    if (undo && req.method === "POST") {
      const refused = need("assistant.converse");
      if (refused) return refused;
      const owner = (id: string) => this.assistantConversations.find((c) => c.id === id)?.user_id ?? null;
      const result = this.agentAssistant.owner(undo[1]) ? this.agentAssistant.undo(undo[1], this.me.user_id, owner) : this.workflowAssistant.undo(undo[1], this.me.user_id, owner);
      return "error" in result ? errorResponse(result.status, result.error) : json(result.change);
    }
    const one = /^\/v1\/assistant\/conversations\/([^/]+)$/.exec(path);
    const messages = /^\/v1\/assistant\/conversations\/([^/]+)\/messages$/.exec(path);
    const turns = /^\/v1\/assistant\/conversations\/([^/]+)\/turns$/.exec(path);
    if (one && req.method === "GET") {
      const conversation = need("assistant.read") ? null : this.readableConversation(one[1]);
      return conversation ? json(conversation) : errorResponse(404, "assistant.conversation_not_found");
    }
    if (turns && req.method === "GET") {
      const conversation = need("assistant.read") ? null : this.readableConversation(turns[1]);
      if (!conversation) return errorResponse(404, "assistant.conversation_not_found");
      const limit = Number(req.query.get("limit") ?? 50);
      const after = Number(req.query.get("cursor") ?? 0);
      const lag = this.turnLag.get(conversation.id);
      let visible = Infinity;
      if (lag && lag.readsLeft > 0) {
        lag.readsLeft -= 1;
        visible = lag.visible;
      } else this.turnLag.delete(conversation.id);
      const held = this.turnHeld.get(conversation.id);
      if (held && Date.now() < held.until) visible = Math.min(visible, held.visible);
      else this.turnHeld.delete(conversation.id);
      const rows = this.turnsOf(conversation.id).filter((t) => t.seq > after && t.seq <= visible);
      const page = rows.slice(0, limit);
      return json({ items: page, next_cursor: rows.length > limit ? String(page[page.length - 1].seq) : null });
    }
    if (messages && req.method === "POST") {
      const refused = need("assistant.converse");
      if (refused) return refused;
      // Only the conversation's own user speaks in it: an admin reads and never writes, and is
      // told it does not exist, as the service answers (oaf-api#484, `send_message`).
      const conversation = this.assistantConversations.find((c) => c.id === messages[1] && c.user_id === this.me.user_id);
      if (!conversation) return errorResponse(404, "assistant.conversation_not_found");
      if (conversation.state === "closed") return errorResponse(409, "assistant.conversation_closed");
      const text = (req.body as { text?: unknown }).text;
      if (typeof text !== "string" || text.length === 0 || text.length > 20_000) return errorResponse(422, "request.validation");
      if (this.assistantTurnMs > 0) this.turnHeld.set(conversation.id, { visible: this.turnsOf(conversation.id).length, until: Date.now() + this.assistantTurnMs });
      if (this.assistantLagReads > 0) this.turnLag.set(conversation.id, { visible: this.turnsOf(conversation.id).length, readsLeft: this.assistantLagReads });
      // A builder's first message is stored as the service stores it (oaf-ui#116): the run's input
      // glued in front of the message envelope, which the screen must read as the person's text.
      const builder = this.workflowAssistant.owns(conversation.id) || this.agentAssistant.owns(conversation.id);
      const first = !this.turnsOf(conversation.id).some((t) => t.message.role === "user");
      const stored =
        builder && first
          ? `${JSON.stringify({ mode: conversation.mode, model: { provider: "openai", model: "gpt-fake" }, target_id: conversation.target_id ?? null })}${JSON.stringify({ kind: "message", text })}`
          : text;
      this.appendTurn(conversation, { role: "user", parts: [{ type: "text", text: stored }] });
      // **The message's number as the run's INPUT, not a turn seq**, as the service answers
      // (M15 `send_message`: the queued input's sequence number). Returning the turn count here made
      // the fake agree with a screen that compared the two, which the real service never does.
      const seq = this.turnsOf(conversation.id).filter((t) => t.message.role === "user").length;
      if (conversation.mode === "onboarding") this.onboardingTurn(conversation);
      else if (this.workflowAssistant.owns(conversation.id)) this.workflowAssistant.message(conversation.id, text);
      else if (this.agentAssistant.owns(conversation.id)) this.agentAssistant.message(conversation.id, text);
      else if (conversation.mode === "explain") this.explainTurn(conversation);
      else {
        const callId = `call_${this.turnSeq + 1}`;
        this.appendTurn(conversation, { role: "assistant", parts: [{ type: "tool_call", id: callId, name: "agents.create", arguments: { name: text.slice(0, 40) } }] });
        this.appendTurn(conversation, { role: "tool", parts: [{ type: "tool_result", tool_call_id: callId, content: '{"id":"agt_1"}', is_error: false }] });
        this.appendTurn(conversation, { role: "assistant", parts: [{ type: "text", text: this.assistantAnswer(text) }] });
      }
      const held = this.turnHeld.get(conversation.id);
      if (held && this.assistantStoresCallsFirst) {
        const rows = this.assistantTurns.get(conversation.id)!;
        const turn = rows.splice(held.visible);
        const steps = turn.filter((t) => t.message.role === "tool" || (t.message.role === "assistant" && !t.message.parts.some((p) => p.type === "text")));
        rows.push(...steps, ...turn.filter((t) => !steps.includes(t)));
        rows.forEach((t, i) => (t.seq = i + 1));
        held.visible += steps.length;
      }
      return json({ seq }, 202);
    }
    return null;
  }

  /** `streamRunEvents` for a run this fake plays (`liveRunStreams`): its events after the cursor, then each as it happens. */
  private streamLiveRun(state: FakeRunState, req: RecordedRequest, signal: AbortSignal): Response {
    const mode = this.liveRunStreams;
    const encoder = new TextEncoder();
    const headers = { "content-type": "text/event-stream", "cache-control": "no-cache" };
    if (mode === "silent") {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          if (signal.aborted) controller.close();
          else signal.addEventListener("abort", () => controller.close());
        },
      });
      return new Response(body, { status: 200, headers });
    }
    const resume = req.headers.get("last-event-id") ?? req.query.get("after");
    if (resume !== null && !/^[0-9]{1,19}\.[0-9]{1,19}$/.test(resume)) return errorResponse(400, "run.event_cursor_invalid");
    const [epoch, seq] = resume ? resume.split(".").map(Number) : [state.epoch, 0];
    let sent = epoch === state.epoch ? seq : 0;
    // What the stream's own callbacks need of this fake, taken here: `this` there is the stream's.
    const openStreams = this.openLiveStreams;
    const stepMs = this.streamStepMs;
    const advance = () => {
      if (!this.holdRuns) this.advanceRun(state, state.position + 1);
    };
    const ended = () => isRunOver(this.runView(state)) && state.position >= state.script.length;
    let timer: ReturnType<typeof setInterval> | undefined;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        let open = true;
        const close = () => {
          if (!open) return;
          open = false;
          clearInterval(timer);
          openStreams.delete(drop);
          controller.close();
        };
        const drop = () => {
          if (!open) return;
          open = false;
          clearInterval(timer);
          openStreams.delete(drop);
          controller.error(new TypeError("network error"));
        };
        openStreams.add(drop);
        controller.enqueue(encoder.encode("retry: 10\n: keep-alive\n\n"));
        if (resume && epoch !== state.epoch) controller.enqueue(encoder.encode("event: reset\ndata: {}\n\n"));
        const flush = () => {
          for (const e of state.events.filter((x) => x.seq > sent)) {
            const data = mode === "lean" ? e.payload : e;
            controller.enqueue(encoder.encode(`id: ${e.epoch}.${e.seq}\nevent: ${e.type}\ndata: ${JSON.stringify(data)}\n\n`));
            sent = e.seq;
          }
        };
        const step = () => {
          if (!open) return;
          advance();
          flush();
          if (ended()) close();
        };
        flush();
        timer = setInterval(step, stepMs);
        if (signal.aborted) close();
        else signal.addEventListener("abort", close);
      },
      cancel() {
        clearInterval(timer);
      },
    });
    return new Response(body, { status: 200, headers });
  }

  private streamEvents(runId: string, req: RecordedRequest, signal: AbortSignal): Response {
    const script = this.streams.get(runId);
    const live = this.runs.get(runId);
    if (!script && live && this.liveRunStreams) return this.streamLiveRun(live, req, signal);
    if (!script) return errorResponse(404, "run.not_found");
    const connection = (this.streamConnections.get(runId) ?? 0) + 1;
    this.streamConnections.set(runId, connection);
    const resumeFrom = req.headers.get("last-event-id") ?? req.query.get("after");
    const start = resumeFrom ? script.events.findIndex((e) => e.id === resumeFrom) + 1 : 0;
    const limit = connection === 1 && script.dropAfter !== undefined ? script.dropAfter : Infinity;
    const toSend = script.events.slice(start, start + limit);
    const drop = connection === 1 && script.dropAfter !== undefined;
    const encoder = new TextEncoder();
    const token = req.headers.get("authorization")?.slice("Bearer ".length);
    const liveTokens = this.liveTokens;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("retry: 10\n: keep-alive\n\n"));
        for (const e of toSend) {
          const lines = [`id: ${e.id}`, ...(e.event ? [`event: ${e.event}`] : []), `data: ${JSON.stringify(e.data)}`];
          controller.enqueue(encoder.encode(lines.join("\n") + "\n\n"));
        }
        if (drop) {
          // Erroring a stream discards what is still queued, so drop once the reader has had it.
          setTimeout(() => {
            // The token the stream was opened with expires as the connection drops.
            if (script.expireOnDrop && token) liveTokens.delete(token);
            controller.error(new TypeError("network error"));
          }, 20);
        }
        else if (signal.aborted) controller.close();
        else signal.addEventListener("abort", () => controller.close());
      },
    });
    return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
  }
}

/** Lowercase hex HMAC-SHA256 of `message` under `key`, as M3's `verify_webhook_signature` computes it. */
async function hmacSha256Hex(key: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(message)));
  return Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The draft fields a version freezes, as one string: equal strings are an unchanged draft (#597). */
function draftDigest(agent: FakeAgent): string {
  return JSON.stringify([
    agent.name,
    agent.prompt,
    agent.guidelines ?? null,
    agent.model ?? null,
    agent.tools ?? [],
    agent.memory ?? null,
    agent.max_run_time ?? null,
    agent.engine ?? null,
    agent.engine_settings ?? null,
    agent.examples ?? [],
    agent.output_schema ?? null,
    agent.input_schema ?? null,
    // The hosts it may reach (oaf-ui#11): a draft whose hosts differ from the live version's is a
    // draft with unpublished changes, so the profile shows the draft's list rather than the frozen one.
    agent.allowed_hosts ?? [],
  ]);
}
