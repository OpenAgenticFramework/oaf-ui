// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Pages a service may answer and the fake does not: a page with fewer rows than asked for, or none at
 * all, that still carries a `next_cursor`. oaf-api answers them where it filters what the caller may
 * see after reading the rows (`listAgents`, `listConnections`). Each helper scripts one list route of
 * a `FakeApi`; the rows themselves are the fake's own, read through `answerUnheld`.
 */
import type { FakeApi } from "../api/fake";

type Recorded = Parameters<FakeApi["answerUnheld"]>[0];

type Page = { items: unknown[]; next_cursor?: string | null };

const READS = 100;

/** `req` as the fake would read it from the start: the recorded request keeps the cursor it was sent. */
function fromTheStart(req: Recorded): Recorded {
  const query = new URLSearchParams(req.query);
  query.delete("cursor");
  return { ...req, query };
}

function pageResponse(page: Page): Response {
  return new Response(JSON.stringify(page), { headers: { "content-type": "application/json" } });
}

/**
 * `GET path` answers `empties` pages with no rows and a cursor before the real first page (`Infinity`:
 * never anything else). A cursor the fake minted itself is answered as the fake answers it.
 */
export function emptyPagesFirst(fake: FakeApi, path: string, empties = 1): void {
  fake.on(
    "GET",
    path,
    async (req) => {
      const at = req.query.get("cursor");
      const step = at === null ? 0 : Number(/^empty_(\d+)$/.exec(at)?.[1] ?? NaN);
      if (Number.isNaN(step)) return fake.answerUnheld(req);
      if (step < empties) return pageResponse({ items: [], next_cursor: `empty_${step + 1}` });
      return fake.answerUnheld(fromTheStart(req));
    },
    READS,
  );
}

/**
 * `GET path`'s first page holds only its first row, with a cursor to the rest; following that cursor
 * answers the fake's first page without that row.
 */
export function shortFirstPage(fake: FakeApi, path: string): void {
  fake.on(
    "GET",
    path,
    async (req) => {
      const at = req.query.get("cursor");
      if (at !== null && at !== "short_rest") return fake.answerUnheld(req);
      const real = (await (await fake.answerUnheld(fromTheStart(req))).json()) as Page;
      return at === null ? pageResponse({ items: real.items.slice(0, 1), next_cursor: "short_rest" }) : pageResponse({ items: real.items.slice(1), next_cursor: real.next_cursor ?? null });
    },
    READS,
  );
}

/** The cursors `GET path` was read with, in order (`null`: from the start). */
export function cursorsRead(fake: FakeApi, path: string): (string | null)[] {
  return fake.requestsTo(path, "GET").map((r) => r.query.get("cursor"));
}
