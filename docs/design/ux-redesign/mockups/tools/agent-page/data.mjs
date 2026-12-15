// Diagram data. One source per agent version; per-screen extras (statuses, badges, notes) are functions of the page.
import { badge, rs, step, note, ic, vis, roles } from "./lib.mjs";

// v1.7 (team decision): use-only viewers see the structure, tool and connection names, never account addresses or
// credentials. The ?state=viewer / viewer-node of agent-diagram and the ?role=viewer of the other pages show "Email · Acme account".
const MAIL = () =>
  `<span${vis("-viewer -viewer-node")}${roles("-viewer")}>Acme mail · team@acme.com</span><span${vis("viewer viewer-node")}>Email · Acme account</span><span${vis("-viewer -viewer-node")}${roles("viewer")}>Email · Acme account</span>`;

const UNUSED = (st) => badge(null, "minus", "Not used", st);
const NOTREACHED = (st) => badge(null, "minus", "Not reached", st);
const APPROVAL = badge(null, "hand", "Needs approval", null, true);

// ---------- Published v3 (D1 fixtures). trace: "diagram" (draft-changes/problem/run-trace states), "use" (live run), null
export function published(trace) {
  const T = trace === "diagram";
  const U = trace === "use";
  // agent-use state groups
  const pre = "starting slow-start queued t-starting t-slow t-queued";
  const prep = "t-preparing", think = "t-think", work = "working t-working", write = "t-write", done = "done t-done";
  const need = "needs-you", fail = "failed", to = "timed-out", canc = "cancelled";
  const sent = `${pre} ${prep} ${think} ${work} ${write} ${done} ${need} ${fail} ${to} ${canc}`;
  const terminal = `${done} ${fail} ${to} ${canc}`;
  const inputNode = (key, icon, name, kind) => ({
    key, icon, name, kind,
    status: T ? { "run-trace": "unused" } : U ? { [terminal]: "unused" } : {},
    meta: T ? [UNUSED("run-trace")] : U ? [UNUSED(terminal)] : [],
  });
  const unusedCap = (n) => ({
    ...n,
    status: T ? { "run-trace": "unused" } : U ? { [terminal]: "unused" } : {},
    meta: [...(n.meta ?? []), ...(T ? [UNUSED("run-trace")] : U ? [UNUSED(terminal)] : [])],
  });
  // v1.9: the path a run takes on the edges, per state, in step order ("a>b" taken, "*" the run is on it now, "!" it
  // failed at its end). The agent calls its capabilities; v1.10: the answer leaves the AGENT for the output (the edge
  // goes around the capabilities column; capabilities only connect to the agent; COMPONENTS.md "Diagram edges").
  const base = "conv>agent,agent>know,agent>search";
  const flow = T
    ? { "run-trace": "sched>agent,agent>know,agent>search,agent>email!" }
    : U
      ? {
          [`${pre} ${prep}`]: "conv>agent*",
          [think]: "conv>agent,agent>know*",
          [work]: "conv>agent,agent>know,agent>search*",
          [write]: `${base},agent>format*,agent>dest*`,
          [done]: `${base},agent>format,agent>dest`,
          [need]: `${base},agent>email*`,
          [fail]: "conv>agent!",
          [to]: "conv>agent!,agent>know,agent>search",
          [canc]: "conv>agent",
        }
      : null;
  return {
    flow,
    stages: [
      {
        key: "inputs", title: "Inputs",
        count: T ? `<span data-states="-draft-changes">4</span><span data-states="draft-changes" hidden>5</span>` : 4,
        nodes: [
          {
            key: "conv", icon: "conversation", name: "Conversation", kind: "In Use · anyone allowed to use it",
            status: T ? { "run-trace": "unused" } : U ? { [sent]: "succeeded" } : {},
            meta: T ? [UNUSED("run-trace")] : U ? [step(1, sent)] : [],
            notes: U ? [note("Your message started this run.", sent)] : [],
          },
          T
            ? { key: "sched", icon: "clock", name: "Every day at 8:00 AM", kind: "Schedule · Europe/Madrid", status: { "run-trace": "succeeded" }, meta: [step(1, "run-trace")], notes: [note("Started this run at 8:00 AM.", "run-trace")] }
            : inputNode("sched", "clock", "Every day at 8:00 AM", "Schedule · Europe/Madrid"),
          ...(T ? [{ key: "hook", icon: "webhook", name: "Webhook", kind: "Turns on when published", show: "draft-changes", status: { "draft-changes": "added" }, meta: [badge("success", "plus", "New", "draft-changes")] }] : []),
          inputNode("api", "code", "From code", 'API · <code class="oaf-mono">startRun</code>'),
          inputNode("wf", "workflow", "Weekly newsletter", "Workflow that calls it · on Mondays"),
        ],
        ghosts: T ? [{ text: "Add input", states: "default draft-changes problem node-selected outline" }] : [],
      },
      {
        key: "agent", title: "Agent",
        nodes: [
          {
            agent: true, key: "agent", icon: "agent", name: "Daily news", kind: "Agent",
            status: T ? { "run-trace": "succeeded" } : U ? { [`${prep} ${think} ${work} ${write}`]: "running", [done]: "succeeded", [`${fail} ${to}`]: "failed" } : {},
            meta: T
              ? [step(2, "run-trace"), step(3, "run-trace"), step(5, "run-trace"), rs("succeeded", "circle-check", "Done · 4.7 s", "run-trace")]
              : U
                ? [
                    step(2, `${prep} ${think} ${work} ${write} ${done} ${need} ${fail} ${to}`),
                    step(3, `${think} ${work} ${write} ${done} ${need} ${fail} ${to}`),
                    step(5, `${done} ${need} ${to}`),
                    rs("running", "loader", "Working", `${prep} ${think} ${work} ${write}`),
                    rs("succeeded", "circle-check", "Done · 18 s", done),
                    rs("failed", "circle-x", "Failed", fail),
                    rs("timed-out", "clock-x", "Timed out", to),
                    rs("cancelled", "ban", "Cancelled", canc),
                  ]
                : [],
            facets: [
              {
                key: "instr", icon: "file-text", label: "Instructions",
                values: T
                  ? [{ states: "-draft-changes", text: "Tech editor · 5 rules" }, { states: "draft-changes", text: "Tech editor · 5 rules, 1 changed" }]
                  : [{ text: "Tech editor · 5 rules" }],
                status: T ? { "draft-changes": "changed" } : {},
                meta: T ? [badge("warning", "pencil", "Changed", "draft-changes")] : [],
                notes: T ? [note("“5 stories” becomes “3 stories”.", "draft-changes")] : [],
              },
              {
                key: "model", icon: "model", label: "Model", values: [{ text: "gpt-x (Acme default)" }],
                status: U ? { [fail]: "failed" } : {},
                notes: U ? [note("The provider did not respond.", fail)] : [],
              },
              { key: "memory", icon: "memory", label: "Memory", values: [{ text: "No memory" }] },
              {
                key: "limits", icon: "gauge", label: "Limits",
                values: T
                  ? [{ states: "-draft-changes", text: "5 min · 20 steps per run" }, { states: "draft-changes", text: "3 min · 20 steps per run" }]
                  : [{ text: "5 min · 20 steps per run" }],
                status: T ? { "draft-changes": "changed" } : U ? { [to]: "failed" } : {},
                meta: T ? [badge("warning", "pencil", "Changed", "draft-changes")] : [],
                notes: T ? [note("Before: 5 min.", "draft-changes")] : U ? [note("Reached the 5-minute limit.", to)] : [],
              },
            ],
          },
        ],
      },
      {
        key: "caps", title: "Capabilities", count: 5,
        nodes: [
          {
            key: "search", icon: "tool", name: '<code class="oaf-mono">web_search</code>', kind: "Tool · read-only",
            status: T ? { "run-trace": "succeeded" } : U ? { [work]: "running", [`${write} ${done} ${need} ${to}`]: "succeeded" } : {},
            meta: T
              ? [step(4, "run-trace"), rs("succeeded", "circle-check", "Done · 8.7 s", "run-trace")]
              : U
                ? [step(4, `${work} ${write} ${done} ${need} ${to}`), rs("running", "loader", "Using…", work), rs("succeeded", "circle-check", "Done · 8.7 s", `${write} ${done} ${need} ${to}`)]
                : [],
            notes: T ? [note("6 searches.", "run-trace")] : U ? [note("6 searches.", `${write} ${done} ${need}`), note("23 searches.", to)] : [],
          },
          {
            key: "know", icon: "book", name: "Trusted sources", kind: "Knowledge · 11 outlets · goes in the instructions",
            status: T ? { "run-trace": "succeeded" } : U ? { [`${think} ${work} ${write} ${done} ${need} ${to}`]: "succeeded" } : {},
            meta: T ? [step(3, "run-trace")] : U ? [step(3, `${think} ${work} ${write} ${done} ${need} ${to}`)] : [],
          },
          T
            ? {
                key: "files", icon: "file", name: '<code class="oaf-mono">files.list</code>', kind: "Tool · read-only", account: "Acme files",
                status: { "draft-changes": "removed", "run-trace": "unused" },
                meta: [badge(null, "minus", "Removed", "draft-changes"), UNUSED("run-trace")],
              }
            : unusedCap({ key: "files", icon: "file", name: '<code class="oaf-mono">files.list</code>', kind: "Tool · read-only", account: "Acme files" }),
          T
            ? {
                key: "email", icon: "mail", name: '<code class="oaf-mono">email.send</code>', kind: "Tool · sends email", get account() { return MAIL(); },
                status: { problem: "problem", "node-selected viewer-node": "selected", "run-trace": "failed" },
                meta: [step(6, "run-trace"), step(7, "run-trace"), APPROVAL, badge("danger", "alert-circle", "No access", "problem"), rs("failed", "circle-x", "Failed · 0.6 s", "run-trace")],
                notes: [
                  note("The team@acme.com account no longer gives OAF access: this agent can’t send email.", "problem"),
                  note("The email could not be sent: the Acme mail account no longer gives access. Ana Pérez approved it at 8:03 AM.", "run-trace"),
                ],
                actions: [{ states: "problem", html: `<button class="oaf-btn oaf-btn--secondary oaf-btn--sm" type="button">${ic("connections")}Reconnect</button>` }],
              }
            : U
              ? {
                  key: "email", icon: "mail", name: '<code class="oaf-mono">email.send</code>', kind: "Tool · sends email", get account() { return MAIL(); },
                  status: { [need]: "waiting", [terminal]: "unused" },
                  meta: [step(6, need), APPROVAL, rs("waiting", "hand", "Needs you", need), UNUSED(terminal)],
                }
              : { key: "email", icon: "mail", name: '<code class="oaf-mono">email.send</code>', kind: "Tool · sends email", get account() { return MAIL(); }, meta: [APPROVAL] },
          unusedCap({ key: "child", icon: "agent", name: "Research a topic", kind: "Sub-agent · Published v1" }),
        ],
        ghosts: T ? [{ text: "Add capability", states: "default draft-changes problem node-selected outline" }] : [],
      },
      {
        key: "outputs", title: "Output", count: 2,
        nodes: [
          {
            key: "format", icon: "file-text", name: "Formatted text", kind: "Format · markdown",
            status: T ? { "run-trace": "unused" } : U ? { [done]: "succeeded", [`${fail} ${to} ${canc}`]: "unused" } : {},
            meta: T ? [NOTREACHED("run-trace")] : U ? [NOTREACHED(`${fail} ${to} ${canc}`)] : [],
          },
          {
            key: "dest", icon: "send", name: "Replies to the sender", kind: "Destination · conversation, API or workflow",
            status: T ? { "run-trace": "unused" } : U ? { [done]: "succeeded", [`${fail} ${to} ${canc}`]: "unused" } : {},
            meta: T ? [NOTREACHED("run-trace")] : U ? [rs("succeeded", "circle-check", "Answered", done), NOTREACHED(`${fail} ${to} ${canc}`)] : [],
          },
        ],
        ghosts: T ? [{ text: "Add output", states: "default draft-changes problem node-selected outline" }] : [],
      },
    ],
  };
}

// ---------- new draft (agent-diagram ?state=empty): what "Create" lands on
export const EMPTY = {
  stages: [
    { key: "inputs", title: "Inputs", count: 1, nodes: [{ key: "conv", icon: "conversation", name: "Conversation", kind: "Always available: this is how you try it" }], ghosts: [{ text: "Add schedule, webhook or API" }] },
    {
      key: "agent", title: "Agent",
      nodes: [
        {
          agent: true, key: "agent", icon: "agent", name: "Daily news", kind: "Agent · Draft",
          facets: [
            { key: "instr", icon: "file-text", label: "Instructions", values: [{ text: "No instructions: they change the result the most" }], status: { __all: "missing" } },
            { key: "model", icon: "model", label: "Model", values: [{ text: "gpt-x (Acme default)" }] },
            { key: "memory", icon: "memory", label: "Memory", values: [{ text: "No memory" }] },
            { key: "limits", icon: "gauge", label: "Limits", values: [{ text: "Acme’s" }] },
          ],
        },
      ],
    },
    { key: "caps", title: "Capabilities", count: 0, nodes: [], ghosts: [{ text: "Add tool" }, { text: "Add knowledge" }, { text: "Add an agent" }] },
    { key: "outputs", title: "Output", count: 1, nodes: [{ key: "format", icon: "file-text", name: "Formatted text", kind: "Format · default" }], ghosts: [{ text: "Add structure or files" }] },
  ],
};

// ---------- the draft of v4 (agent-edit): the same 4 changes as agent-diagram ?state=draft-changes, now being edited.
// Every node links to its field; the field in focus marks its node; a change that removes a safeguard waits for you.
export function v4Draft() {
  const sel = "saved saving offline";
  const rest = "conflict lock-lost needs-confirmation publish try";
  const CHANGED = badge("warning", "pencil", "Changed");
  const trig = (key, icon, name, kind, extra = {}) => ({ key, icon, name, kind, href: "#c4-triggers", ...extra });
  return {
    stages: [
      {
        key: "inputs", title: "Inputs", count: 5,
        nodes: [
          trig("conv", "conversation", "Conversation", "In Use · anyone allowed to use it"),
          trig("sched", "clock", "Every day at 8:00 AM", "Schedule · Europe/Madrid"),
          trig("hook", "webhook", "Webhook", "Turns on when published", { status: { __all: "added" }, meta: [badge("success", "plus", "New")] }),
          trig("api", "code", "From code", 'API · <code class="oaf-mono">startRun</code>'),
          trig("wf", "workflow", "Weekly newsletter", "Workflow that calls it · on Mondays"),
        ],
        ghosts: [{ text: "Add input", states: "-lock-lost" }],
      },
      {
        key: "agent", title: "Agent",
        nodes: [
          {
            agent: true, key: "agent", icon: "agent", name: "Daily news", kind: "Agent · v4 draft", href: "#c4-name",
            facets: [
              {
                key: "instr", icon: "file-text", label: "Instructions", href: "#c4-instr",
                values: [{ text: "Tech editor · 5 rules, 1 changed" }],
                status: { [sel]: "selected", [rest]: "changed" },
                meta: [CHANGED, badge("info", "loader", "Saving…", "saving"), badge("warning", "alert", "Also changed by Luis Romero", "conflict")],
                notes: [note("“5 stories” becomes “3 stories”.")],
              },
              { key: "model", icon: "model", label: "Model", href: "#c4-model", values: [{ text: "gpt-x (Acme default)" }] },
              { key: "memory", icon: "memory", label: "Memory", href: "#c4-mem", values: [{ text: "No memory" }] },
              {
                key: "limits", icon: "gauge", label: "Limits", href: "#c4-adv",
                values: [{ text: "3 min · 20 steps per run" }],
                status: { __all: "changed" }, meta: [CHANGED], notes: [note("Before: 5 min.")],
              },
            ],
          },
        ],
      },
      {
        key: "caps", title: "Capabilities", count: 4,
        nodes: [
          { key: "search", icon: "tool", name: '<code class="oaf-mono">web_search</code>', kind: "Tool · read-only", href: "#c4-t-search" },
          { key: "know", icon: "book", name: "Trusted sources", kind: "Knowledge · 11 outlets · goes in the instructions", href: "#c4-instr" },
          {
            key: "files", icon: "file", name: '<code class="oaf-mono">files.list</code>', kind: "Tool · read-only", account: "Acme files", href: "#c4-t-files",
            status: { __all: "removed" }, meta: [badge(null, "minus", "Removed")],
          },
          {
            key: "email", icon: "mail", name: '<code class="oaf-mono">email.send</code>', kind: "Tool · sends email", get account() { return MAIL(); }, href: "#c4-t-email",
            status: { "needs-confirmation": "changed" },
            meta: [
              badge(null, "hand", "Needs approval", null, true),
              badge("warning", "alert", "Any recipient", "needs-confirmation"),
              rs("waiting", "hand", "Needs you", "needs-confirmation"),
            ],
            notes: [note("Not saved until you confirm: it could email anyone, not only team@acme.com.", "needs-confirmation")],
          },
          { key: "child", icon: "agent", name: "Research a topic", kind: "Sub-agent · Published v1", href: "#c4-t-child" },
        ],
        ghosts: [{ text: "Add capability", states: "-lock-lost" }],
      },
      {
        key: "outputs", title: "Output", count: 2,
        nodes: [
          { key: "format", icon: "file-text", name: "Formatted text", kind: "Format · markdown", href: "#c4-adv" },
          { key: "dest", icon: "send", name: "Replies to the sender", kind: "Destination · conversation, API or workflow", href: "#c4-adv" },
        ],
        ghosts: [{ text: "Add output", states: "-lock-lost" }],
      },
    ],
  };
}
