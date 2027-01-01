// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * How the licence scripts and their tests run `pnpm licenses list`.
 *
 * `npm_execpath` is the script of whatever package manager started the process. Under
 * `pnpm check:licences` that is pnpm, and running it directly avoids depending on PATH. Under `npx`,
 * an editor runner or `npm run` it is npm's `npx-cli.js` or `npm-cli.js`, and `node npx-cli.js
 * licenses list` fails with an error that has nothing to do with licences (#16). So it is used only
 * when its file name says it is pnpm; anything else falls back to `pnpm` on PATH.
 */
import { execFileSync } from "node:child_process";
import { basename } from "node:path";

export interface PnpmCommand {
  file: string;
  /** Arguments that go before the pnpm arguments (the script, when it is run by node). */
  prefix: string[];
}

/** `pnpm.cjs` or `pnpm.mjs` run by node, or a standalone `pnpm` executable. Nothing else is pnpm. */
export function pnpmCommand(execpath: string | undefined, node: string = process.execPath): PnpmCommand {
  const name = execpath ? basename(execpath) : "";
  if (/^pnpm\.[cm]?js$/.test(name)) return { file: node, prefix: [execpath as string] };
  if (/^pnpm(?:\.exe)?$/.test(name)) return { file: execpath as string, prefix: [] };
  return { file: "pnpm", prefix: [] };
}

/** The raw JSON of `pnpm licenses list --prod --json`. */
export function prodLicencesJson(
  execpath: string | undefined = process.env.npm_execpath,
  options: { maxBuffer?: number } = {},
): string {
  const { file, prefix } = pnpmCommand(execpath);
  return execFileSync(file, [...prefix, "licenses", "list", "--prod", "--json"], { encoding: "utf8", ...options });
}
