// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * ADR 0008 *What this does not settle*: a 300-node graph on the run view's canvas, fed 50 run events a
 * second for 60 seconds. Records every animation frame's time and writes the percentiles to
 * `measurements/canvas-large-graph.<build>.json`; the target is p95 at or under 50 ms. The written record is
 * `measurements/canvas-large-graph.md`.
 *
 *   MEASURE_SECONDS=60 MEASURE_RATE=50 pnpm exec playwright test --config measurements/playwright.config.ts
 */
import { writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const SECONDS = Number(process.env.MEASURE_SECONDS ?? 60);
const RATE = Number(process.env.MEASURE_RATE ?? 50);
const REDUCED = process.env.MEASURE_REDUCED_MOTION === "1";

function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

test("canvas_large_graph_frame_time", async ({ page, browserName }) => {
  if (REDUCED) await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/ds-gallery.html?canvas_perf");
  await expect(page.locator(".react-flow__node")).toHaveCount(300, { timeout: 60_000 });
  const result = await page.evaluate(
    ({ seconds, perSecond }) => (window as unknown as { __oafPerf: { run(o: { seconds: number; perSecond: number }): Promise<{ frames: number[]; events: number; nodes: number }> } }).__oafPerf.run({ seconds, perSecond }),
    { seconds: SECONDS, perSecond: RATE },
  );
  const sorted = [...result.frames].sort((a, b) => a - b);
  const summary = {
    browser: browserName,
    nodes: result.nodes,
    seconds: SECONDS,
    events_per_second_asked: RATE,
    events_applied: result.events,
    reduced_motion: REDUCED,
    build: process.env.MEASURE_DEV === "1" ? "development" : "production",
    frames: sorted.length,
    frame_ms: {
      p50: +percentile(sorted, 50).toFixed(1),
      p95: +percentile(sorted, 95).toFixed(1),
      p99: +percentile(sorted, 99).toFixed(1),
      max: +sorted[sorted.length - 1].toFixed(1),
    },
    over_50ms: sorted.filter((f) => f > 50).length,
  };
  writeFileSync(new URL(`./canvas-large-graph.${summary.build}.json`, import.meta.url), JSON.stringify(summary, null, 2) + "\n");
  console.log(JSON.stringify(summary));
  expect(summary.nodes).toBe(300);
});
