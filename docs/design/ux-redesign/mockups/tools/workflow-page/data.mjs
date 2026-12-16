// The workflow fixture (CONTRIBUTING-SCREENS.md §5, "Workflow" rows): Weekly newsletter. One source for every workflow
// screen (workflow, workflow-run, workflow-edit, workflow-runs, workflow-versions, workflow-builder).
export const WF = "Weekly newsletter";
export const WF_DESC = "Sends the week’s tech news to the team every Monday";

// the graph, left to right: column 1 the triggers, then one column per step depth. Edges (data-graph) are a step's
// output into the next step's input; the condition has two outputs, Yes and No.
export const COLUMNS = [
  { key: "triggers", title: "Triggers", nodes: ["sched", "form"] },
  { key: "c2", title: "Then", nodes: ["news"] },
  { key: "c3", title: "Then", nodes: ["check"] },
  { key: "c4", title: "Then", nodes: ["send", "notify"] },
];
export const EDGES = ["sched>news", "form>news", "news>check", "check>send", "check>notify"];

export const STEPS = {
  sched: { icon: "clock", name: "Every Monday at 9:00 AM", kind: "Schedule · Europe/Madrid", trigger: true },
  form: { icon: "form", name: "Run with a form", kind: "Form · 3 fields", trigger: true },
  news: { icon: "agent", name: "Summarize the week", kind: "Agent · Daily news (Published v3)" },
  check: { icon: "diagram", name: "3 or more stories?", kind: "Condition · yes or no", outs: [["Yes", "send"], ["No", "notify"]] },
  send: { icon: "mail", name: "Email the newsletter", kind: "Email · if yes", account: "Acme mail · team@acme.com", approval: true },
  notify: { icon: "user", name: "Tell Ana", kind: "Notification · if no" },
};
export const ORDER = ["sched", "form", "news", "check", "send", "notify"];

// what each step does, one sentence (the step's Edit view starts with it)
export const ABOUT = {
  sched: "Starts a run every Monday at 9:00 AM, Europe/Madrid time, with the form’s default values. Only the published version runs on schedule.",
  form: "People start a run from the Run tab (or a shared link) by filling in three fields.",
  news: "Runs the agent Daily news on the week and passes on its stories and summary.",
  check: "Counts the stories: 3 or more go on to the email, fewer only tell Ana.",
  send: "Emails the newsletter from Acme mail. It acts outside OAF, so every run waits for a person to approve it.",
  notify: "Sends Ana Pérez a notification in OAF that there is no newsletter this week.",
};

// the Add step palette (decision 21): grouped, searchable; the real catalogue has 33 kinds
export const STEP_KINDS = [
  ["Triggers", [["clock", "Schedule"], ["form", "Form"], ["webhook", "Webhook"], ["workflow", "After another workflow"]]],
  ["AI", [["agent", "Agent"], ["model", "Ask the model"]]],
  ["Logic", [["diagram", "Condition"], ["list", "For each item"], ["clock", "Wait"]]],
  ["Act", [["mail", "Send email", "Needs approval"], ["code", "Call an API"], ["file", "Write a file"], ["workflow", "Run a workflow"]]],
  ["People", [["hand", "Ask for approval"], ["form", "Ask for input"]]],
];

// runs of this workflow (Runs tab). Only the 10:41 AM run has a view (it is the Run tab's run)
export const RUNS = [
  { title: "Today 10:41 AM", kind: "Form", who: "You", ver: "v3", dur: "2 min 12 s", st: ["succeeded", "circle-check", "Done"], open: true },
  { title: "Mon, Dec 7 · 9:00 AM", kind: "Schedule", who: "", ver: "v3", dur: "1 min 40 s", st: ["succeeded", "circle-check", "Done"] },
  { title: "Today 10:20 AM", kind: "Test “Quiet week”", who: "You", ver: "Draft", dur: "6 s", st: ["failed", "circle-x", "Failed"], draft: true },
  { title: "Mon, Nov 30 · 9:00 AM", kind: "Schedule", who: "", ver: "v2", dur: "22 s · told Ana", st: ["succeeded", "circle-check", "Done"] },
  { title: "Mon, Nov 23 · 9:00 AM", kind: "Schedule", who: "", ver: "v1", dur: "4 s", st: ["failed", "circle-x", "Failed"] },
];

export const VERSIONS = [
  { n: 3, who: "You", when: "Dec 4", note: "Asks before emailing: “Email the newsletter” needs approval." },
  { n: 2, who: "Marta Gil", when: "Nov 27", note: "Adds “3 or more stories?”: a quiet week only tells Ana." },
  { n: 1, who: "You", when: "Nov 20", note: "First version: Daily news, then email." },
];

export const TESTS = [
  { name: "Busy week", what: "5 stories → emails the team", st: ["succeeded", "circle-check", "Passed"], when: "10:20 AM" },
  { name: "Two stories", what: "2 stories → tells Ana", st: ["succeeded", "circle-check", "Passed"], when: "10:20 AM" },
  { name: "Quiet week", what: "0 stories → tells Ana", st: ["failed", "circle-x", "Failed"], when: "10:20 AM", why: "Reached “Email the newsletter”, expected “Tell Ana”." },
];

export const MEMORY = [
  { key: "last_sent_week", value: "Dec 7", by: "Mon, Dec 7 · 9:00 AM run" },
  { key: "subscribers", value: "14", by: "Mon, Dec 7 · 9:00 AM run" },
  { key: "last_topics", value: "AI regulation, cybersecurity, chips", by: "Mon, Dec 7 · 9:00 AM run" },
  { key: "quiet_weeks", value: "1", by: "Mon, Nov 30 · 9:00 AM run" },
];
