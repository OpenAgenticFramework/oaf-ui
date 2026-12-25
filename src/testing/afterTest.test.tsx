// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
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

  it("leaves nothing behind when no shape was refused", () => {
    render(<p>left over</p>);
    expect(() => afterTest()).not.toThrow();
    expect(document.body.innerHTML).toBe("");
  });
});
