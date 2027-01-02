// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The profile's knowledge section (oaf-ui#15) over `FakeApi`: the mode, vectors and the plain
 * text-only reason; per-source status and tokens; adding text, a file and a web page as the lock
 * holder; and the section read-only for everyone else.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { uploadLinkQuery } from "../../api/upload";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { knowledgeSearch, pageRanges, type AgentKnowledge } from "./KnowledgeSection";
import { AUTOSAVE, allSaved, openSection, fillIn } from "./agentPageTest";

afterEach(() => window.history.pushState(null, "", "/"));

const FAST = { pollMs: 5, knowledgePollMs: 10, lockRenewMs: 40, lockPollMs: 25, ...AUTOSAVE };

/**
 * Opening a draft takes no lock (oaf-ui#112), and there is no Edit to choose (slice C3b): the section
 * is open to change while the lock is free, and adding or removing a source takes it first. Knowledge is in
 * Configuration, which the list of Edit sections pushes (agent-detail-4).
 */
async function startEditing() {
  await openSection(userEvent.setup(), "Configuration");
  await screen.findByTestId("knowledge-section");
}

async function openDraft(fake: FakeApi, name = "Open draft") {
  const agent = fake.draftAgent(name);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await startEditing();
  return agent;
}

const section = () => within(screen.getByTestId("knowledge-section"));

test("knowledge_shows_mode_and_text_only_reason", async () => {
  const fake = new FakeApi();
  fake.embeddingModel = null;
  const agent = fake.draftAgent("Handbook bot");
  fake.plantKnowledge(agent.id, { name: "Leave policy", tokens: 1200 });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await startEditing();

  expect(await screen.findByTestId("knowledge-mode")).toHaveTextContent("Goes into the prompt: the agent reads all of it on every run.");
  const search = screen.getByTestId("knowledge-search");
  expect(search).toHaveTextContent("Word search only.");
  expect(search).toHaveTextContent("Your workspace has no embedding model, so searches match words, not meaning.");
  expect(search).not.toHaveTextContent("meaning-based");
});

test("an_embedded_large_set_is_searched_when_needed_with_vectors", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Handbook bot");
  fake.plantKnowledge(agent.id, { name: "Manual", tokens: 48_000 });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await startEditing();

  expect(await screen.findByTestId("knowledge-mode")).toHaveTextContent("Searched when needed: the agent looks up the parts it needs.");
  expect(screen.getByTestId("knowledge-search")).toHaveTextContent("Word search, plus meaning-based search when the question can be embedded. Vectors from embed-small");
  expect(section().getByText("48,000 tokens", { selector: "dd" })).toBeVisible();
});

test("a_set_built_without_the_workspace_model_says_so", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Handbook bot");
  fake.plantKnowledge(agent.id, { name: "Manual", tokens: 300, embedded: false });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await startEditing();
  expect(await screen.findByTestId("knowledge-search")).toHaveTextContent(
    "Word search only. This knowledge was built without the embedding model, so searches match words, not meaning.",
  );
});

test("knowledge_search_reason_follows_the_set_and_the_workspace", () => {
  const base: AgentKnowledge = { agent_id: "agt_1", sources: [], knowledge_set: null, mode: null, token_count: 0, embedding_model: null, status: "none" };
  const set = { id: "kset_1", agent_id: "agt_1", status: "ready" as const, mode: "prompt" as const, token_count: 1, created_at: "2026-11-18T00:00:00Z" };
  expect(knowledgeSearch(base)).toBeNull();
  expect(knowledgeSearch({ ...base, knowledge_set: { ...set, embedding_model: "e" } })).toEqual({ kind: "vectors", model: "e" });
  expect(knowledgeSearch({ ...base, knowledge_set: set })).toEqual({ kind: "text_only", reason: "no_embedding_model" });
  expect(knowledgeSearch({ ...base, embedding_model: "e", knowledge_set: set })).toEqual({ kind: "text_only", reason: "embedding_model_unavailable" });
});

test("each_source_shows_its_status_and_token_count", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Handbook bot");
  fake.plantKnowledge(agent.id, { name: "Leave policy", tokens: 1200 });
  fake.plantKnowledge(agent.id, { name: "Intranet", kind: "url", tokens: 3400 });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await startEditing();

  const rows = await screen.findAllByTestId("knowledge-source");
  expect(rows).toHaveLength(2);
  expect(rows[0]).toHaveTextContent(/Leave policy.*Text.*English.*Ready.*1,200 tokens/);
  expect(rows[1]).toHaveTextContent(/Intranet.*Web page.*English.*Ready.*3,400 tokens/);
});

test("each_source_names_its_pages_with_no_readable_text", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Handbook bot");
  const everyOther = Array.from({ length: 200 }, (_, i) => 2 * i + 1);
  for (const [name, pagesWithoutText] of [["One", [3]], ["Some", [2, 5, 6, 7]], ["Many", everyOther], ["None", []], ["Not sent", undefined]] as const)
    fake.plantKnowledge(agent.id, { name, kind: "file", tokens: 10, pagesWithoutText: pagesWithoutText && [...pagesWithoutText] });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await startEditing();

  const [one, some, many, none, notSent] = await screen.findAllByTestId("knowledge-source");
  expect(one).toHaveTextContent("Page 3 has no readable text, so the agent cannot use it. If it is not blank, add a copy of the PDF whose text you can select.");
  expect(one).not.toHaveTextContent("Pages:");
  expect(some).toHaveTextContent("4 pages have no readable text, so the agent cannot use them. Pages: 2, 5–7. If they are not blank,");
  // A long list is folded, and whole once opened.
  expect(many).toHaveTextContent("200 pages have no readable text");
  expect(within(many).getByText(/^Pages: 1, 3, 5,/)).not.toBeVisible();
  await userEvent.setup().click(within(many).getByText("Show the pages"));
  expect(within(many).getByText(/^Pages: 1, 3, 5,.* 399\.$/)).toBeVisible();
  for (const row of [none, notSent]) expect(within(row).queryByTestId("knowledge-no-text")).toBeNull();
});

test("page_ranges_join_neighbours", () => {
  expect(pageRanges([])).toEqual([]);
  expect(pageRanges([1, 2, 5, 7, 8, 9])).toEqual(["1–2", "5", "7–9"]);
});

test("adding_text_builds_the_set_and_the_next_save_names_the_new_revision", async () => {
  const fake = new FakeApi();
  fake.knowledgeBuildReads = 2;
  const user = userEvent.setup();
  const agent = await openDraft(fake);

  await fillIn(user, section().getByLabelText("Text to add"), "Holidays are 20 days a year.");
  await fillIn(user, section().getByLabelText(/^Name/), "Holidays");
  const readsAtPost = fake.requestsTo(`/v1/agents/${agent.id}/knowledge`, "GET").length;
  await user.click(section().getByRole("button", { name: "Add" }));

  const posted = fake.requestsTo(`/v1/agents/${agent.id}/knowledge/sources`, "POST");
  await waitFor(() => expect(posted).toHaveLength(1));
  expect(posted[0].body).toEqual({ text: "Holidays are 20 days a year.", name: "Holidays", language: "simple" });
  // Ready by itself: the section reads a building set again until it finishes (two reads here).
  await waitFor(() => expect(section().getByTestId("knowledge-source")).toHaveTextContent(/Holidays.*Ready.*7 tokens/));
  expect(fake.requestsTo(`/v1/agents/${agent.id}/knowledge`, "GET").length - readsAtPost).toBeGreaterThanOrEqual(2);
  expect(screen.getByTestId("knowledge-mode")).toHaveTextContent("Goes into the prompt");

  // The source moved the draft revision; the profile re-read it, so a save is not stale.
  // Adding it took the lock first.
  expect(fake.lockCalls.acquire).toBe(1);
  await fillIn(user, screen.getByLabelText("Instructions"), "Answer leave questions.");
  await allSaved();
  expect(fake.requestsTo(`/v1/agents/${agent.id}`, "PATCH").at(-1)!.body).toEqual({ prompt: "Answer leave questions." });
  expect(screen.queryByTestId("save-conflict")).toBeNull();
}, 20_000);

test("a_file_is_uploaded_under_the_agent_and_its_own_id_is_the_source", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = await openDraft(fake);

  await user.click(section().getByRole("radio", { name: "File" }));
  const pdf = new File(["%PDF-1.7 handbook"], "handbook.pdf", { type: "application/pdf" });
  await user.upload(section().getByLabelText("File to upload"), pdf);
  await user.click(section().getByRole("button", { name: "Add" }));

  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}/knowledge/sources`, "POST")).toHaveLength(1));
  const created = fake.requestsTo("/v1/files", "POST");
  expect(created).toHaveLength(1);
  expect(created[0].body).toEqual({ owner: { kind: "agent", id: agent.id }, name: "handbook.pdf", content_type: "application/pdf", size: pdf.size });
  const fileId = [...fake.files.values()].find((f) => f.name === "handbook.pdf")!.id;
  const put = fake.requests.find((r) => r.method === "PUT" && r.path === `/v1/files/${fileId}/content`)!;
  expect(put.query.get("link")).toBe(`lnk_up_${fileId}`);
  expect(fake.requestsTo(`/v1/agents/${agent.id}/knowledge/sources`, "POST")[0].body).toEqual({ file_id: fileId, name: null, language: "simple" });
  expect(await section().findByText("handbook.pdf")).toBeVisible();
});

test("a_file_the_person_cannot_read_is_refused_by_its_key", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = await openDraft(fake);
  // The service checks the file under the caller's own credential; a refusal is file.not_found.
  fake.failNext("POST", `/v1/agents/${agent.id}/knowledge/sources`, 404, "file.not_found");

  await user.click(section().getByRole("radio", { name: "File" }));
  await user.upload(section().getByLabelText("File to upload"), new File(["x"], "sheet.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  await user.click(section().getByRole("button", { name: "Add" }));

  expect(await section().findByRole("alert")).toHaveTextContent("File not found.");
  expect(section().queryAllByTestId("knowledge-source")).toHaveLength(0);
});

test("an_upload_that_did_not_store_is_never_added_as_a_source", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = await openDraft(fake);
  fake.failNext("PUT", "/v1/files/fil_1/content", 403, "file.link_invalid");

  await user.click(section().getByRole("radio", { name: "File" }));
  await user.upload(section().getByLabelText("File to upload"), new File(["%PDF"], "a.pdf", { type: "application/pdf" }));
  await user.click(section().getByRole("button", { name: "Add" }));

  expect(await section().findByRole("alert")).toHaveTextContent("This file link is not valid.");
  expect(fake.requestsTo(`/v1/agents/${agent.id}/knowledge/sources`, "POST")).toHaveLength(0);
});

test("a_stopped_upload_is_tried_again_with_the_same_reservation_and_added", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = await openDraft(fake);
  fake.failNext("PUT", "/v1/files/fil_1/content", 503, "service.unavailable");

  await user.click(section().getByRole("radio", { name: "File" }));
  await user.upload(section().getByLabelText("File to upload"), new File(["%PDF"], "a.pdf", { type: "application/pdf" }));
  await user.click(section().getByRole("button", { name: "Add" }));
  const retry = await section().findByTestId("upload-retry");
  expect(retry).toHaveTextContent("a.pdf did not finish uploading. Try again carries on with the same file.");

  await user.click(within(retry).getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}/knowledge/sources`, "POST")).toHaveLength(1));
  // One reservation: the retry asked for a fresh link for it (createUploadLink), not for a second file.
  expect(fake.requestsTo("/v1/files", "POST")).toHaveLength(1);
  expect(fake.requestsTo("/v1/files/fil_1/upload-link", "POST")).toHaveLength(1);
  expect(fake.requestsTo(`/v1/agents/${agent.id}/knowledge/sources`, "POST")[0].body).toMatchObject({ file_id: "fil_1" });
  expect(section().queryByTestId("upload-retry")).toBeNull();
});

test("discard_deletes_a_stopped_upload_so_nothing_is_left_pending", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  await openDraft(fake);
  fake.failNext("PUT", "/v1/files/fil_1/content", 503, "service.unavailable");

  await user.click(section().getByRole("radio", { name: "File" }));
  await user.upload(section().getByLabelText("File to upload"), new File(["%PDF"], "a.pdf", { type: "application/pdf" }));
  await user.click(section().getByRole("button", { name: "Add" }));
  await user.click(within(await section().findByTestId("upload-retry")).getByRole("button", { name: "Discard" }));
  await waitFor(() => expect(section().queryByTestId("upload-retry")).toBeNull());
  expect(fake.requestsTo("/v1/files/fil_1", "DELETE")).toHaveLength(1);
  expect(fake.files.get("fil_1")!.state).toBe("tombstoned");
  expect(section().queryByRole("alert")).toBeNull();
});

test("picking another file after a stopped upload drops the first reservation", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = await openDraft(fake);
  fake.failNext("PUT", "/v1/files/fil_1/content", 503, "service.unavailable");

  await user.click(section().getByRole("radio", { name: "File" }));
  await user.upload(section().getByLabelText("File to upload"), new File(["%PDF"], "a.pdf", { type: "application/pdf" }));
  await user.click(section().getByRole("button", { name: "Add" }));
  await section().findByTestId("upload-retry");

  await user.upload(section().getByLabelText("File to upload"), new File(["%PDF"], "b.pdf", { type: "application/pdf" }));
  await user.click(section().getByRole("button", { name: "Add" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}/knowledge/sources`, "POST")).toHaveLength(1));
  await waitFor(() => expect(fake.requestsTo("/v1/files/fil_1", "DELETE")).toHaveLength(1));
  expect(fake.files.get("fil_1")!.state).toBe("tombstoned");
  expect(fake.requestsTo(`/v1/agents/${agent.id}/knowledge/sources`, "POST")[0].body).toMatchObject({ file_id: "fil_2" });
});

test("a file refused for its size offers no Try again", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  await openDraft(fake);
  fake.failNext("PUT", "/v1/files/fil_1/content", 413, "file.too_large");
  await user.click(section().getByRole("radio", { name: "File" }));
  await user.upload(section().getByLabelText("File to upload"), new File(["%PDF"], "a.pdf", { type: "application/pdf" }));
  await user.click(section().getByRole("button", { name: "Add" }));
  expect(await section().findByRole("alert")).toBeVisible();
  expect(section().queryByTestId("upload-retry")).toBeNull();
});

test("a_file_that_is_not_a_document_or_spreadsheet_is_not_sent", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup({ applyAccept: false });
  await openDraft(fake);
  await user.click(section().getByRole("radio", { name: "File" }));
  await user.upload(section().getByLabelText("File to upload"), new File(["MZ"], "tool.exe", { type: "application/x-msdownload" }));
  await user.click(section().getByRole("button", { name: "Add" }));
  expect(section().getByText("Choose a PDF, Word document or spreadsheet.", { selector: "p" })).toBeVisible();
  expect(fake.requestsTo("/v1/files", "POST")).toHaveLength(0);
});

test("a_file_with_no_browser_type_is_accepted_by_its_extension_and_sent_as_octet_stream", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup({ applyAccept: false });
  const agent = await openDraft(fake);
  await user.click(section().getByRole("radio", { name: "File" }));
  await user.upload(section().getByLabelText("File to upload"), new File(["PK"], "Notes.DOCX", { type: "" }));
  await user.click(section().getByRole("button", { name: "Add" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}/knowledge/sources`, "POST")).toHaveLength(1));
  expect(fake.requestsTo("/v1/files", "POST")[0].body).toMatchObject({ name: "Notes.DOCX", content_type: "application/octet-stream" });

  // No type and an extension outside the picker's list: refused here, nothing sent.
  await user.click(section().getByRole("radio", { name: "File" }));
  await user.upload(section().getByLabelText("File to upload"), new File(["MZ"], "tool.exe", { type: "" }));
  await user.click(section().getByRole("button", { name: "Add" }));
  expect(section().getByText("Choose a PDF, Word document or spreadsheet.", { selector: "p" })).toBeVisible();
  expect(fake.requestsTo("/v1/files", "POST")).toHaveLength(1);
}, 20_000);

test("a_web_page_source_sends_its_address", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = await openDraft(fake);
  await user.click(section().getByRole("radio", { name: "Web page" }));
  await fillIn(user, section().getByLabelText("Web page address"), "ftp://nope");
  await user.click(section().getByRole("button", { name: "Add" }));
  expect(section().getByText("Enter an address that starts with http:// or https://.")).toBeVisible();
  await user.clear(section().getByLabelText("Web page address"));
  await fillIn(user, section().getByLabelText("Web page address"), "https://example.test/faq");
  await user.click(section().getByRole("button", { name: "Add" }));
  await waitFor(() =>
    expect(fake.requestsTo(`/v1/agents/${agent.id}/knowledge/sources`, "POST")[0]?.body).toEqual({ url: "https://example.test/faq", name: null, language: "simple" }),
  );
}, 20_000);

test("removing_a_source_rebuilds_and_rereads_the_draft", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = fake.draftAgent("Handbook bot");
  fake.plantKnowledge(agent.id, { name: "Old policy", tokens: 100 });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await startEditing();
  await startEditing();
  const reads = () => fake.requestsTo(`/v1/agents/${agent.id}`, "GET").length;
  const before = reads();

  await user.click(await section().findByRole("button", { name: "Remove Old policy" }));
  await waitFor(() => expect(section().queryAllByTestId("knowledge-source")).toHaveLength(0));
  expect(fake.requestsTo(`/v1/agents/${agent.id}/knowledge/sources/ksrc_1`, "DELETE")).toHaveLength(1);
  expect(reads()).toBeGreaterThan(before);
  expect(section().getByText("No knowledge yet.")).toBeVisible();
  // Removing it took the lock first.
  expect(fake.lockCalls.acquire).toBe(1);
});

test("knowledge_is_read_only_without_the_lock_or_the_role_and_a_published_agent_changes_it_through_its_next_version", async () => {
  // Somebody else holds the lock.
  const fake = new FakeApi();
  fake.members.push({ user_id: "usr_2", membership_id: "mem_9", name: "Bruno Díaz", email: "bruno@example.test", role: "builder", language: "es" });
  const locked = fake.draftAgent("Invoice reader");
  fake.plantKnowledge(locked.id, { name: "Invoices", tokens: 50 });
  fake.plantLock(locked.id, "usr_2");
  const { unmount } = await renderSignedIn(fake, () => <AgentProfile agentId={locked.id} {...FAST} />);
  await startEditing();
  await screen.findByText(/Bruno Díaz is editing/);
  await screen.findByTestId("knowledge-section");
  expect(await section().findByText("Invoices")).toBeVisible();
  expect(section().queryByRole("button", { name: /Remove/ })).toBeNull();
  expect(section().queryByRole("button", { name: "Add" })).toBeNull();
  expect(section().getByText("Edit the agent to change its knowledge.")).toBeVisible();
  unmount();

  // A viewer: listRoles gives no agent.edit, so there is no Edit tab and no section to change it in
  // (decision 15). Nor does the diagram read the knowledge: it is the draft's, for people who may edit
  // and test the agent (oaf-api#159).
  const viewer = new FakeApi();
  viewer.me.role = "viewer";
  const draft = viewer.draftAgent("Open draft");
  viewer.plantKnowledge(draft.id, { name: "Handbook", tokens: 20 });
  const second = await renderSignedIn(viewer, () => <AgentProfile agentId={draft.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Open draft" });
  await screen.findByRole("region", { name: "Agent diagram" });
  expect(screen.queryByRole("button", { name: "Knowledge" })).toBeNull();
  expect(viewer.requestsTo(`/v1/agents/${draft.id}/knowledge`, "GET")).toHaveLength(0);
  expect(screen.queryByRole("tab", { name: "Edit" })).toBeNull();
  expect(screen.queryByTestId("knowledge-section")).toBeNull();
  second.unmount();

  // Published (OpenAgenticFramework#597): its next version's knowledge is changed like a draft's,
  // in place (slice C3b: no Edit next version).
  const pub = new FakeApi();
  const agent = pub.publishAgent({ name: "Triage bot" });
  pub.plantKnowledge(agent.id, { name: "Rules", tokens: 10 });
  await renderSignedIn(pub, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const user = userEvent.setup();
  await openSection(user, "Configuration");
  await screen.findByTestId("knowledge-section");
  expect(await section().findByRole("button", { name: "Add" })).toBeVisible();
  expect(section().getByRole("button", { name: "Remove Rules" })).toBeVisible();
  expect(pub.lockCalls.acquire).toBe(0);
});

test("a_new_source_shows_processing_until_its_set_is_built_and_failed_if_it_fails", async () => {
  const fake = new FakeApi();
  fake.knowledgeBuildReads = 1_000;
  const user = userEvent.setup();
  await openDraft(fake);
  await fillIn(user, section().getByLabelText("Text to add"), "Holidays are 20 days a year.");
  await user.click(section().getByRole("button", { name: "Add" }));
  await waitFor(() => expect(section().getByTestId("knowledge-source")).toHaveTextContent(/Processing.*7 tokens/));
  expect(section().getByTestId("knowledge-source")).not.toHaveTextContent("Ready");
  // In progress is the activity chip (feedback states, working A): a turning loader with a static twin,
  // and the set's size is counted in the activity look.
  const processing = within(section().getByTestId("knowledge-source")).getByText("Processing");
  expect(processing.closest("[data-tone]") ?? processing.parentElement).toHaveAttribute("data-tone", "activity");
  expect(section().getByText("Counting…").closest("[data-activity-line]")).toHaveClass("text-activity");

  fake.knowledgeBuildReads = 1;
  fake.knowledgeFailure = "ingestion_run_mismatch";
  await fillIn(user, section().getByLabelText("Text to add"), "More.");
  await user.click(section().getByRole("button", { name: "Add" }));
  await waitFor(() => expect(section().getAllByTestId("knowledge-source").map((r) => r.textContent)).toEqual([expect.stringContaining("Failed"), expect.stringContaining("Failed")]));
  expect(screen.getByTestId("knowledge-failed")).toHaveTextContent("Processing was interrupted. Change a source to try again.");
}, 20_000);

test("a_failed_set_says_so_in_plain_words", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Handbook bot");
  fake.knowledgeFailure = "ingestion_not_started";
  fake.plantKnowledge(agent.id, { name: "Leave policy", tokens: 10 });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await startEditing();
  expect(await screen.findByTestId("knowledge-failed")).toHaveTextContent("Processing could not start. Change a source to try again.");
});

test("upload_link_query_takes_only_this_files_link", () => {
  expect(uploadLinkQuery("http://api.test/v1/files/fil_1/content?link=l&secret=s&sig=g", "fil_1")).toEqual({ link: "l", secret: "s", sig: "g" });
  expect(uploadLinkQuery("http://api.test/v1/files/fil_2/content?link=l&secret=s&sig=g", "fil_1")).toBeNull();
  expect(uploadLinkQuery("http://api.test/v1/files/fil_1/content?link=l&sig=g", "fil_1")).toBeNull();
});
