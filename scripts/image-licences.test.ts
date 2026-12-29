// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The image carries the project's licence and the third-party notices in /usr/share/licenses/oaf-ui/,
 * a folder nginx does not serve. Read as text: the Dockerfile's final stage must copy each file
 * there, each file must exist in the build context, and the folder must not sit under nginx's root.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const DEST = "/usr/share/licenses/oaf-ui/";
const FILES = ["LICENSE", "NOTICE", "THIRD_PARTY_NOTICES.md", "src/ds/fonts/IBMPlexSans-LICENSE.txt"];

function finalStage(): string {
  const text = readFileSync("Dockerfile", "utf8");
  const stages = text.split(/^FROM\s/m);
  return stages[stages.length - 1];
}

function copiedTo(dest: string): string[] {
  return finalStage()
    .split("\n")
    .map((line) => line.trim().split(/\s+/))
    .filter((words) => words[0] === "COPY" && words[words.length - 1] === dest)
    .flatMap((words) => words.slice(1, -1).filter((w) => !w.startsWith("--")));
}

describe("image licences", () => {
  test("the final stage copies every licence and notices file to the licences folder", () => {
    expect(copiedTo(DEST).sort()).toEqual([...FILES].sort());
  });

  test("every file is in the build context", () => {
    for (const file of FILES) expect(existsSync(file), file).toBe(true);
    const ignore = ".dockerignore";
    if (existsSync(ignore)) {
      const patterns = readFileSync(ignore, "utf8").split("\n").map((l) => l.trim());
      for (const file of FILES) expect(patterns, file).not.toContain(file);
    }
  });

  test("the licences folder is outside the nginx root", () => {
    const root = /^\s*root\s+([^;\s]+)\s*;/m.exec(readFileSync("nginx.conf", "utf8"))?.[1];
    expect(root).toBeDefined();
    expect(DEST.startsWith(`${root!.replace(/\/$/, "")}/`)).toBe(false);
  });
});
