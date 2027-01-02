// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `pnpm check:bundle-size` (amendment A4; rules.md Budgets): the JavaScript the first page load
 * fetches is at most the budget below, gzipped. "First load" is every entry chunk and everything it
 * imports statically, read from Vite's build manifest; lazily imported chunks are not counted.
 *
 * **Raised from 300 KB to 304 KB on 21 Nov 2026 (oaf-ui#105), with the alternatives measured
 * first**, because the budget had 2.1 KB of headroom left and the next feature of any size was
 * going to fail whatever it was:
 *
 * | tree | first load |
 * |---|---|
 * | `72dcee0` (main, before the change) | **297.9 KB** — 99.3% of the old budget |
 * | plus the agent's `git` setting | **300.2 KB** (+2.3: ~1.4 code, ~0.9 the fourteen new strings) |
 * | …with that control code-split behind `lazy()` | **300.9 KB** — *worse* by 0.7 KB |
 * | …with `AgentProfile` made lazy in `App.tsx` | **no change**, and Rolldown says why |
 *
 * The control cannot be usefully split out: `select` and `input` are already in the first load, so
 * moving it behind `lazy()` adds a chunk and its Suspense machinery and saves nothing. And the
 * obvious structural lever does not work either — `AgentProfile` is imported statically by
 * `TestsPanel` and `AgentBuilder`, so making `App.tsx` import it lazily is an
 * `INEFFECTIVE_DYNAMIC_IMPORT`: it stays in the first load regardless.
 *
 * So this is a budget that needs the structural work doing, not a feature that needs shrinking.
 * That work is oaf-ui#107; this raise buys ~3.8 KB of headroom and no more, on purpose, so the next
 * change still meets a wall rather than a cliff.
 *
 * **Raised again, 304 KB to 316 KB, on 27 Nov 2026.** Main stood at
 * 303.9 KB, which left about 80 bytes of headroom. The no-model warning (oaf-ui#131,
 * OpenAgenticFramework#573) went 54 bytes over with nothing but two strings and a paragraph, and
 * two more screens were queued behind it. So trimming copy to fit was ruled out. The structural
 * work is still oaf-ui#107 (split the statically imported screens into lazy chunks), and this
 * number comes back down when that lands.
 *
 * **Raised again, 316 KB to 318 KB, on 28 Nov 2026** (OpenAgenticFramework#597). Main stood at
 * 315.1 KB. Changing a published agent adds Edit next version and its status line to the agent
 * page, which is in the first load. Measured first: the Versions tab with its roll back and the
 * "Change with the assistant" button were moved behind `lazy()` with their words in `i18n/lazy/`,
 * and the workflow-only words went with the (already lazy) editor; that took the first load from
 * 317.6 KB to 316.06 KB, 58 bytes over, and the last bytes move with how Rolldown splits the
 * shared chunks rather than with anything this change can trim.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

/**
 * **Lowered from 318 KB to 300 KB on 3 Dec 2026 (oaf-ui#107)**, the first time this number has gone
 * down. The agent profile left the first-load graph, which took the measured initial JavaScript from
 * **311.1 KB to 293.3 KB** -- so headroom goes from 6.9 KB to 6.7 KB *of a budget 18 KB smaller*,
 * and the four raises above are fully reversed.
 *
 * It is deliberately NOT set to 294 KB, which the tree would also fit: 294 would leave about 0.7 KB,
 * and 300 leaves 6.7 KB. That margin is the whole case for the number, and it is the honest figure
 * to quote rather than the 18 KB drop -- **6.7 KB is 0.2 KB LESS than main had.** Lowering the cap
 * does not by itself end the raise cycle; holding this number when the next feature hits it is what
 * would. (Each raise above records its own reason; read those rather than a single explanation for
 * all four.)
 *
 * **What stands between this and oaf-ui#107's 250 KB target, measured, not estimated:** the first
 * load is 293.3 KB and `i18n` is **91.9 KB gzip** of it -- 31%, and 291.5 KB raw. Both languages are
 * in it, verified by finding `Settings` and `Ajustes` in the built chunk. The mechanism for moving
 * words out already exists and already names this ticket (`src/i18n/lazy.ts`): a screen loaded
 * lazily carries its own catalogue under `i18n/lazy/`. Shrinking `en.json` and `es.json` that way is
 * the lever to try next. **43 KB is the gap to oaf-ui#107's 250 KB target, not a measured saving
 * from moving catalogues** -- nobody has measured that yet, and this header should not be read as
 * though somebody had. Code splitting is also not exhausted: `TestsPanel` and `TriggersAndApiTab`
 * are still reached statically from the entry for one constant each, the same shape this change
 * fixed for the profile.
 *
 * **13 Dec 2026, held at 300 KB.** The live run feedback (`useLiveRun`, `LiveRun`) took the first load
 * to 303.8 KB because `TestsPanel` reached it, and `App` reaches `TestsPanel` for `TESTS_TAB`. Both tab
 * constants now come from light modules whose panels load with the tab (`m06/lazyTab.tsx`;
 * `AgentTestsPanel`, `TriggersAndApi`): **303.8 to 297.1 KB**. With those panels lazy, their words and
 * the live run's moved to `i18n/lazy/` (`agentTests`, `agentTriggers`, `liveRun`): **to 293.3 KB**.
 * `RunPage`, `RunsList` and `PendingActions` are still static in `App`, with `poll.ts` and `sse.ts`.
 *
 * **Lowered from 300 KB to 264 KB on 1 Jan 2027 (oaf-ui#13).** `en.json` and `es.json` left the static
 * graph: each is its own chunk and a page fetches only its own language (`src/i18n/index.ts`). `main.tsx`
 * waits for that chunk before the first render, so it is still part of what a first paint costs, and this
 * check counts it: the larger of the two (`CATALOGUES`), so the figure holds for a Spanish reader too.
 * Measured against main at `d23cd7c`:
 *
 * | | first load |
 * |---|---|
 * | before, both languages in the static graph | **293.5 KB** |
 * | after, static graph alone | **216.3 KB** |
 * | after, static graph plus the larger catalogue (`es`, 41.0 KB) | **257.3 KB** (English, 37.2 KB: 253.5 KB) |
 *
 * 264 KB leaves 6.7 KB of headroom, what the 300 KB cap left when it was set. The rest of the way to
 * 250 KB is screen words that still sit in `en.json` and `es.json` and can move to `i18n/lazy/`.
 *
 * **Lowered from 264 KB to 240 KB on 2 Jan 2027 (oaf-ui#13), under the 250 KB goal.** The screens' words
 * left `en.json` and `es.json` for one catalogue per part of the app (`i18n/lazy/<part>Screen.json`:
 * agents, assistant, workflows, runs, connections, settings, setup, operator, canvas and five small ones),
 * added by each module that names one of their keys. A key moved only when every module naming it is in a
 * lazily loaded chunk of the build; a key a first-load module names, one only the fake API or the
 * development pages name (words the API sends as a `message_key`), one read by a one-word prefix
 * (`errors.${code}`, `status.`, `nav.`, `pages.`) and the shared sections (`errors`, `ds`, `ui`, `auth`,
 * `shell`) stayed. `test-setup.ts` fails any unit test that asks for a word whose catalogue is not in
 * (`testing/unloadedWords.ts`). Measured against main at `e0d9189`:
 *
 * | | before | after |
 * |---|---|---|
 * | `es.json`, raw | 161,718 B | 62,784 B |
 * | `es` catalogue chunk, gzip (the larger, counted) | 41.4 KB | 16.5 KB |
 * | `en` catalogue chunk, gzip | 37.6 KB | 15.1 KB |
 * | first load | **258.2 KB** | **233.5 KB** |
 *
 * 240 KB leaves 6.5 KB of headroom, about what the two caps before it left. Of the 233.5 KB, 146.1 KB is
 * `vendor` (React, Radix, i18next, React Query), 69.7 KB the app's own first-load code and 16.5 KB the
 * catalogue: the next lever is code, not words.
 */
export const BUDGET_BYTES = 240 * 1024;

/** The main catalogues: a page loads one of them, lazily, before its first render. */
const CATALOGUES = ["src/i18n/en.json", "src/i18n/es.json"];

interface Chunk {
  file: string;
  isEntry?: boolean;
  imports?: string[];
}

let manifest: Record<string, Chunk>;
try {
  manifest = JSON.parse(readFileSync("dist/.vite/manifest.json", "utf8")) as Record<string, Chunk>;
} catch {
  console.error("FAIL dist/.vite/manifest.json not found — run pnpm build first");
  process.exit(1);
}

const seen = new Set<string>();
const visit = (key: string) => {
  if (seen.has(key)) return;
  const chunk = manifest[key];
  if (!chunk) throw new Error(`manifest names ${key} but has no entry for it`);
  seen.add(key);
  for (const dep of chunk.imports ?? []) visit(dep);
};
const entries = Object.keys(manifest).filter((k) => manifest[k].isEntry);
if (entries.length === 0) {
  console.error("FAIL the manifest has no entry chunk");
  process.exit(1);
}
entries.forEach(visit);

const gzipSize = (file: string) => gzipSync(readFileSync(join("dist", file))).length;

let total = 0;
for (const key of seen) {
  const file = manifest[key].file;
  if (!file.endsWith(".js")) continue;
  const size = gzipSize(file);
  total += size;
  console.log(`  ${file}: ${(size / 1024).toFixed(1)} KB gzip`);
}
const missing = CATALOGUES.filter((key) => !manifest[key]);
if (missing.length > 0) {
  console.error(`FAIL the manifest has no chunk for ${missing.join(", ")}: the language catalogues must load on their own`);
  process.exit(1);
}
const [largest] = CATALOGUES.map((key) => ({ file: manifest[key].file, size: gzipSize(manifest[key].file) })).sort((a, b) => b.size - a.size);
total += largest.size;
console.log(`  ${largest.file}: ${(largest.size / 1024).toFixed(1)} KB gzip (the larger language catalogue, in before the first render)`);
console.log(`check:bundle-size — initial JavaScript ${(total / 1024).toFixed(1)} KB gzip of ${BUDGET_BYTES / 1024} KB`);
process.exit(total > BUDGET_BYTES || total === 0 ? 1 : 0);
