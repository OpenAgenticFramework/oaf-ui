// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Which connections the agent's HTTP connection control offers, and what choosing one writes
 * (OpenAgenticFramework#754).
 */
import { expect, test } from "vitest";
import type { Connection } from "../m05/data";
import { boundHttpConnection, hiddenBound, httpChoices, withHttpConnection, type TargetRow } from "./httpConnection";

function conn(id: string, kind: string, restricted = false): Connection {
  return {
    id,
    name: `Name of ${id}`,
    kind,
    status: "ok",
    assignment_required: restricted,
    may_assign: true,
  } as unknown as Connection;
}

const open = conn("conn_open", "http_api_key");
const bearer = conn("conn_bearer", "http_bearer");
const restricted = conn("conn_restricted", "http_bearer", true);
const elsewhere = conn("conn_elsewhere", "http_api_key", true);
const repo = conn("conn_repo", "github_token");
const mail = conn("conn_mail", "imap_smtp");

const assignedHere: TargetRow[] = [{ connection: restricted, assigned: true, restricted: true }];

test("offers the HTTP kinds, unrestricted ones always and restricted ones only once assigned", () => {
  const offered = httpChoices([repo, open, restricted, elsewhere, mail, bearer], assignedHere);
  expect(offered.map((c) => c.id)).toEqual(["conn_open", "conn_restricted", "conn_bearer"]);
});

test("a restricted connection named by the draft but not assigned is not offered", () => {
  const named: TargetRow[] = [{ connection: elsewhere, assigned: false, restricted: true }];
  expect(httpChoices([elsewhere, open], named).map((c) => c.id)).toEqual(["conn_open"]);
});

test("nothing restricted is offered before the assignments are read", () => {
  expect(httpChoices([restricted, open], undefined).map((c) => c.id)).toEqual(["conn_open"]);
});

test("choosing one replaces the bound HTTP connection and keeps every other connection", () => {
  const all = [open, bearer, restricted, repo];
  expect(withHttpConnection(["conn_repo", "conn_open"], "conn_restricted", all)).toEqual(["conn_repo", "conn_restricted"]);
  expect(withHttpConnection(["conn_repo"], "conn_open", all)).toEqual(["conn_repo", "conn_open"]);
  // "No HTTP connection" removes it and only it.
  expect(withHttpConnection(["conn_open", "conn_repo"], null, all)).toEqual(["conn_repo"]);
});

test("ids this person cannot read are found, so the control can refuse to choose beside them", () => {
  // Its kind is unknown: it may be another person's HTTP connection, and choosing one beside it
  // would bind two, which the HTTP tools refuse at the call (`broker.destination_not_bound`).
  expect(hiddenBound(["conn_unreadable", "conn_open", "conn_repo"], [open, repo])).toEqual(["conn_unreadable"]);
  expect(hiddenBound(["conn_open"], [open])).toEqual([]);
});

test("the bound HTTP connection is the first draft connection of an HTTP kind", () => {
  expect(boundHttpConnection(["conn_repo", "conn_bearer"], [repo, bearer])).toBe("conn_bearer");
  expect(boundHttpConnection(["conn_repo"], [repo, bearer])).toBeNull();
  expect(boundHttpConnection([], [repo])).toBeNull();
});
