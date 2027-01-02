// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Development-only gallery of every design-system component and pattern, inside the real shell over
 * FakeApi. The browser checks (e2e/ds.spec.ts) run axe, keyboard walks and viewports against it. It is
 * not part of the build (ds-gallery.html is not a build input), so its sample text is not translated.
 */
import { CircleAlert, CircleCheck, CircleDashed, FilePen, Pause, PencilLine } from "lucide-react";
import { useState } from "react";
import { uiError } from "../api/errors";
import { Canvas, CanvasLegend, NODE_ROLES, NodeShape, SHAPE_PADDING, ShapeGlyph, type NodeRole, type NodeShapeProps, type WorkflowGraph } from "../ds/canvas";
import { CATALOGUE_V1, sampleDraft } from "../ds/canvas/fixtures";
import { RUN_NODE_STATES } from "../ds/contrast";
import {
  Button,
  ChoiceCard,
  CreateDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
  Field,
  Form,
  Input,
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Segmented,
  Select,
  SwitchRow,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  Tooltip,
  useFormErrors,
  useToast,
} from "../ds/components";
import { AgentPicker, type AgentChoice } from "../ds/patterns/AgentPicker";
import { Illustration, ILLUSTRATION_NAMES } from "../ds/illustration";
import { ActivityList, ApiErrorBanner, ApiErrorMessage, Badge, Banner, Disclosure, DetailOnDemand, EditLockBanner, EmptyState, ErrorSummary, LockLine, Markdown, NoMatch, SectionLinks, StatusBadge } from "../ds/patterns";
import { BlockedState, CopyLinkButton } from "../shell/Blocked";

import { SAMPLE_ANSWER } from "./sampleAnswer";

/** Three edges, one per look: passed (done colour), feeding a working step (accent, faster), not reached yet. */
const FLOW_GRAPH: WorkflowGraph = (() => {
  const g = sampleDraft();
  const keep = new Set(["webhook", "triage", "urgent", "reply"]);
  return {
    nodes: g.nodes.filter((n) => keep.has(n.id)).map((n) => (n.id === "reply" ? { ...n, position: { x: 840, y: 0 } } : n)),
    edges: g.edges.filter((e) => keep.has(e.from_node) && keep.has(e.to_node) && e.from_port !== "true"),
  };
})();
const FLOW_STATES = { webhook: "done", triage: "done", urgent: "running" } as const;

const ROLE_WORD: Record<NodeRole, string> = {
  start: "Start",
  agent: "Agent",
  tool: "Tool or connection",
  decision: "Decision",
  control: "Flow control",
  data: "Data",
  human: "Person",
  end: "End",
  step: "Other step",
};

/** One node drawn in a role's shape: a button, so its focus ring (in the shape) can be seen from the keyboard. */
function ShapeSample({ role, label, ...shape }: Omit<NodeShapeProps, "role"> & { role: NodeRole; label: string }) {
  return (
    <button
      type="button"
      className="oaf-shape-focus relative isolate grid min-h-24 w-56 content-start gap-1 border-0 bg-transparent py-3 text-start text-sm text-fg outline-none"
      style={{ paddingInlineStart: 16 + SHAPE_PADDING[role].start, paddingInlineEnd: 16 + SHAPE_PADDING[role].end }}
    >
      <NodeShape role={role} {...shape} />
      <span className="flex items-center gap-2 font-medium">
        <ShapeGlyph role={role} />
        {ROLE_WORD[role]}
      </span>
      <span className="text-xs text-fg-muted">{label}</span>
    </button>
  );
}

/** A toast in each tone, with words that say the tone too (never colour alone). */
const TOAST_SAMPLES = [
  { tone: "info", title: "A new version is ready" },
  { tone: "success", title: "Billing API is removed." },
  { tone: "warning", title: "The run stopped at its time limit" },
  { tone: "danger", title: "Couldn't switch to that workspace" },
  { tone: "activity", title: "Importing 3 agents" },
] as const;

/** The agent picker's sample list: three published agents and a draft, as the wave 2 mockup draws them. */
const PICKER_AGENTS: AgentChoice[] = [
  { id: "agt_lead", name: "Lead triage", published: true, version: 1 },
  { id: "agt_web", name: "Web researcher", published: true, version: 3 },
  { id: "agt_support", name: "Support replies", published: true, version: 2 },
  { id: "agt_weekly", name: "Weekly report", published: false, version: null },
];

function AgentPickerDemo() {
  const [chosen, setChosen] = useState("agt_lead");
  const [empty, setEmpty] = useState<string | undefined>(undefined);
  return (
    <div className="grid max-w-md gap-4" data-testid="agent-picker-demo">
      <AgentPicker label="Agent" value={chosen} agents={PICKER_AGENTS} onChange={setChosen} />
      <AgentPicker label="Agent (none yet)" value={empty} agents={PICKER_AGENTS} onChange={setEmpty} />
      <AgentPicker label="Agent (not found)" value="agt_7662f0c1" agents={PICKER_AGENTS} onChange={() => {}} />
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 rounded-lg border border-border bg-surface p-4" aria-label={title}>
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function Gallery() {
  const toast = useToast();
  const [fruit, setFruit] = useState("apple");
  const [menuChoice, setMenuChoice] = useState("none");
  const [target, setTarget] = useState<"published" | "draft">("published");
  const [way, setWay] = useState("assistant");
  const [creating, setCreating] = useState(false);
  const [sendOnly, setSendOnly] = useState(true);
  return (
    <div className="grid max-w-4xl gap-6">
      <h1 className="text-2xl font-semibold">Design system</h1>
      <Section title="Buttons">
        <div className="flex flex-wrap gap-2">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Delete</Button>
          <Button variant="link">Link</Button>
          <Button disabled>Disabled</Button>
        </div>
      </Section>
      <Section title="Status">
        <div className="flex flex-wrap gap-2" data-testid="badges">
          {RUN_NODE_STATES.map((s) => (
            <StatusBadge key={s} state={s} />
          ))}
        </div>
        <div className="flex flex-wrap gap-2" data-testid="tones">
          <Badge tone="neutral" icon={CircleDashed}>
            Not tested
          </Badge>
          <Badge tone="ok" icon={CircleCheck}>
            Key works
          </Badge>
          <Badge tone="warning" icon={Pause} title="Its triggers start nothing until started again">
            Paused
          </Badge>
          <Badge tone="danger" icon={CircleAlert}>
            Key refused
          </Badge>
          <Badge tone="warning" icon={PencilLine}>
            Unpublished changes
          </Badge>
        </div>
      </Section>
      <Section title="Diagram edges">
        <p className="text-sm text-fg-muted">
          At rest every edge is still, with an arrowhead at the target. Point at or focus a step (or an edge): its edges flow from source to target. In a
          live run: passed (done colour, still), feeding a working step (activity tone, flowing faster), not reached (still). Reduced motion: nothing
          moves; still dashes, the arrowheads and a chevron at each edge's middle keep the direction.
        </p>
        <div className="h-96" data-testid="diagram-edges">
          <Canvas graph={FLOW_GRAPH} kinds={CATALOGUE_V1} mode="run" states={FLOW_STATES} label="Diagram edges sample" />
        </div>
      </Section>
      <Section title="Node shapes">
        <p className="text-sm text-fg-muted">
          One shape per role (LAYOUT.md "Canvas: node shapes and legend"), with the 16 px glyph beside the word. Tab onto a node: the focus ring follows its
          shape. Then one role in each tone: selected, a problem, unused, and the run states.
        </p>
        <div className="flex flex-wrap gap-6 p-2" data-testid="node-shapes">
          {NODE_ROLES.map((role) => (
            <ShapeSample key={role} role={role} label={role} />
          ))}
        </div>
        <div className="flex flex-wrap gap-6 p-2" data-testid="node-shape-tones">
          <ShapeSample role="decision" label="Selected" selected />
          <ShapeSample role="decision" label="Problem" problem />
          <ShapeSample role="decision" label="Unused" unused />
          {RUN_NODE_STATES.map((state) => (
            <ShapeSample key={state} role="decision" label={state} state={state} />
          ))}
        </div>
        <div className="flex justify-start p-2" data-testid="node-shape-legend">
          <CanvasLegend roles={NODE_ROLES} states={RUN_NODE_STATES} edges={["passed", "running", "failed"]} align="start" />
        </div>
      </Section>
      <Section title="Banner">
        <div className="grid gap-stack-md" data-testid="banners">
          <Banner
            tone="danger"
            urgent
            title="The model provider could not be reached."
            actions={
              <>
                <Button size="sm" variant="secondary">
                  Copy report
                </Button>
                <Button size="sm" variant="ghost">
                  Explain
                </Button>
              </>
            }
            technical={
              <>
                <p>Check the egress list: providers on private or IPv6 addresses need an entry for the key test and the provider.</p>
                <pre className="m-0 overflow-x-auto rounded-md border border-border bg-inset px-inset-md py-inset-sm font-mono text-caption">
                  {"code     provider.unreachable\nrun      run_01HZX4\ncause    connect ECONNREFUSED fd00:12::7:443"}
                </pre>
              </>
            }
          >
            <p>This is usually temporary: try again with the same input. If it keeps failing, tell whoever runs OAF and attach the report.</p>
          </Banner>
          <ApiErrorBanner
            error={{ error: { code: "auth.forbidden", message: "x", message_key: "errors.auth.forbidden", details: {}, request_id: "req_1" } }}
            actions={<Button size="sm">Try again</Button>}
          />
          <Banner tone="warning" urgent title="Someone else took over editing.">
            <p>Your last change was not saved. Copy it before you reload.</p>
          </Banner>
          <Banner title="You are offline.">
            <p>Changes are kept on this device and saved when you are back.</p>
          </Banner>
          <Banner tone="success" title="Published v4.">
            <p>New conversations use it now.</p>
          </Banner>
        </div>
      </Section>
      <Section title="Disclosure">
        <div className="grid" data-testid="disclosures">
          <Disclosure summary="More options">
            <p>Shown when opened. Closed by default.</p>
          </Disclosure>
          <Disclosure technical summary="Technical details">
            <pre className="m-0 overflow-x-auto rounded-md border border-border bg-inset px-inset-md py-inset-sm font-mono text-caption">{"code  provider.unreachable\nrun   run_01HZX4"}</pre>
          </Disclosure>
          <Disclosure bare summary="Change log (bare: no rule above)">
            <p>Added a tool. Changed the instructions.</p>
          </Disclosure>
        </div>
      </Section>
      <Section title="Activity list">
        <ActivityList
          aria-label="What the run did"
          data-testid="activity"
          items={[
            { id: "start", state: "done", label: "Starting", time: "10:32:01", dateTime: "2026-12-12T10:32:01Z" },
            { id: "think", state: "done", label: "Thinking", time: "1.2 s" },
            { id: "tool", state: "current", label: "Using files.list" },
            { id: "answer", state: "pending", label: "Answer" },
          ]}
        />
        <ActivityList
          inline
          aria-label="What the failed run did"
          items={[
            { id: "start", state: "done", label: "Starting" },
            { id: "think", state: "failed", label: "Could not reach the model" },
          ]}
        />
        <ActivityList
          aria-label="What the waiting run did"
          data-testid="activity-needs-you"
          items={[
            { id: "start", state: "done", label: "Starting" },
            { id: "approve", state: "needs_you", label: "Approve the refund" },
            { id: "answer", state: "pending", label: "Answer" },
          ]}
        />
        <ActivityList
          inline
          aria-label="What the run a limit stopped did"
          data-testid="activity-timed-out"
          items={[
            { id: "start", state: "done", label: "Starting" },
            { id: "think", state: "timed_out", label: "Thinking · a limit stopped it here" },
          ]}
        />
        <ActivityList
          inline
          aria-label="What the cancelled run did"
          data-testid="activity-stopped"
          items={[
            { id: "start", state: "done", label: "Starting" },
            { id: "cancel", state: "stopped", label: "Cancelled" },
          ]}
        />
      </Section>
      <Section title="Segmented">
        <Segmented
          label="Send to"
          data-testid="segmented"
          value={target}
          onValueChange={setTarget}
          options={[
            { value: "published", label: "Published v3", icon: CircleCheck },
            { value: "draft", label: "Draft", icon: FilePen },
          ]}
        />
      </Section>
      <Section title="Switch row">
        <div className="grid gap-2" data-testid="switch-rows">
          <SwitchRow label="Only send email" hint="For a service that only sends." checked={sendOnly} onChange={(e) => setSendOnly(e.target.checked)} />
          <SwitchRow label="Saving a change" checked disabled busy onChange={() => {}} />
          <SwitchRow label="Unavailable, off" checked={false} disabled onChange={() => {}} />
          <SwitchRow label="Unavailable, on" checked disabled onChange={() => {}} />
        </div>
      </Section>
      <Section title="Lock line (panel head, row 2)">
        <div className="flex flex-wrap items-center gap-2" data-testid="lock-line">
          <LockLine message="Luis Romero is editing" takeOver={{ label: "Take over", onClick: () => toast({ title: "Taken over" }) }} />
        </div>
      </Section>
      <Section title="Form">
        <Form onSubmit={(e) => e.preventDefault()}>
          <Field label="Name" description="Shown to your team.">
            {(p) => <Input {...p} defaultValue="Ana" />}
          </Field>
          <Field label="Email" error="Enter a valid email address.">
            {(p) => <Input {...p} type="email" defaultValue="ana@" />}
          </Field>
          <Field label="Question" description="A multi-line field.">
            {(p) => <Textarea {...p} defaultValue="What is the capital of Peru?" />}
          </Field>
          <Field label="Fruit">
            {(p) => (
              <Select value={fruit} onValueChange={setFruit}>
                <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]} data-testid="fruit">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="apple">Apple</SelectItem>
                  <SelectItem value="pear">Pear</SelectItem>
                  <SelectItem value="plum">Plum</SelectItem>
                </SelectContent>
              </Select>
            )}
          </Field>
        </Form>
      </Section>
      <Section title="Choice cards and the create modal">
        <fieldset className="grid gap-2">
          <legend className="mb-stack-sm text-sm font-medium text-fg">How to start</legend>
          <div className="grid gap-2 sm:grid-cols-3" data-testid="choice-cards">
            <ChoiceCard name="gallery-way" checked={way === "assistant"} title="With the assistant" description="Describe it; the assistant builds it." onChange={() => setWay("assistant")} />
            <ChoiceCard name="gallery-way" checked={way === "blank"} title="Blank" description="An empty diagram to fill in." onChange={() => setWay("blank")} />
            <ChoiceCard name="gallery-way" checked={way === "template"} disabled title="From a template" description="Ask whoever runs OAF for permission to use templates." onChange={() => setWay("template")} />
          </div>
        </fieldset>
        <div>
          <Button variant="secondary" onClick={() => setCreating(true)}>
            Open create modal
          </Button>
        </div>
        {creating && (
          <CreateDialog
            title="New agent"
            description="Name it and pick how to start. You can change everything later."
            bodyLabel="New agent"
            onClose={() => setCreating(false)}
            onSubmit={() => setCreating(false)}
            footer={
              <>
                <Button variant="secondary" onClick={() => setCreating(false)}>
                  Cancel
                </Button>
                <Button type="submit">Create agent</Button>
              </>
            }
          >
            <Field label="Name" mark="(required)">
              {(p) => <Input {...p} required autoFocus />}
            </Field>
            <Field label="Short description" mark="(optional)">
              {(p) => <Textarea {...p} rows={2} />}
            </Field>
            <fieldset className="grid gap-2">
              <legend className="mb-stack-sm text-sm font-medium text-fg">How to start</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                <ChoiceCard name="gallery-modal-way" checked={way === "assistant"} title="With the assistant" description="Describe it; the assistant builds it." onChange={() => setWay("assistant")} />
                <ChoiceCard name="gallery-modal-way" checked={way === "blank"} title="Blank" description="An empty diagram to fill in." onChange={() => setWay("blank")} />
              </div>
            </fieldset>
          </CreateDialog>
        )}
      </Section>
      <Section title="Overlays">
        <div className="flex flex-wrap gap-2">
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="secondary">Open dialog</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogTitle>Rename agent</DialogTitle>
              <DialogDescription>Pick a name your team will recognise.</DialogDescription>
              <Field label="New name">{(p) => <Input {...p} />}</Field>
              <DialogFooter>
                <Button>Save</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="secondary">Open popover</Button>
            </PopoverTrigger>
            <PopoverContent>
              <p className="text-sm">Popover content.</p>
            </PopoverContent>
          </Popover>
          <Menu>
            <MenuTrigger asChild>
              <Button variant="secondary">Open actions</Button>
            </MenuTrigger>
            <MenuContent>
              <MenuItem onSelect={() => setMenuChoice("copy")}>Copy</MenuItem>
              <MenuItem onSelect={() => setMenuChoice("rename")}>Rename</MenuItem>
              <MenuItem disabled>Archive</MenuItem>
              <MenuItem disabledReason="Only an admin can delete it." onSelect={() => setMenuChoice("delete")}>
                Delete
              </MenuItem>
            </MenuContent>
          </Menu>
          <Tooltip content="Runs the agent once">
            <Button variant="secondary">Hover me</Button>
          </Tooltip>
          <Button variant="secondary" onClick={() => toast({ title: "Saved", body: "Your changes are live." })}>
            Show toast
          </Button>
        </div>
        {/* One toast per tone (feedback states, d-state system A), for browser checks. */}
        <div className="flex flex-wrap gap-2" data-testid="toast-tones">
          {TOAST_SAMPLES.map(({ tone, title }) => (
            <Button key={tone} size="sm" variant="secondary" onClick={() => toast({ tone, title })}>
              Toast: {tone}
            </Button>
          ))}
        </div>
        <p className="text-sm text-fg-muted" data-testid="menu-choice">
          Menu: {menuChoice}
        </p>
      </Section>
      <Section title="Agent picker (choose a published agent by name)">
        <AgentPickerDemo />
      </Section>
      <Section title="Section links (a page's sections, each at its own address)">
        <SectionLinks
          label="Settings sections"
          current="models"
          links={[
            { id: "general", href: "#general", label: "General" },
            { id: "models", href: "#models", label: "Models" },
            { id: "runs", href: "#runs", label: "Runs" },
            { id: "usage", href: "#usage", label: "Usage" },
            { id: "alerts", href: "#alerts", label: "Alerts" },
            { id: "notifications", href: "#notifications", label: "Notifications" },
            { id: "security", href: "#security", label: "Security" },
            { id: "danger", href: "#danger", label: "Delete workspace" },
          ]}
        />
      </Section>
      <Section title="Tabs">
        <Tabs defaultValue="one">
          <TabsList aria-label="Example tabs">
            <TabsTrigger value="one">Overview</TabsTrigger>
            <TabsTrigger value="two">Runs</TabsTrigger>
            <TabsTrigger value="three">Settings</TabsTrigger>
          </TabsList>
          <TabsContent value="one">Overview panel.</TabsContent>
          <TabsContent value="two">Runs panel.</TabsContent>
          <TabsContent value="three">Settings panel.</TabsContent>
        </Tabs>
      </Section>
      <Section title="Table">
        <Table>
          <TableCaption>Recent runs</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Run</TableHead>
              <TableHead>State</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>run_1</TableCell>
              <TableCell>
                <StatusBadge state="done" />
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>run_2</TableCell>
              <TableCell>
                <StatusBadge state="running" />
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
        {/* stack: rows become cards when the table's own box is under 600 px; this one sits in a 336 px box, so it shows as cards at any screen size */}
        <div className="max-w-panel-tight">
          <Table stack aria-label="Recent runs, stacked">
            <TableHeader>
              <TableRow>
                <TableHead>Run</TableHead>
                <TableHead>State</TableHead>
                <TableHead>Started</TableHead>
                <TableHead className="sr-only">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell slot="title">Daily news</TableCell>
                <TableCell slot="status">
                  <StatusBadge state="done" />
                </TableCell>
                <TableCell label="Started">09:00</TableCell>
                <TableCell slot="actions">
                  <Button size="sm" variant="secondary">
                    Open
                  </Button>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </Section>
      <Section title="Markdown">
        <div data-testid="gallery-markdown">
          <Markdown source={SAMPLE_ANSWER} />
        </div>
      </Section>
      <FeedbackNotices />
      <Section title="Illustrations (decorative LED line drawings, one tint each)">
        <ul data-testid="gallery-illustrations" className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-3">
          {ILLUSTRATION_NAMES.map((name) => (
            <li key={name} className="grid justify-items-center gap-stack-xs rounded-lg border border-border bg-surface p-3">
              <Illustration name={name} />
              <span className="font-mono text-caption text-fg-muted">{name}</span>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Patterns">
        <EditLockBanner holder="Ana" canTakeOver onTakeOver={() => toast({ title: "Taken over" })} />
        {/* A long unbroken name wraps inside the banner, as Banner's text does (oaf-ui#140). */}
        <EditLockBanner holder="Ximenabartolomeoconstantinopoulosmaximilianonaranjocastellanos" canTakeOver onTakeOver={() => toast({ title: "Taken over" })} />
        <DetailOnDemand summary={<span>Run run_1 finished.</span>} raw={{ id: "run_1", state: "done" }} />
        <ApiErrorMessage error={{ error: { code: "auth.forbidden", message: "x", message_key: "errors.auth.forbidden", details: {}, request_id: "req_1" } }} />
        <ApiErrorMessage error={uiError("ui.network_unreachable")} />
        <EmptyState titleKey="pages.agents.title" bodyKey="pages.agents.body" offerAssistant />
      </Section>
    </div>
  );
}

/**
 * Feedback states, the notices (approved 2026-12-20) where the browser checks and screenshots can reach
 * them: busy buttons of three variants, a control disabled with its reason, a form that shows its
 * ErrorSummary with two problems, every banner tone, the badge tones, the empty and no-match boxes and
 * the blocked look. The offline banner is the shell's own (this page is drawn inside the shell): cut the
 * browser's network to see it.
 */
function FeedbackNotices() {
  const [name, setName] = useState("");
  const [runs, setRuns] = useState("x");
  const form = useFormErrors<"name" | "runs">(() => ({
    name: name.trim() ? undefined : "Give the agent a name.",
    runs: /^\d+$/.test(runs) ? undefined : "Enter a number from 1 to 50.",
  }));
  return (
    <Section title="Feedback notices">
      <div className="flex flex-wrap items-start gap-2" data-shot="buttons">
        <Button busy busyLabel="Saving">
          Save changes
        </Button>
        <Button variant="secondary" busy busyLabel="Testing">
          Test key
        </Button>
        <Button variant="danger" busy busyLabel="Deleting">
          Delete agent
        </Button>
        <Button disabled>Disabled</Button>
        <Button disabledReason="Fix the fields with a problem first." data-testid="reasoned">
          Publish
        </Button>
      </div>
      <div className="grid gap-2" data-shot="banners">
        {(["info", "success", "warning", "danger", "activity", "offline", "online", "blocked", "empty"] as const).map((tone) => (
          <Banner key={tone} tone={tone} title={`Tone ${tone}`}>
            <p>The body of a {tone} banner.</p>
          </Banner>
        ))}
      </div>
      <div className="flex flex-wrap gap-2" data-shot="badges">
        <Badge tone="ok">Saved</Badge>
        <Badge tone="warning">Timed out</Badge>
        <Badge tone="danger">Failed</Badge>
        <Badge tone="activity">Importing</Badge>
        <Badge tone="needs-you">Needs you</Badge>
      </div>
      <div data-shot="form">
        <Form
          aria-label="Validation sample"
          onSubmit={(e) => {
            e.preventDefault();
            form.submit();
          }}
        >
          <ErrorSummary {...form.summary} />
          <Field label="Agent name" id={form.fieldId("name")} error={form.errors.name} announceError={form.announceFields}>
            {(c) => <Input {...c} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => form.blur("name")} />}
          </Field>
          <Field label="Runs a day" id={form.fieldId("runs")} error={form.errors.runs} announceError={form.announceFields}>
            {(c) => <Input {...c} value={runs} onChange={(e) => setRuns(e.target.value)} onBlur={() => form.blur("runs")} />}
          </Field>
          <Button type="submit" className="w-fit">
            Create
          </Button>
        </Form>
      </div>
      <div className="grid gap-2" data-shot="empty">
        <EmptyState illustration="agents" titleKey="pages.agents.title" bodyKey="pages.agents.body" />
        <NoMatch title='No agent matches "zzqx"' body="Try another word, or clear the search." onClearSearch={() => {}} />
      </div>
      <div data-shot="blocked">
        <BlockedState data-testid="gallery-blocked" word="Can't open" title="We can't find this agent, or you can't open it" hint="Check the link, or ask the person who shared it with you." actions={<CopyLinkButton />} />
      </div>
    </Section>
  );
}
