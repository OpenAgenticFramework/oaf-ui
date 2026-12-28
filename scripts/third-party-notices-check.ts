// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `pnpm check:notices`: fail when THIRD_PARTY_NOTICES.md is not what `pnpm gen:notices` would
 * write. A dependency change that nobody regenerates the file for leaves it silently incomplete,
 * and every runtime licence here except 0BSD requires the notice be retained.
 *
 * A read failure that is not "absent" gets its own message. "Missing, run gen:notices" is wrong
 * advice for a permissions error or a directory, and wrong advice about a licence artefact is
 * worse than none.
 */
import { readFileSync } from "node:fs";

import { readAssets, renderAssets } from "./bundled-assets-policy.ts";
import { read, render, TARGET } from "./notices-policy.ts";

const expected = render(read()) + renderAssets(readAssets());
let current: string;
try {
  current = readFileSync(TARGET, "utf8");
} catch (err) {
  const code = (err as NodeJS.ErrnoException).code;
  if (code === "ENOENT") {
    console.error(`check:notices — ${TARGET} is missing. Run \`pnpm gen:notices\`.`);
  } else {
    console.error(`check:notices — ${TARGET} could not be read (${code ?? "unknown"}). ` +
      "That is not the same as absent, so regenerating is not the fix; look at the path.");
  }
  process.exit(1);
}
if (current !== expected) {
  console.error(
    `check:notices — ${TARGET} is not what the dependency tree says. ` +
      "Run `pnpm gen:notices` and commit the result.",
  );
  process.exit(1);
}
console.log(`check:notices: ${TARGET} matches the production dependency tree and the bundled assets`);
