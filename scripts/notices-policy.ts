// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * How THIRD_PARTY_NOTICES.md is built. `third-party-notices.ts` writes it and
 * `third-party-notices-check.ts` verifies it; both are one-line runners because package.json may
 * invoke a TypeScript script only as exactly `tsx scripts/<name>.ts` (scripts/ts-runner.test.ts),
 * so an argument like `--check` is not available and the two modes are two files.
 *
 * Why the file has to exist: every runtime licence this project allows except 0BSD -- MIT, ISC,
 * BSD-2-Clause, BSD-3-Clause, Apache-2.0 -- requires the copyright notice be retained in
 * distributions. The repository's own NOTICE carries this project's Apache boilerplate and says
 * nothing about the packages inside the bundle, so on its own it satisfies none of them.
 *
 * The failure that matters here is not a crash, it is **a notices file that looks complete and is
 * not**, because nothing downstream can tell the two apart. Four of the decisions below exist for
 * that reason and are worth stating:
 *
 *  - **Every** licence-like file in a package is read, not the first. A package can ship a generic
 *    `LICENSE` and put its attribution in `NOTICE` or `LICENSE.APACHE`, and taking the first
 *    alphabetically would drop exactly the line the licence requires.
 *  - A copyright line's **continuation lines** are kept, and a short line like `(c) 2026 X` is
 *    kept. An earlier version required more than ten characters and took single lines only, which
 *    silently truncated holders.
 *  - A **read failure is never reported as an absence.** `EACCES` on a licence file and a package
 *    that genuinely ships none are different facts, and only one of them is safe to record. An
 *    unreadable package makes the generator throw rather than write a confident gap.
 *  - The notice is read from the package's **own licence file**, not its manifest `author` field.
 *    The two disagree often and the licences require the notice as given, not a paraphrase.
 *
 * Determinism matters as much as completeness, because `check:notices` compares the committed file
 * with a fresh render: anything order-dependent would fail for a reason nobody can act on. Packages
 * are sorted by name then licence, versions are sorted, notices are deduplicated in first-seen
 * order, and no absolute path reaches the output.
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

type Entry = {
  name: string;
  versions: string[];
  paths: string[];
  license: string;
  author?: string;
  homepage?: string;
};

export const TARGET = "THIRD_PARTY_NOTICES.md";

/** Anything a package might put its licence or attribution in. */
const LICENCE_FILE = /^(LICEN[CS]E|COPYING|NOTICE|AUTHORS|COPYRIGHT)([-._].*)?$/i;
/** A notice line. `Portions copyright` is included: it is a holder statement, not prose. */
const COPYRIGHT = /^([*>\s]*)((portions\s+)?copyright|\(c\)|©)/i;
/** Where a licence's terms begin: past here, "copyright" appears in prose, not in notices. */
const TERMS = /^(permission is hereby|redistribution and use|terms and conditions|this software is provided)/i;
/** A continuation of a copyright line: an indented or short line before a blank one. */
const CONTINUES = /^(all rights reserved|and (others|contributors|affiliates)|<|\()/i;

export class Unreadable extends Error {}

/**
 * The copyright notices in one licence text. Scanning stops at the terms: measured across this
 * project's 116 runtime packages, reading further finds five more matches and all five are
 * boilerplate prose -- the MIT disclaimer's "COPYRIGHT HOLDERS BE LIABLE" and Apache-2.0's
 * "copyright notice that is included in or attached to the work" -- so the wider scan is the worse
 * instrument. A notice placed after the terms is a real limit and is written down here rather than
 * guessed at; no package in this tree does it.
 */
export function noticesIn(text: string): string[] {
  const out: string[] = [];
  const lines = text.split(/\r\n|\r|\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (TERMS.test(line)) break;
    if (!COPYRIGHT.test(line)) continue;
    // Keep the holder's continuation lines: a name can wrap, and dropping the rest of it is a
    // truncated notice that reads like a complete one.
    const parts = [line];
    for (let j = i + 1; j < lines.length; j++) {
      const next = lines[j].trim();
      if (!next || COPYRIGHT.test(next) || TERMS.test(next)) break;
      if (!CONTINUES.test(next) && !/^[A-Z<(]/.test(next)) break;
      parts.push(next);
      i = j;
    }
    out.push(parts.join(" "));
  }
  return out;
}

/**
 * Every notice in every licence-like file of a package directory, deduplicated in first-seen order.
 * Throws rather than returning nothing when a file exists and cannot be read: a missing notice and
 * an unreadable one must not produce the same output.
 */
export function noticesFor(dir: string): { notices: string[]; files: number } {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch (cause) {
    throw new Unreadable(`cannot list ${dir}`, { cause });
  }
  const seen = new Set<string>();
  const notices: string[] = [];
  let files = 0;
  for (const n of names.filter((x) => LICENCE_FILE.test(x)).sort()) {
    const p = join(dir, n);
    let text: string;
    try {
      if (!statSync(p).isFile()) continue;
      text = readFileSync(p, "utf8");
    } catch (cause) {
      // ENOENT is the one read failure that genuinely means absence -- a dangling symlink, which
      // some packages ship pointing at a file their published tarball omits. Throwing on it would
      // block every build for a package that is merely untidy. Every other failure (EACCES, EISDIR,
      // EIO) is the instrument failing and must not be rendered as a package's contents.
      if ((cause as NodeJS.ErrnoException)?.code === "ENOENT") continue;
      throw new Unreadable(`cannot read ${p}`, { cause });
    }
    // Counted even when it holds no notice: the file EXISTS, so "ships no licence file" would be
    // false, and the two gap messages say different things.
    files++;
    if (!text.trim()) continue;
    for (const notice of noticesIn(text)) {
      if (!seen.has(notice)) {
        seen.add(notice);
        notices.push(notice);
      }
    }
  }
  return { notices, files };
}

export function read(): Entry[] {
  const pnpm = process.env.npm_execpath;
  const args = ["licenses", "list", "--prod", "--json"];
  const raw = pnpm?.match(/\.c?js$/)
    ? execFileSync(process.execPath, [pnpm, ...args], { encoding: "utf8", maxBuffer: 64 << 20 })
    : execFileSync(pnpm ?? "pnpm", args, { encoding: "utf8", maxBuffer: 64 << 20 });
  const report = JSON.parse(raw) as Record<string, Entry[]>;
  const all: Entry[] = [];
  for (const [license, pkgs] of Object.entries(report)) {
    for (const p of pkgs) {
      all.push({
        ...p,
        license: p.license ?? license,
        versions: [...(p.versions ?? [])].sort((a, b) => a.localeCompare(b, "en")),
        paths: [...(p.paths ?? [])].sort((a, b) => a.localeCompare(b, "en")),
      });
    }
  }
  // Sorted by name then licence: a package can appear under two licences, so the name alone leaves
  // ties, and a tie resolved by pnpm's report order is not deterministic.
  all.sort((a, b) => a.name.localeCompare(b.name, "en") || a.license.localeCompare(b.license, "en"));
  return all;
}

/**
 * The limits paragraph of the generated file. It records a choice, not a pending fix: the reader
 * is kept as it is and its limit is stated, rather than widened case by case or compared against
 * a second attribution generator (decided 2026-12-31, issue #19). It lives here so that it is
 * written by the generator, and a test can hold the file to it.
 */
export const LIMITS =
  "**What this file does not reach.** It reads notices from files named like a licence in each " +
  "package's own directory, decoded as UTF-8, and stops at the licence terms. So it does not " +
  "see a notice in a subdirectory such as `LICENSES/MIT.txt`, one placed after the terms, one " +
  "in a non-UTF-8 encoding, an Apache `NOTICE` attribution written as prose rather than as a " +
  "copyright line, or a holder named only in a manifest. None of those shapes occurs in this " +
  "tree today, and `pnpm check:notices` cannot report one appearing: it renders the file the " +
  "same way and would simply agree, so it proves the file is current, not complete. The reader " +
  "is kept as it is and this limit is the recorded choice: no second source is compared and " +
  "the reader is not widened. When a dependency is added or upgraded, open its licence files " +
  "and check them against these shapes by hand.";

export function render(entries: Entry[]): string {
  const byLicence = new Map<string, number>();
  for (const e of entries) byLicence.set(e.license, (byLicence.get(e.license) ?? 0) + 1);
  const counts = [...byLicence.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en"))
    .map(([l, n]) => `${l} (${n})`)
    .join(", ");

  const bodies: string[] = [];
  let withNotice = 0;
  let fileNoHolder = 0;
  let noFile = 0;
  let notInspected = 0;

  for (const e of entries) {
    // Every installed copy, not just the first: two versions of a package can carry different
    // notices, and taking one would drop the other while listing both versions in the heading.
    const seen = new Set<string>();
    const notices: string[] = [];
    let files = 0;
    for (const dir of e.paths) {
      const got = noticesFor(dir);
      files += got.files;
      for (const n of got.notices) {
        if (!seen.has(n)) {
          seen.add(n);
          notices.push(n);
        }
      }
    }

    const lines = [`## ${e.name} ${e.versions.join(", ")}`, "", `Licence: ${e.license}`];
    if (e.homepage) lines.push(`Home: ${e.homepage}`);
    lines.push("");
    if (notices.length) {
      withNotice++;
      for (const n of notices) lines.push(`> ${n}`);
    } else if (e.paths.length === 0) {
      notInspected++;
      lines.push(
        "> No installed copy of this package was found to inspect, so nothing is claimed about " +
          "what it ships. This is a gap in the generator's input, not a finding about the package.",
      );
    } else if (files > 0) {
      fileNoHolder++;
      lines.push("> The package ships a licence file that states no copyright holder.");
    } else {
      noFile++;
      lines.push(
        `> The package ships no licence file. Its manifest declares ${e.license}` +
          (e.author ? ` and names \`${e.author}\` as author.` : " and names no author."),
      );
    }
    lines.push("");
    bodies.push(lines.join("\n"));
  }

  const head = [
    "# Third-party notices",
    "",
    "The user interface ships the packages below inside its bundle. Each is listed with the",
    "copyright notice from its own licence files where it states one — which MIT, ISC, BSD and",
    "Apache-2.0 all require be retained in a distribution — and with what it states instead where",
    "it does not. This project's own licence and copyright are in `LICENSE` and `NOTICE`; nothing",
    "here changes them.",
    "",
    "GENERATED by `pnpm gen:notices` from the production dependency tree. Do not edit by hand:",
    "`pnpm check:notices` fails when this file is not what that command would write.",
    "",
    `Runtime packages: **${entries.length}**. Licences: ${counts}.`,
    "",
    `Of these, **${withNotice}** state a copyright holder in a licence file they ship, ` +
      `${fileNoHolder} with a licence file that names none, ${noFile} with no licence file at ` +
      `all, and ${notInspected} with no installed copy to inspect. Each of those three is said so ` +
      "in its own entry rather than filled in from a manifest field, because an honest gap can be " +
      "reviewed and a plausible guess cannot. `0BSD` is listed although it requires no notice, " +
      "since a reader cannot tell *not required* from *forgotten*.",
    "",
    LIMITS,
    "",
  ].join("\n");

  return head + bodies.join("\n");
}
