// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The extension packages read (oaf-ui#10): an item that names no package is not counted, a `null`
 * does not throw during render, and a read that stopped at the page cap says so, so the assistant
 * gate never draws "absent" from a partial list.
 */
import { screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import Home from "../home/Home";
import Connections from "./Connections";
import { readPages } from "./data";

type Item = Record<string, unknown> | null;

const pkg = (name: string): Record<string, unknown> => ({
  id: `pkg_${name}`,
  package: name,
  publisher: name.split("/")[0],
  version: "1.0.0",
  scope: "installation",
  manifest: {},
  tools: [],
  signer: { publisher: name.split("/")[0], key_id: "k", root_fingerprint: "SHA256:x" },
  installed_by: "usr_operator",
  installed_at: "2026-01-01T00:00:00Z",
});

/** The packages list answering every read with `pages` in turn, the last one ending the list. */
function answerWith(fake: FakeApi, pages: { items: Item[]; next_cursor?: string }[]): () => number {
  let reads = 0;
  fake.on(
    "GET",
    "/v1/extension-packages",
    () => {
      const page = pages[Math.min(reads, pages.length - 1)];
      reads += 1;
      return new Response(JSON.stringify({ next_cursor: null, ...page }), { status: 200, headers: { "content-type": "application/json" } });
    },
    Infinity,
  );
  return () => reads;
}

test("readPages leaves out an item that names no package and one that is null, and says the list was complete", async () => {
  const keep = (item: unknown) => typeof item === "object" && item !== null && typeof (item as { package?: unknown }).package === "string";
  const read = await readPages<unknown>(async () => ({ data: { items: [{}, null, { package: "oaf/assistant" }], next_cursor: null } }), keep);
  expect(read).toEqual({ items: [{ package: "oaf/assistant" }], truncated: false });
});

test("readPages says so when it stops at the page cap with pages left", async () => {
  let calls = 0;
  const read = await readPages<number>(async () => ({ data: { items: [++calls], next_cursor: "more" } }));
  expect(read.truncated).toBe(true);
  expect(read.items).toHaveLength(10);
  expect(calls).toBe(10);
});

test("readPages is complete when the last page lands exactly on the cap", async () => {
  let calls = 0;
  const read = await readPages<number>(async () => ({ data: { items: [++calls], next_cursor: calls === 10 ? null : "more" } }));
  expect(read).toMatchObject({ truncated: false });
  expect(read.items).toHaveLength(10);
});

test("the Extensions list skips a null item and an item without a package instead of throwing", async () => {
  const fake = new FakeApi();
  answerWith(fake, [{ items: [null, {}, pkg("acme/tools")] }]);
  await renderSignedIn(fake, () => <Connections path="/connections/extensions" />);
  expect(await screen.findByText("acme/tools")).toBeVisible();
  expect(screen.getAllByRole("listitem").filter((li) => li.textContent?.includes("Installed"))).toHaveLength(1);
});

test("the Extensions list with only unusable items reads as empty", async () => {
  const fake = new FakeApi();
  answerWith(fake, [{ items: [null, {}] }]);
  await renderSignedIn(fake, () => <Connections path="/connections/extensions" />);
  expect(await screen.findByText("No extensions installed")).toBeVisible();
});

test("the assistant gate finds oaf/assistant past a null item and one without a package", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  answerWith(fake, [{ items: [null, {}, pkg("oaf/assistant")] }]);
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText(/Question 1 of at most 5/)).toBeVisible();
  expect(screen.queryByText("The assistant isn't part of this version")).toBeNull();
});

test("a list that holds only unusable items still reads as absent, the install lacks the package", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  answerWith(fake, [{ items: [null, {}] }]);
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText("The assistant isn't part of this version")).toBeVisible();
});

test("a list cut at the page cap without oaf/assistant does not say the version lacks it", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  const reads = answerWith(fake, [{ items: [pkg("acme/tools")], next_cursor: "more" }]);
  await renderSignedIn(fake, () => <Home />);
  // The walk stopped at the cap: the package may be on a later page, so the wizard is left alone.
  expect(await screen.findByText(/Question 1 of at most 5/)).toBeVisible();
  expect(reads()).toBe(10);
  expect(screen.queryByText("The assistant isn't part of this version")).toBeNull();
});

test("oaf/assistant found on a page before the cap is installed even when the list was cut", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  answerWith(fake, [{ items: [pkg("oaf/assistant")], next_cursor: "more" }, { items: [pkg("acme/tools")], next_cursor: "more" }]);
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText(/Question 1 of at most 5/)).toBeVisible();
  expect(screen.queryByText("The assistant isn't part of this version")).toBeNull();
});
