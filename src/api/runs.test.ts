// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { forwardRun, type RunStatus } from "./runs";

const at = (status: RunStatus) => ({ status });

test("test_forward_run_keeps_a_run_where_it_got_to (oaf-ui#145, N5)", () => {
  // Nothing shown yet, or a read ahead of what is shown: the read as it is.
  expect(forwardRun(undefined, at("starting")).status).toBe("starting");
  expect(forwardRun(at("queued"), at("starting")).status).toBe("starting");
  expect(forwardRun(at("starting"), at("running")).status).toBe("running");
  expect(forwardRun(at("running"), at("waiting")).status).toBe("waiting");
  expect(forwardRun(at("waiting"), at("running")).status).toBe("running");
  // Behind what is shown: where it got to; a waiting run that is re-claimed is carrying on.
  expect(forwardRun(at("running"), at("starting")).status).toBe("running");
  expect(forwardRun(at("running"), at("queued")).status).toBe("running");
  expect(forwardRun(at("waiting"), at("starting")).status).toBe("running");
  expect(forwardRun(at("starting"), at("queued")).status).toBe("starting");
  // An ending is always the read.
  for (const end of ["succeeded", "failed", "cancelled", "timed_out"] as const) expect(forwardRun(at("running"), at(end)).status).toBe(end);
});

test("test_forward_run_keeps_the_rest_of_the_read", () => {
  const next = { status: "starting" as RunStatus, id: "run_1", started_at: "2026-12-16T03:00:00Z" };
  expect(forwardRun(at("running"), next)).toEqual({ ...next, status: "running" });
  expect(forwardRun(at("queued"), next)).toBe(next);
});
