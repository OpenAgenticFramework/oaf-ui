// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The `test` every spec uses: Playwright's, plus the harness fake's shape guard (reviews #284 P2-B and #285 P3). Each
 * row or event the fake refuses is sent to the test as it happens (the harness calls `__oafReportShapeRefusal`, a
 * binding of the browser context), so a refusal on a page the test then reloaded, left or closed still fails it, with
 * the guard's message. On by default, for every spec; a spec that checks the guard itself expects refusals instead
 * (`expectShapeRefusals`).
 */
import { expect, test as base } from "@playwright/test";

export * from "@playwright/test";

export const test = base.extend<{ expectShapeRefusals: boolean; shapeRefusals: string[] }>({
  expectShapeRefusals: [false, { option: true }],
  shapeRefusals: [
    async ({ context, expectShapeRefusals }, use) => {
      const refused: string[] = [];
      await context.exposeBinding("__oafReportShapeRefusal", (_source, message: unknown) => {
        refused.push(String(message));
      });
      await use(refused);
      if (expectShapeRefusals) expect(refused.length, "the fake refused no shape").toBeGreaterThan(0);
      else expect(refused, "the fake refused a shape the API never sends").toEqual([]);
    },
    { auto: true },
  ],
});
