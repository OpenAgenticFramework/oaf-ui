// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `pnpm check:module-case` (oaf-ui#177): no two tracked module paths may differ only by case.
 *
 * Reads the tracked file list from git, so it sees exactly what a fresh checkout would hold on
 * a case-insensitive filesystem. The rule itself is in `module-case-policy.ts`, under test.
 */
import { execFileSync } from "node:child_process";
import { collisions } from "./module-case-policy.ts";

const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter((f) => f.length > 0);

// A count of zero from an empty list is a statement about the list, not about the repository.
if (tracked.length === 0) {
  console.error("FAIL git ls-files returned nothing: run this inside the repository");
  process.exit(2);
}

const found = collisions(tracked);
for (const c of found) {
  console.error(`FAIL ${c.module} resolves from ${c.files.length} files: ${c.files.join(", ")}`);
}
console.log(
  `check:module-case — ${found.length} colliding module path(s) across ${tracked.length} tracked files`,
);
process.exit(found.length ? 1 : 0);
