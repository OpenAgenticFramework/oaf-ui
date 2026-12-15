// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Development-only gallery of every design-system component and pattern, inside the real shell over
 * FakeApi. The browser checks (e2e/ds.spec.ts) run axe, keyboard walks and viewports against it. It is
 * not part of the build (ds-gallery.html is not a build input), so its sample text is not translated.
 */
import { CircleAlert, CircleCheck, CircleDashed, FilePen, Pause } from "lucide-react";
import { useState } from "react";
import { uiError } from "../api/errors";
import { RUN_NODE_STATES } from "../ds/contrast";
import {
  Button,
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
  useToast,
} from "../ds/components";
import { ApiErrorMessage, Badge, DetailOnDemand, EditLockBanner, EmptyState, LockLine, Markdown, StatusBadge } from "../ds/patterns";

/** The gallery's sample answer: every block and inline piece `Markdown` draws, and what it refuses. */
const SAMPLE_ANSWER = [
  "# Tech · Saturday, December 12",
  "",
  "Five stories from the last 24 hours. What matters most to **Acme** comes first, *briefly*.",
  "",
  "1. **AI regulation.** The code of practice is out. [Source](https://example.test/ai)",
  "2. **Cybersecurity.** Update the router firmware today.",
  "   - Nested: tell remote workers.",
  "",
  "## Why it matters",
  "",
  "| Topic | Impact for Acme | Sources |",
  "|---|---|---|",
  "| AI regulation | Review the published agents before 2027 | 4 |",
  "| Cybersecurity | Tell remote workers | 3 |",
  "",
  "> Sources checked with `web_search`. ~~Unchecked figures~~ were left out.",
  "",
  "```",
  "curl https://example.test/v1/news?day=2026-12-12",
  "```",
  "",
  "---",
  "",
  "Raw HTML stays text: <b>not bold</b>; a [javascript: link](javascript:alert(1)) is its words; https://example.test/b is a link.",
].join("\n");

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
        </div>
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
            </MenuContent>
          </Menu>
          <Tooltip content="Runs the agent once">
            <Button variant="secondary">Hover me</Button>
          </Tooltip>
          <Button variant="secondary" onClick={() => toast({ title: "Saved", body: "Your changes are live." })}>
            Show toast
          </Button>
        </div>
        <p className="text-sm text-fg-muted" data-testid="menu-choice">
          Menu: {menuChoice}
        </p>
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
      <Section title="Patterns">
        <EditLockBanner holder="Ana" canTakeOver onTakeOver={() => toast({ title: "Taken over" })} />
        <DetailOnDemand summary={<span>Run run_1 finished.</span>} raw={{ id: "run_1", state: "done" }} />
        <ApiErrorMessage error={{ error: { code: "auth.forbidden", message: "x", message_key: "errors.auth.forbidden", details: {}, request_id: "req_1" } }} />
        <ApiErrorMessage error={uiError("ui.network_unreachable")} />
        <EmptyState titleKey="pages.agents.title" bodyKey="pages.agents.body" offerAssistant />
      </Section>
    </div>
  );
}
