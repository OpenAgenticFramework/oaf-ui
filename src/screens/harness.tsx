// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** What a screen test needs: the real providers over `FakeApi`, and a signed-in variant. */
import { act, render } from "@testing-library/react";
import { StrictMode, Suspense, type ReactNode } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { Providers } from "../App";
import { FakeApi } from "../api/fake";
import { createQueryClient } from "../api/react";
import { SessionHolder } from "../api/session";
import { outsideAct, settleLazyLoads, takePending, turn } from "../testing/lazyLoads";

/** The query client the providers for `fake` were given, so a test can act as the shell does. */
const clients = new WeakMap<FakeApi, QueryClient>();

export function queryClientOf(fake: FakeApi): QueryClient {
  const client = clients.get(fake);
  if (!client) throw new Error("render the screen for this fake first");
  return client;
}

/**
 * Hands `fake`'s screens a query client the test prepared, before the first render: how a test
 * models a cache that already holds an answer the server no longer gives.
 */
export function provideQueryClient(fake: FakeApi, client: QueryClient): void {
  clients.set(fake, client);
}

export function newSession(fake: FakeApi): SessionHolder {
  return new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
}

/** Renders `ui` with a session holder over `fake`. Signed out unless `fake` was built signed in. */
export function renderScreen(fake: FakeApi, ui: (session: SessionHolder) => ReactNode) {
  const session = newSession(fake);
  const result = render(
    <StrictMode>
      <Mounted fake={fake} session={session}>
        {ui(session)}
      </Mounted>
    </StrictMode>,
  );
  return { session, ...result };
}

/**
 * **StrictMode wraps the render, not the inside of this component**, and the difference is not
 * cosmetic: with it *inside*, removing the guard that sends a one-time token once left the count at
 * one, and a mutation sweep read that as a test holding a guard it was not holding. At the root of
 * the render it double-invokes the effect, the duplicate appears, and the test fails as it should.
 * The browser harness has it at its own root, which is what this now models.
 */
function Mounted({ fake, session, children }: { fake: FakeApi; session: SessionHolder; children: ReactNode }) {
  const queryClient = clients.get(fake) ?? createQueryClient();
  clients.set(fake, queryClient);
  return (
    <Providers session={session} queryClient={queryClient}>
      <Suspense fallback={null}>{children}</Suspense>
    </Providers>
  );
}

/** Rounds of the wait below before it gives up on a screen that never goes quiet (one that polls). */
const SETTLE_ROUNDS = 20;

/** Whether a read that is not a poll is in flight: a poll is always about to start again, so it is never "done". */
function reading(client: QueryClient): boolean {
  return client.getQueryCache().findAll({ fetchStatus: "fetching" }).some((q) => !q.observers.some((o) => o.options.refetchInterval));
}

/**
 * Waits until the screen has what its first reads ask for: no lazy module is loading and no read is
 * in flight, for two turns in a row. Modules the screen asks for only once a read has answered (its
 * tabs, say) are the reason: they start after the first wait would have begun.
 *
 * Under a loaded runner a screen's cold start takes more than the second a `waitFor` gives, so the
 * first assertion failed on a screen that was only slow. Waiting here moves that cost out of the
 * assertions and counts it in work done rather than time. A screen that polls is never idle for long,
 * so the wait is bounded by rounds, and then hands over as it would have before.
 */
export async function settleScreen(client: QueryClient): Promise<void> {
  for (let round = 0, quiet = 0; round < SETTLE_ROUNDS && quiet < 2; round++) {
    await settleLazyLoads();
    await turn();
    quiet = takePending().length === 0 && !reading(client) ? quiet + 1 : 0;
  }
}

/**
 * Lets React finish everything the screen has to render, however long that takes, before the test
 * reads it. For a page heavy enough that drawing it once is more than a wait's second on a loaded
 * runner (the agent page: a canvas, a panel and every section, twice under StrictMode). It is not the
 * default: finishing every part of a page is more than most tests need, and a screen that polls
 * keeps this busy, so the loop is bounded.
 */
export async function renderFully(fake: FakeApi): Promise<void> {
  const client = queryClientOf(fake);
  for (let round = 0, quiet = 0; round < SETTLE_ROUNDS && quiet < 2; round++) {
    await settleLazyLoads();
    await act(async () => {});
    await outsideAct(turn);
    quiet = takePending().length === 0 && !reading(client) ? quiet + 1 : 0;
  }
}

/**
 * A screen's markup for comparing two renders: each drawing (`Illustration`) holds ids of its own, unique per
 * render, so they are written alike; everything else stays as drawn.
 */
export function markupOf(element: Element): string {
  return element.innerHTML.replace(/oaf-ill-[A-Za-z0-9_]+/g, "oaf-ill");
}

/** The same, with the session resumed from the refresh cookie first (a signed-in screen). */
export async function renderSignedIn(fake: FakeApi, ui: (session: SessionHolder) => ReactNode) {
  const session = newSession(fake);
  await session.resume();
  const result = render(
    <StrictMode>
      <Mounted fake={fake} session={session}>
        {ui(session)}
      </Mounted>
    </StrictMode>,
  );
  await settleScreen(queryClientOf(fake));
  return { session, ...result };
}
