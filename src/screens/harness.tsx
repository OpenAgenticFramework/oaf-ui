// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** What a screen test needs: the real providers over `FakeApi`, and a signed-in variant. */
import { render } from "@testing-library/react";
import { StrictMode, Suspense, type ReactNode } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { Providers } from "../App";
import { FakeApi } from "../api/fake";
import { createQueryClient } from "../api/react";
import { SessionHolder } from "../api/session";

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
  return { session, ...result };
}
