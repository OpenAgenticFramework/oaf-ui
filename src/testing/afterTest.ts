// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What every unit test leaves behind, undone (`test-setup.ts` runs it after each test): the rendered screen, the read
 * config, the fake's network state, storage, the theme and the run page's choice in the address. A shape the fake
 * refused fails the test with the guard's message (review #284 P2-B).
 */
import { cleanup } from "@testing-library/react";
import { resetConfigCache } from "../api/config";
import { takeShapeFailures } from "../api/fake.steps";
import { resetNetworkStatus } from "../api/networkStatus";

export function afterTest(): void {
  // The refusals are read last, after everything is undone, so one refusal fails its own test and not the next one
  // too (review #285 P2-A).
  let failed: unknown = null;
  try {
    undo();
  } catch (error) {
    failed = error;
  }
  const refused = takeShapeFailures();
  if (refused.length) throw new Error(`The fake refused a shape the API never sends:\n${refused.join("\n")}`);
  if (failed !== null) throw failed;
}

function undo(): void {
  cleanup();
  resetConfigCache();
  // A test that cut the fake's network (or reported a failed read) must not leave the next one offline.
  resetNetworkStatus();
  localStorage.clear();
  sessionStorage.clear();
  document.documentElement.className = "";
  // The run page's selection lives in the address (`?step=`, `?io=`): one test's choice is not the next one's.
  const url = new URL(window.location.href);
  if (url.searchParams.has("step") || url.searchParams.has("io")) {
    url.searchParams.delete("step");
    url.searchParams.delete("io");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }
}
