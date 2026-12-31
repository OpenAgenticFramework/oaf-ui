// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * oaf-ui#156 (R2a): a page of waiting rows does not ask for every row's open request every 10 s. A row
 * asks again only while it is in view, each wait longer than the last, and once more when it comes back
 * into view with an answer that has gone stale. The first wait is shortened (`rowPollMs`) so the clock
 * is the real one.
 */
import { act, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import { OPEN_ACTION_BACKOFF_CAP, OPEN_ACTION_REFRESH_MS, spacedWaitMs } from "./conversationRun";
import { RunsTable } from "./RunsList";

const BASE = 25;

/** A controllable IntersectionObserver, driven per row: `place(runId, true)` says that row is in view. */
let observers: { cb: IntersectionObserverCallback; el?: Element; disconnected: boolean }[] = [];
class FakeObserver {
  private entry: (typeof observers)[number];
  constructor(cb: IntersectionObserverCallback) {
    this.entry = { cb, disconnected: false };
    observers.push(this.entry);
  }
  observe(el: Element) {
    this.entry.el = el;
  }
  disconnect() {
    this.entry.disconnected = true;
  }
  unobserve() {}
  takeRecords() {
    return [];
  }
}
function place(runId: string, isIntersecting: boolean) {
  act(() => {
    for (const o of observers) {
      if (o.disconnected || !o.el?.closest(`[data-run-id="${runId}"]`)) continue;
      o.cb([{ isIntersecting, target: o.el } as IntersectionObserverEntry], {} as IntersectionObserver);
    }
  });
}

beforeEach(() => {
  observers = [];
  vi.stubGlobal("IntersectionObserver", FakeObserver);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const asked = (fake: FakeApi, runId: string) => fake.requestsTo("/v1/pending-actions", "GET").filter((r) => r.query.get("run_id") === runId).length;
const sleep = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

test("the wait between reads of a row doubles from the base and stops at the cap", () => {
  const base = OPEN_ACTION_REFRESH_MS;
  expect([0, 1, 2, 3, 4, 5, 6, 40].map((reads) => spacedWaitMs(reads))).toEqual([base, base, 2 * base, 4 * base, OPEN_ACTION_BACKOFF_CAP * base, OPEN_ACTION_BACKOFF_CAP * base, OPEN_ACTION_BACKOFF_CAP * base, OPEN_ACTION_BACKOFF_CAP * base]);
  expect(spacedWaitMs(3, 100)).toBe(400);
});

test("a waiting row out of view is not asked again, and one in view is, less often each time", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const { runId: near } = fake.plantWaitingRun({ agentId: agent.id });
  const { runId: far } = fake.plantWaitingRun({ agentId: agent.id });
  await renderSignedIn(fake, () => <RunsTable rowPollMs={BASE} />);
  await waitFor(() => expect(document.querySelectorAll("[data-run-id]")).toHaveLength(2));
  // Each row is read once as it appears.
  await waitFor(() => {
    expect(asked(fake, near)).toBeGreaterThanOrEqual(1);
    expect(asked(fake, far)).toBeGreaterThanOrEqual(1);
  });

  place(far, false);
  await sleep(BASE * 2);
  const farBefore = asked(fake, far);
  const nearBefore = asked(fake, near);
  await sleep(BASE * 24);

  // Out of view: not asked again. In view: asked again, but with the waits doubling (25, 50, 100, 150...)
  // far fewer times than every 25 ms would be (about 24 in this span).
  expect(asked(fake, far)).toBe(farBefore);
  const nearReads = asked(fake, near) - nearBefore;
  expect(nearReads).toBeGreaterThanOrEqual(1);
  expect(nearReads).toBeLessThanOrEqual(8);
});

test("a row that comes back into view after a while is asked again once", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const { runId: run } = fake.plantWaitingRun({ agentId: agent.id });
  await renderSignedIn(fake, () => <RunsTable rowPollMs={BASE} />);
  await waitFor(() => expect(asked(fake, run)).toBeGreaterThanOrEqual(1));

  place(run, false);
  await sleep(BASE);
  const before = asked(fake, run);
  await sleep(BASE * 6);
  expect(asked(fake, run)).toBe(before);

  place(run, true);
  await waitFor(() => expect(asked(fake, run)).toBeGreaterThan(before));
  // The status of a waiting row is still the badge, in view or not.
  expect(screen.getAllByText(/Needs you|Waiting|Working/).length).toBeGreaterThan(0);
});
