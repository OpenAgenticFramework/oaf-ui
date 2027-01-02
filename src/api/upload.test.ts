// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import createClient from "openapi-fetch";
import type { ApiClient } from "./client";
import { FakeApi } from "./fake";
import type { paths } from "./paths";
import { uploadFile, uploadRetryHelps, type ReservedUpload } from "./upload";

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

test("a_stopped_upload_is_carried_on_with_a_fresh_link_for_the_same_reservation", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Bot");
  const file = new File(["%PDF"], "a.pdf", { type: "application/pdf" });
  fake.failNext("PUT", "/v1/files/fil_1/content", 503, "service.unavailable");
  let reserved: ReservedUpload | null = null;
  await expect(uploadFile(client(fake), { kind: "agent", id: agent.id }, file, { onReserved: (r) => (reserved = r) })).rejects.toBeTruthy();
  expect(reserved!.meta.id).toBe("fil_1");
  expect(reserved!.file).toBe(file);

  const stored = await uploadFile(client(fake), { kind: "agent", id: agent.id }, file, { resume: reserved });
  expect(stored).toMatchObject({ id: "fil_1", state: "stored" });
  // One reservation, and the retry's link came from createUploadLink.
  expect(fake.requestsTo("/v1/files", "POST")).toHaveLength(1);
  expect(fake.requestsTo("/v1/files/fil_1/upload-link", "POST")).toHaveLength(1);
});

test("a_reservation_of_another_picked_file_is_not_carried_on", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Bot");
  const first = new File(["%PDF"], "a.pdf", { type: "application/pdf" });
  fake.failNext("PUT", "/v1/files/fil_1/content", 503, "service.unavailable");
  let reserved: ReservedUpload | null = null;
  await expect(uploadFile(client(fake), { kind: "agent", id: agent.id }, first, { onReserved: (r) => (reserved = r) })).rejects.toBeTruthy();
  const stored = await uploadFile(client(fake), { kind: "agent", id: agent.id }, new File(["%PDF"], "b.pdf", { type: "application/pdf" }), { resume: reserved });
  expect(stored.id).toBe("fil_2");
  expect(fake.requestsTo("/v1/files/fil_1/upload-link", "POST")).toHaveLength(0);
});

test("bytes_that_arrived_after_all_answer_the_stored_file_on_retry", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Bot");
  const file = new File(["%PDF"], "a.pdf", { type: "application/pdf" });
  let reserved: ReservedUpload | null = null;
  // The answer was lost, but the bytes were stored.
  fake.on("PUT", "/v1/files/fil_1/content", () => {
    fake.files.get("fil_1")!.state = "stored";
    return new Response(JSON.stringify({ error: { code: "service.unavailable", message: "x", message_key: "errors.service.unavailable", details: {}, request_id: "r" } }), { status: 503, headers: { "content-type": "application/json" } });
  });
  await expect(uploadFile(client(fake), { kind: "agent", id: agent.id }, file, { onReserved: (r) => (reserved = r) })).rejects.toBeTruthy();
  const stored = await uploadFile(client(fake), { kind: "agent", id: agent.id }, file, { resume: reserved });
  expect(stored).toMatchObject({ id: "fil_1", state: "stored" });
});

test("an_upload_another_link_is_still_finishing_says_so_instead_of_already_uploaded", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Bot");
  const file = new File(["%PDF"], "a.pdf", { type: "application/pdf" });
  fake.failNext("PUT", "/v1/files/fil_1/content", 503, "service.unavailable");
  let reserved: ReservedUpload | null = null;
  await expect(uploadFile(client(fake), { kind: "agent", id: agent.id }, file, { onReserved: (r) => (reserved = r) })).rejects.toBeTruthy();
  // Another live link holds the claim: the service answers already uploaded while the file is still pending.
  fake.failNext("POST", "/v1/files/fil_1/upload-link", 409, "file.already_uploaded");
  await expect(uploadFile(client(fake), { kind: "agent", id: agent.id }, file, { resume: reserved })).rejects.toMatchObject({
    error: { code: "file.upload_finishing", message_key: "errors.file.upload_finishing" },
  });
});

test("a_refusal_for_the_file_s_size_is_not_one_a_retry_helps", () => {
  const body = (code: string) => ({ error: { code, message: code, message_key: code, details: {}, request_id: "r" } });
  expect(uploadRetryHelps(body("file.too_large"))).toBe(false);
  expect(uploadRetryHelps(body("file.size_mismatch"))).toBe(false);
  expect(uploadRetryHelps(body("service.unavailable"))).toBe(true);
  expect(uploadRetryHelps(body("file.link_invalid"))).toBe(true);
});
