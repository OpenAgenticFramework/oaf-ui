// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** `pnpm check:licences`: every runtime (production) dependency is MIT, ISC, BSD-2/3-Clause, Apache-2.0 or 0BSD. */
import { execFileSync } from "node:child_process";
import { disallowed, type LicenceEntry } from "./licence-policy.ts";

// Under `pnpm check:licences`, npm_execpath is the running pnpm; use it rather than whatever is on PATH.
const pnpm = process.env.npm_execpath;
const args = ["licenses", "list", "--prod", "--json"];
const raw = pnpm?.match(/\.c?js$/)
  ? execFileSync(process.execPath, [pnpm, ...args], { encoding: "utf8" })
  : execFileSync(pnpm ?? "pnpm", args, { encoding: "utf8" });
const report = JSON.parse(raw) as Record<string, LicenceEntry[]>;
const total = Object.values(report).reduce((n, pkgs) => n + pkgs.length, 0);
const bad = disallowed(report);
for (const p of bad) console.error(`FAIL ${p.name}@${p.versions.join(",")}: ${p.license}`);
console.log(`check:licences — ${total - bad.length} of ${total} runtime packages allowed`);
process.exit(bad.length || total === 0 ? 1 : 0);
