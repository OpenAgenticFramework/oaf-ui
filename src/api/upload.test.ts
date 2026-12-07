// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import createClient from "openapi-fetch";
import type { ApiClient } from "./client";
import { FakeApi } from "./fake";
import type { paths } from "./paths";
import { uploadFile } from "./upload";

/** The generated client over the fake, signed in with a token the fake minted. */
function client(fake: FakeApi): ApiClient {
  const token = fake.mintToken();
  return createClient<paths>({ baseUrl: fake.baseUrl, fetch: fake.fetch, headers: { authorization: `Bearer ${token}` } });
}

test("an_upload_answers_the_stored_file_through_its_signed_link", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Bot");
  const stored = await uploadFile(client(fake), { kind: "agent", id: agent.id }, new File(["%PDF"], "a.pdf", { type: "application/pdf" }));
  expect(stored.state).toBe("stored");
  const put = fake.requests.find((r) => r.method === "PUT")!;
  expect(put.path).toBe(`/v1/files/${stored.id}/content`);
  expect([put.query.get("link"), put.query.get("secret"), put.query.get("sig")]).toEqual([`lnk_up_${stored.id}`, "fake-secret", "fake-sig"]);
  expect(put.body).toBe("%PDF");
});

test("a_file_not_stored_after_its_upload_is_refused_not_handed_on", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Bot");
  fake.on("PUT", "/v1/files/fil_1/content", () =>
    new Response(JSON.stringify({ ...fake.files.get("fil_1")!, state: "pending" }), { status: 200, headers: { "content-type": "application/json" } }),
  );
  await expect(uploadFile(client(fake), { kind: "agent", id: agent.id }, new File(["x"], "a.pdf", { type: "application/pdf" }))).rejects.toMatchObject({
    error: { code: "file.not_uploaded", message_key: "errors.file.not_uploaded" },
  });
});

test("an_answer_that_is_not_this_files_upload_link_is_not_followed", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Bot");
  fake.on("POST", "/v1/files", () =>
    new Response(
      JSON.stringify({
        file: { id: "fil_9", owner: { kind: "agent", id: agent.id }, name: "a.pdf", content_type: "application/pdf", size: 1, state: "pending", pinned: false, expires_at: null, created_at: "2026-11-18T00:00:00Z" },
        upload: { url: "http://api.test/v1/files/fil_other/content?link=l&secret=s&sig=g", expires_at: "2026-11-18T00:15:00Z" },
      }),
      { status: 201, headers: { "content-type": "application/json" } },
    ),
  );
  await expect(uploadFile(client(fake), { kind: "agent", id: agent.id }, new File(["x"], "a.pdf", { type: "application/pdf" }))).rejects.toMatchObject({
    error: { code: "file.link_invalid" },
  });
  expect(fake.requests.some((r) => r.method === "PUT")).toBe(false);
});
