// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The notices extractor, tested against the shapes the production tree does NOT contain.
 *
 * Why this file exists rather than trusting the generated output: of the four completeness
 * decisions in notices-policy.ts, the real 116-package tree exercises only one. Keeping a
 * copyright line's continuation changed exactly one notice in it (`Copyright 2001 Robert Penner`
 * gained `All rights reserved.`), and **no package in the tree ships more than one licence-like
 * file**, so reading all of them, the short-notice case and the unreadable case are defended
 * against shapes nothing currently has. A guard the tree cannot reach is a guard that rots
 * silently, so each one gets a case here, and each case says which fault it is about.
 */
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  chmodSync,
  readFileSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, test } from "vitest";

import { LIMITS, noticesFor, noticesIn, render, TARGET, Unreadable } from "./notices-policy.ts";

function pkg(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "notices-"));
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), body);
  return dir;
}

describe("noticesIn", () => {
  test("a plain notice is read", () => {
    expect(noticesIn("Copyright (c) 2019-2025 webkid GmbH\n\nPermission is hereby granted")).toEqual(
      ["Copyright (c) 2019-2025 webkid GmbH"],
    );
  });

  test("a SHORT notice is kept: an earlier version required more than ten characters", () => {
    expect(noticesIn("© 2026 X\n\nPermission is hereby granted")).toEqual(["© 2026 X"]);
  });

  test("a holder's CONTINUATION line is kept, not truncated", () => {
    // The fault this is about: taking single lines only, which silently shortened a holder.
    // Found in the real tree on one package, which is why the case is pinned here.
    const t = "Copyright 2001 Robert Penner\nAll rights reserved.\n\nRedistribution and use";
    expect(noticesIn(t)).toEqual(["Copyright 2001 Robert Penner All rights reserved."]);
  });

  test("`Portions copyright` is a notice, and a bulleted or quoted one is too", () => {
    // The fault: anchoring on the line's first character, so a holder statement prefixed with
    // "Portions", a markdown bullet or a quote marker was read as prose and dropped.
    const t = [
      "Portions copyright (c) 2026 Contributor",
      "* Copyright (c) 2026 Bulleted",
      "> Copyright (c) 2026 Quoted",
      "",
      "Permission is hereby granted",
    ].join("\n");
    expect(noticesIn(t)).toEqual([
      "Portions copyright (c) 2026 Contributor",
      "* Copyright (c) 2026 Bulleted",
      "> Copyright (c) 2026 Quoted",
    ]);
  });

  test("a CR-only file splits into lines", () => {
    // The fault: splitting on /\r?\n/, which leaves an old-Mac file as ONE line, so a notice on
    // its second line is never seen as a line at all.
    expect(noticesIn("MIT License\r\rCopyright (c) 2026 Example\r\rPermission is hereby")).toEqual([
      "Copyright (c) 2026 Example",
    ]);
  });

  test("several notices in one file are all read, in order", () => {
    const t = "Copyright (c) 2020 A\nCopyright (c) 2021 B\n\nPermission is hereby granted";
    expect(noticesIn(t)).toEqual(["Copyright (c) 2020 A", "Copyright (c) 2021 B"]);
  });

  test("the scan stops at the terms, so boilerplate prose is not a notice", () => {
    // Measured on the real tree: reading past the terms finds five more matches across 116
    // packages and every one is prose like these two.
    const t = [
      "Copyright (c) 2020 Real Holder",
      "",
      "Permission is hereby granted, free of charge",
      "COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY",
      "copyright notice that is included in or attached to the work",
    ].join("\n");
    expect(noticesIn(t)).toEqual(["Copyright (c) 2020 Real Holder"]);
  });

  test("a bare Apache template yields nothing, which is not the same as a missing file", () => {
    const t = "                    Apache License\n              Version 2.0\n\nTERMS AND CONDITIONS";
    expect(noticesIn(t)).toEqual([]);
  });
});

describe("noticesFor", () => {
  test("EVERY licence-like file is read, not the first alphabetically", () => {
    // The fault: a package shipping a generic LICENSE and its attribution in NOTICE. Sorted, the
    // generic file comes first, so taking one file drops the line the licence requires. No package
    // in the production tree has this shape, which is exactly why it is tested here.
    const dir = pkg({
      LICENSE: "                 Apache License\n\nTERMS AND CONDITIONS",
      NOTICE: "Copyright (c) 2026 The Attribution\n",
      "LICENSE.APACHE": "Copyright (c) 2026 Another One\n",
    });
    const got = noticesFor(dir);
    expect(got.notices).toContain("Copyright (c) 2026 The Attribution");
    expect(got.notices).toContain("Copyright (c) 2026 Another One");
    expect(got.files).toBe(3);
  });

  test("an EMPTY licence file counts as a file, so the gap message says the right thing", () => {
    // The fault: a whitespace-only LICENSE made the entry claim the package ships NO licence file,
    // which is false. The two gap messages are different claims and must not be swapped.
    const dir = pkg({ LICENSE: "   \n\n" });
    expect(noticesFor(dir)).toEqual({ notices: [], files: 1 });
  });

  test("a DANGLING symlink is skipped, not fatal", () => {
    // The fault: throwing on it. Some packages ship a NOTICE symlink whose target the published
    // tarball omits, and aborting there blocks every build for a package that is merely untidy.
    // ENOENT is the one read failure that genuinely means absence, so it alone is tolerated.
    const dir = pkg({ LICENSE: "Copyright (c) 2026 Real\n" });
    symlinkSync(join(dir, "nowhere.txt"), join(dir, "NOTICE"));
    expect(noticesFor(dir).notices).toEqual(["Copyright (c) 2026 Real"]);
  });

  test("a notice repeated across files appears once", () => {
    const dir = pkg({
      LICENSE: "Copyright (c) 2026 Same\n",
      NOTICE: "Copyright (c) 2026 Same\n",
    });
    expect(noticesFor(dir).notices).toEqual(["Copyright (c) 2026 Same"]);
  });

  test("a licence file with no holder reports files>0, so the entry can say which it is", () => {
    const dir = pkg({ LICENSE: "          Apache License\n\nTERMS AND CONDITIONS" });
    const got = noticesFor(dir);
    expect(got.notices).toEqual([]);
    expect(got.files).toBe(1);
  });

  test("no licence file at all reports files=0", () => {
    const dir = pkg({ "README.md": "nothing here" });
    expect(noticesFor(dir)).toEqual({ notices: [], files: 0 });
  });

  test("an UNREADABLE licence file THROWS rather than reading as absent", () => {
    // The fault this is about, and the reason it throws: EACCES on a licence file and a package
    // that ships none are different facts, and a generator that renders the second for the first
    // writes a confident gap into a legal artefact. A failed read is evidence about the read.
    //
    // Whether chmod 000 blocks this process is established FIRST, on a throwaway file, and the
    // result decides whether the case can run at all. The earlier version of this test asked the
    // question afterwards by calling noticesFor a second time -- but its own `finally` had already
    // restored the permission bit, so the second call read the file happily and the test passed
    // whatever the code did. A mutation replacing the throw with `continue` left it GREEN. A case
    // that undoes its own precondition before measuring cannot fail.
    const canary = pkg({ LICENSE: "x" });
    chmodSync(join(canary, "LICENSE"), 0o000);
    let enforced = false;
    try {
      readFileSync(join(canary, "LICENSE"), "utf8");
    } catch {
      enforced = true;
    }
    chmodSync(join(canary, "LICENSE"), 0o644);
    if (!enforced) return; // root, or a filesystem ignoring the bit: nothing to measure.

    const dir = pkg({ LICENSE: "Copyright (c) 2026 Hidden\n" });
    chmodSync(join(dir, "LICENSE"), 0o000);
    try {
      expect(() => noticesFor(dir)).toThrow(Unreadable);
    } finally {
      chmodSync(join(dir, "LICENSE"), 0o644);
    }
  });

  test("an unlistable directory THROWS rather than reporting no licence file", () => {
    const dir = join(mkdtempSync(join(tmpdir(), "notices-")), "does-not-exist");
    expect(() => noticesFor(dir)).toThrow(Unreadable);
  });

  test("a DIRECTORY named like a licence file is skipped, not read", () => {
    const dir = mkdtempSync(join(tmpdir(), "notices-"));
    mkdirSync(join(dir, "licenses"));
    writeFileSync(join(dir, "LICENSE"), "Copyright (c) 2026 Real\n");
    expect(noticesFor(dir).notices).toEqual(["Copyright (c) 2026 Real"]);
  });
});

describe("the limits paragraph", () => {
  test("is written by the generator, whatever the tree holds", () => {
    // The reader is kept as it is and its limit is stated; the statement must come out of
    // `render`, so that `gen:notices` rewrites it and `check:notices` fails on a hand edit.
    expect(render([])).toContain(LIMITS);
  });

  test("states the choice and the limit of the check, and no longer promises a widening", () => {
    expect(LIMITS).toContain("not complete");
    expect(LIMITS).toContain("kept as it is");
    expect(LIMITS).not.toContain("tracked separately");
  });

  test("the committed file carries the generated paragraph", () => {
    expect(readFileSync(TARGET, "utf8")).toContain(LIMITS);
  });
});
