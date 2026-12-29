// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** Home's draft rows name the agent they are about, so the row can lead with the agent's avatar. */
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { draftRowsOf } from "./SinceLastVisit";

const t = i18n.getFixedT("en") as unknown as Parameters<typeof draftRowsOf>[2];

test("an agent draft row carries the agent's id and picture; a workflow build carries none", () => {
  const fake = new FakeApi();
  const draft = fake.draftAgent("Email replies");
  const summary = { ...draft, avatar_file_id: "fil_pic", avatar_seed: "rbt_00000000000000aa" } as unknown as Parameters<typeof draftRowsOf>[1][number];
  const builds = [
    { conversation: { id: "cnv_1", mode: "build_workflow", created_at: "2026-12-01T00:00:00Z" }, draft: { kind: "workflow", id: "wf_1", name: "Digest", updated_at: "2026-12-02T00:00:00Z" } },
    { conversation: { id: "cnv_2", mode: "build_agent", created_at: "2026-12-01T00:00:00Z" }, draft: { kind: "agent", id: "agt_9", name: "Triage", updated_at: "2026-12-03T00:00:00Z" } },
  ] as unknown as Parameters<typeof draftRowsOf>[0];
  const rows = draftRowsOf(builds, [summary], t, () => "now", (kind) => kind);
  const byKey = new Map(rows.map((r) => [r.key, r.agent]));
  expect(byKey.get(`agent:${draft.id}`)).toEqual({ id: draft.id, robotSeed: "rbt_00000000000000aa", pictureFileId: "fil_pic" });
  // A build's agent draft: the picture is found by the avatar itself (the agent directory).
  expect(byKey.get("build:cnv_2")).toEqual({ id: "agt_9" });
  expect(byKey.get("build:cnv_1")).toBeUndefined();
});
