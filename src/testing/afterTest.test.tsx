// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { recordShapeFailure, takeShapeFailures } from "../api/fake.steps";
import { afterTest } from "./afterTest";

// Review #285 P2-A: a refusal threw before the clean-up, so the next test in the file found the last one's screen.
describe("afterTest", () => {
  it("fails on a refused shape and still leaves nothing behind for the next test", () => {
    render(<p>left over</p>);
    localStorage.setItem("left", "over");
    window.history.replaceState(null, "", "/runs/run_1?step=triage&io=output");
    recordShapeFailure("row stp_1 has no parent");
    expect(() => afterTest()).toThrow(/row stp_1 has no parent/);
    expect(screen.queryByText("left over")).toBeNull();
    expect(document.body.innerHTML).toBe("");
    expect(localStorage.getItem("left")).toBeNull();
    expect(window.location.search).toBe("");
    expect(takeShapeFailures()).toEqual([]);
  });

  // Review #286: a clean-up step that threw skipped the steps after it, and a refusal hid its error.
  it("undoes the rest when a clean-up step throws, and names that error under a refusal", () => {
    render(<p>left over</p>);
    sessionStorage.setItem("left", "over");
    window.history.replaceState(null, "", "/runs/run_1?step=triage");
    const clear = vi.spyOn(Storage.prototype, "clear").mockImplementationOnce(() => {
      throw new Error("storage clear broke");
    });
    recordShapeFailure("row stp_1 has no parent");
    expect(() => afterTest()).toThrow(/row stp_1 has no parent[\s\S]*clean-up also failed:\nstorage clear broke/);
    expect(document.body.innerHTML).toBe("");
    expect(sessionStorage.getItem("left")).toBeNull();
    expect(window.location.search).toBe("");
    clear.mockImplementationOnce(() => {
      throw new Error("storage clear broke");
    });
    expect(() => afterTest()).toThrow(/^storage clear broke$/);
    clear.mockRestore();
  });

  it("leaves nothing behind when no shape was refused", () => {
    render(<p>left over</p>);
    expect(() => afterTest()).not.toThrow();
    expect(document.body.innerHTML).toBe("");
  });
});
