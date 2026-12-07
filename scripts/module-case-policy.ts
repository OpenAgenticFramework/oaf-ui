// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The rule behind `pnpm check:module-case` (oaf-ui#177).
 *
 * TypeScript resolves a bare specifier by trying each extension in turn, so `./Foo` tries
 * `Foo.ts` before `Foo.tsx`. On a case-insensitive filesystem -- macOS, Windows -- `Foo.ts`
 * and `foo.ts` are one file, so an import of the component `./Foo` resolves to the helper
 * `foo.ts` and the component is `undefined` at the import site.
 *
 * So the thing that must be unique is the MODULE path (no extension), case-folded -- not the
 * file path. `Foo.tsx` and `foo.ts` are two distinct filenames and collide anyway, which is
 * why a scan of file paths finds nothing and reports a repository as clean.
 */

/** Extensions TypeScript and Vite will try for a bare specifier. Longest first. */
const RESOLVED = [".d.ts", ".tsx", ".ts", ".jsx", ".js", ".mts", ".cts", ".mjs", ".cjs"] as const;

export interface Collision {
  /** The case-folded module path the members share. */
  readonly module: string;
  /** Every tracked file that resolves from it, in the order given. */
  readonly files: readonly string[];
}

/** The module path a file resolves from, or null if nothing would resolve to it. */
export function modulePath(file: string): string | null {
  for (const ext of RESOLVED) {
    if (file.endsWith(ext)) return file.slice(0, -ext.length);
  }
  return null;
}

/**
 * Every group of two or more files whose module paths differ only by case.
 *
 * Two spellings of ONE file are not a collision: a repository may legitimately be read on a
 * case-sensitive filesystem where `Foo.ts` and `foo.ts` are two files, and the fault is only
 * that two DIFFERENT module paths fold together.
 */
export function collisions(files: readonly string[]): Collision[] {
  const byFolded = new Map<string, string[]>();
  for (const file of files) {
    const mod = modulePath(file);
    if (mod === null) continue;
    const folded = mod.toLowerCase();
    const seen = byFolded.get(folded);
    if (seen) seen.push(file);
    else byFolded.set(folded, [file]);
  }
  const out: Collision[] = [];
  for (const [folded, group] of byFolded) {
    // One module path spelled one way, however many extensions, is fine.
    const spellings = new Set(group.map((f) => modulePath(f)));
    if (spellings.size > 1) out.push({ module: folded, files: group });
  }
  return out.sort((a, b) => a.module.localeCompare(b.module));
}
