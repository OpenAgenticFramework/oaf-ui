// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The `git` engine setting on an agent draft (oaf-ui#105).
 *
 * Each test here asks the question the gap was reported for: **can a person reach oaf-api's refusal
 * from this screen?** A control that offers a connection publish will reject, or accepts a ref the
 * API's validator refuses, has moved the refusal later rather than removed it.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import { EngineGitSetting } from "./EngineGitSetting";
import { draftValues, type DraftValues } from "./draft";
import type { Agent } from "./agents";

const agent: Agent = {
  id: "agt_1", avatar_seed: "agt_1", name: "Bot", prompt: "Be useful.", guidelines: null, state: "draft", unpublished_changes: false, revision: 1,
  created_at: "2026-11-21T00:00:00Z", created_by: "usr_1", updated_at: "2026-11-21T00:00:00Z",
  current_version: null, model: { provider_id: "prv_1", model_name: "m" },
  memory: { conversation: false, notes: false, notes_scope: "agent" },
  engine: { engine_id: "minimal", version: "0.4.0" }, engine_settings: {}, tools: [],
  child_agents: [], max_run_time: null, allowed_hosts: [], connections: [], examples: [],
  fallback: "use_tenant", long_lived: false, runner_labels: [], summary_only: false,
};

function seed(fake: FakeApi) {
  // `plant` is the fake's own way in, and it fills a connection's defaults from its kind -- so the
  // rows here are the shape the API serves rather than a hand-written approximation of it.
  fake.connections.plant({ name: "Website repo", kind: "github_token" });
  fake.connections.plant({ name: "Mailbox", kind: "imap_smtp" });
  // Only a built-in tool needs a checkout, and the catalogue is what says which are (oaf-ui#269).
  fake.tools.push({ tool_id: "git.open_pull_request", name: "git.open_pull_request", description: "", effect: "write_act", source: "builtin", schema_version: 1, connection_kind: null, general: false });
}

/**
 * **A stateful wrapper, because the control is a controlled component.** The first form of this
 * harness kept the values in a local variable and never re-rendered, so typing updated nothing the
 * component could see and its validation message never appeared -- the test failing on correct
 * code, which is the fault these tests exist to catch.
 */
function Holder({ subject, overrides, onValues }: {
  subject: Agent;
  overrides: Partial<DraftValues>;
  onValues: (values: DraftValues) => void;
}) {
  const [values, setValues] = useState<DraftValues>({ ...draftValues(subject), ...overrides });
  onValues(values);
  return (
    <EngineGitSetting
      agent={subject}
      engineId={subject.engine?.engine_id ?? null}
      engineVersion={subject.engine?.version ?? null}
      values={values}
      setValues={setValues}
      editable
    />
  );
}

async function harness(overrides: Partial<DraftValues> = {}, agentOverrides: Partial<Agent> = {}) {
  const fake = new FakeApi();
  seed(fake);
  const subject = { ...agent, ...agentOverrides };
  let held: DraftValues = { ...draftValues(subject), ...overrides };
  const view = await renderSignedIn(fake, () => (
    <Holder subject={subject} overrides={overrides} onValues={(values) => { held = values; }} />
  ));
  return { view, fake, values: () => held };
}

test("only_a_github_token_connection_is_offered_because_any_other_is_refused_at_publish", async () => {
  await harness();
  const picker = await screen.findByLabelText("Connection");
  await userEvent.click(picker);
  const options = screen.getByRole("listbox");
  expect(within(options).getByRole("option", { name: "Website repo" })).toBeTruthy();
  // The `imap` connection must not be offered: oaf-api refuses any kind but `github_token`.
  expect(within(options).queryByRole("option", { name: "Mailbox" })).toBeNull();
});

test("a_ref_the_api_validator_refuses_is_reported_here_rather_than_at_publish", async () => {
  await harness({ gitConnectionId: "conn_git", gitBaseRef: "" });
  const ref = await screen.findByLabelText("Branch to start from");
  await userEvent.type(ref, "a..b");
  expect(await screen.findByText(/plain branch or tag name/i)).toBeTruthy();
});

test("half_a_pair_is_reported_because_GitSetting_requires_both_fields", async () => {
  await harness({ gitConnectionId: "conn_git", gitBaseRef: "" });
  expect(await screen.findByText(/a connection and a branch, or neither/i)).toBeTruthy();
});

test("nothing_is_rendered_for_a_known_engine_whose_declaration_excludes_git", async () => {
  // **A known engine that does not declare `git`** -- the fake's `plain` engine -- not an engine id
  // the catalogue has never heard of. With an unknown id this test passed even with the
  // `supported_settings` check deleted, because the lookup found nothing either way: it certified
  // the wrong boundary.
  const { fake } = await harness({}, { engine: { engine_id: "plain", version: "1.0.0" } });
  // **What makes this absence meaningful.** The component renders nothing here, so there is nothing
  // in the DOM to wait for -- `findByText(/./)` was a placeholder that simply failed. Instead: the
  // engines read is shown to have happened (the fake recorded the request), and the tests above in
  // this file are the positive control, since they show the picker appearing for `minimal`. Absence
  // asserted without either of those would pass on a component that never renders at all.
  await waitFor(() => expect(fake.requests.some((r) => r.path === "/v1/engines")).toBe(true));
  expect(screen.queryByLabelText("Connection")).toBeNull();
});

test("a_tool_that_needs_a_repository_says_so_before_publish_is_attempted", async () => {
  await harness({ tools: [{ tool_id: "git.open_pull_request", schema_version: 1, approval_off: false, safe_after_untrusted: false }] });
  expect(await screen.findByText(/needs one before it can be published/i)).toBeTruthy();
});
