// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { afterEach, expect, test, vi } from "vitest";
import { copyText } from "./entryPoints";

afterEach(() => vi.unstubAllGlobals());

test("copyText uses the Clipboard API where the page has it", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  await copyText("https://oaf.example.test/v1/hooks/hk_1");
  expect(writeText).toHaveBeenCalledWith("https://oaf.example.test/v1/hooks/hk_1");
});

test("copyText still copies on a plain-HTTP LAN page, which has no navigator.clipboard (oaf-ui#110)", async () => {
  vi.stubGlobal("navigator", {});
  let selected = "";
  const exec = vi.fn(() => {
    selected = (document.activeElement as HTMLTextAreaElement | null)?.value ?? "";
    return true;
  });
  document.execCommand = exec;
  await copyText("https://oaf.example.test/v1/hooks/hk_2");
  expect(exec).toHaveBeenCalledWith("copy");
  expect(selected).toBe("https://oaf.example.test/v1/hooks/hk_2");
  // The helper field does not stay behind in the page.
  expect(document.querySelector("textarea")).toBeNull();
});

test("copyText rejects when the browser refuses both ways, so nobody is told it copied", async () => {
  vi.stubGlobal("navigator", {});
  document.execCommand = vi.fn(() => false);
  await expect(copyText("x")).rejects.toThrow();
  expect(document.querySelector("textarea")).toBeNull();
});

test("copyText falls back when the Clipboard API is there but refuses", async () => {
  vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("NotAllowedError")) } });
  const exec = vi.fn(() => true);
  document.execCommand = exec;
  await copyText("y");
  expect(exec).toHaveBeenCalledWith("copy");
});
