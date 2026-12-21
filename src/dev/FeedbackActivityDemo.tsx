// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/* Development page: the samples' own words are fixtures, not product copy. */
import { CircleCheck, CircleX, Inbox } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "../ds/components/button";
import { CanvasLegend } from "../ds/canvas/CanvasLegend";
import { ActivityList } from "../ds/patterns/ActivityList";
import { DrawIcon } from "../ds/patterns/DrawIcon";
import { Loading, LoadingBar, LoadingLabel, RouteFallback, Skeleton } from "../ds/patterns/Loading";
import { ProgressBar } from "../ds/patterns/ProgressBar";
import { StatusBadge } from "../ds/patterns/StatusBadge";
import { ThinkingDots } from "../ds/patterns/ThinkingDots";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-h`} data-section={id} className="grid gap-stack-sm rounded-lg border border-border bg-surface p-4">
      <h2 id={`${id}-h`} className="text-base font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

const STEPS = [
  { value: 0.12, step: 1 },
  { value: 0.38, step: 2 },
  { value: 0.62, step: 3 },
  { value: 1, step: 4 },
];

export function FeedbackActivityDemo() {
  const [replay, setReplay] = useState(0);
  const [progress, setProgress] = useState(2);
  const [loadKey, setLoadKey] = useState(0);
  const p = STEPS[progress];
  return (
    <main className="mx-auto grid max-w-content gap-stack-md bg-page p-6 text-fg">
      <h1 className="text-title font-semibold">Feedback states: activity and status</h1>
      <div className="flex flex-wrap gap-inline-sm">
        <Button variant="secondary" size="sm" onClick={() => setReplay((n) => n + 1)}>
          Replay arrivals
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setProgress((n) => (n + 1) % STEPS.length)}>
          Next step
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setLoadKey((n) => n + 1)}>
          Load again
        </Button>
      </div>

      <Section id="badges" title="StatusBadge">
        <div className="flex flex-wrap items-center gap-inline-sm" key={replay}>
          <StatusBadge state="waiting" look="queued" />
          <StatusBadge state="waiting" look="starting" />
          <StatusBadge state="running" label="Working" />
          <StatusBadge state="waiting_for_person" label="Needs you" />
          <StatusBadge state="done" arrived />
          <StatusBadge state="failed" arrived />
          <StatusBadge state="failed" look="timed_out" arrived />
          <StatusBadge state="waiting" />
          <StatusBadge state="skipped" />
        </div>
      </Section>

      <Section id="thinking" title="ThinkingDots">
        <p className="m-0 font-medium text-activity">
          Thinking
          <ThinkingDots />
        </p>
        <p className="m-0 font-medium text-activity">
          Working on it
          <ThinkingDots />
        </p>
      </Section>

      <Section id="loading" title="Loading">
        <div className="relative rounded-md border border-border p-3" key={loadKey}>
          <Loading
            thing="agents"
            onRetry={() => setLoadKey((n) => n + 1)}
            skeleton={
              <div className="grid gap-stack-xs">
                <Skeleton className="h-3 w-2/3" />
                <Skeleton className="h-3 w-1/2" />
                <Skeleton className="h-16 w-full" />
              </div>
            }
          />
        </div>
        <div className="relative h-10 rounded-md border border-border" data-sample="route-fallback">
          <RouteFallback />
        </div>
        <LoadingBar />
        <LoadingLabel thing="runs" />
      </Section>

      <Section id="progress" title="ProgressBar">
        <ProgressBar label="Migrating the copy" value={p.value} step={p.step} total={STEPS.length} />
      </Section>

      <Section id="draw" title="DrawIcon">
        <div className="flex items-center gap-inline-md" key={replay}>
          <DrawIcon icon={CircleCheck} className="size-6 text-success" />
          <DrawIcon icon={CircleX} className="size-6 text-danger" />
          <DrawIcon icon={Inbox} illustrate className="size-10 text-empty" />
        </div>
      </Section>

      <Section id="activity" title="ActivityList">
        <ActivityList
          aria-label="Run milestones"
          items={[
            { id: "1", state: "done", label: "Starting", time: "10:32" },
            { id: "2", state: "done", label: "Used web search", time: "10:33" },
            { id: "3", state: "current", label: "Thinking" },
            { id: "4", state: "failed", label: "Used files.list" },
            { id: "5", state: "pending", label: "Answer" },
          ]}
        />
      </Section>

      <Section id="legend" title="CanvasLegend">
        <CanvasLegend
          roles={["start", "agent"]}
          states={["waiting", "running", "waiting_for_person", "done", "failed", "skipped"]}
          stateLabels={{ running: "Working", waiting_for_person: "Needs you" }}
          looks={["starting", "queued", "timed_out"]}
          edges={["passed", "running", "failed"]}
          align="start"
          placement="inline"
        />
      </Section>
    </main>
  );
}
