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
  // too (review #285 P2-A). Each step of the clean-up runs even when one before it threw (review #286), and an error
  // from it is never dropped: it is thrown, or named under the refusals.
  const failed = undo();
  const refused = takeShapeFailures();
  if (refused.length) {
    const also = failed.length ? `\nThe clean-up also failed:\n${failed.map(messageOf).join("\n")}` : "";
    throw new Error(`The fake refused a shape the API never sends:\n${refused.join("\n")}${also}`);
  }
  if (failed.length === 1) throw failed[0];
  if (failed.length) throw new Error(`The clean-up failed:\n${failed.map(messageOf).join("\n")}`);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Runs every step of the clean-up, each even when one before it threw; returns what they threw. */
function undo(): unknown[] {
  const failed: unknown[] = [];
  for (const step of STEPS) {
    try {
      step();
    } catch (error) {
      failed.push(error);
    }
  }
  return failed;
}

const STEPS: readonly (() => void)[] = [
  cleanup,
  resetConfigCache,
  // A test that cut the fake's network (or reported a failed read) must not leave the next one offline.
  resetNetworkStatus,
  () => localStorage.clear(),
  () => sessionStorage.clear(),
  () => {
    document.documentElement.className = "";
  },
  // The run page's selection lives in the address (`?step=`, `?io=`): one test's choice is not the next one's.
  () => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("step") || url.searchParams.has("io")) {
      url.searchParams.delete("step");
      url.searchParams.delete("io");
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
  },
];
