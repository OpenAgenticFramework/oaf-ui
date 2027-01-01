// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `pnpm check:licences`: every runtime (production) dependency is MIT, ISC, BSD-2/3-Clause, Apache-2.0 or 0BSD, and
 * every bundled asset (bundled-assets-policy.ts: vendored files, not packages) carries a licence on its own list.
 */
import { assetsDisallowed, readAssets } from "./bundled-assets-policy.ts";
import { disallowed, type LicenceEntry } from "./licence-policy.ts";
import { prodLicencesJson } from "./pnpm-command.ts";

const raw = prodLicencesJson();
const report = JSON.parse(raw) as Record<string, LicenceEntry[]>;
const total = Object.values(report).reduce((n, pkgs) => n + pkgs.length, 0);
const bad = disallowed(report);
for (const p of bad) console.error(`FAIL ${p.name}@${p.versions.join(",")}: ${p.license}`);
console.log(`check:licences — ${total - bad.length} of ${total} runtime packages allowed`);
const assets = readAssets();
const badAssets = assetsDisallowed(assets);
for (const a of badAssets) console.error(`FAIL bundled asset ${a.name} ${a.version}: ${a.licence}`);
console.log(`check:licences: ${assets.length - badAssets.length} of ${assets.length} bundled assets allowed`);
process.exit(bad.length || badAssets.length || total === 0 ? 1 : 0);
