// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Third-party files the bundle carries that are not npm dependencies (today: IBM Plex Sans SemiBold, TOKENS.md
 * "Display face"). They have no place in `pnpm licenses list`, so each folder that vendors some keeps a manifest
 * (`manifest.json`) with the name, version, source, copyright line, licence and the sha256 of every file.
 *
 * Read by `gen:notices` and `check:notices` (the "Bundled assets" section of THIRD_PARTY_NOTICES.md) and by
 * `check:licences`. Reading fails loudly when a file's sha256 is not the manifest's (the files ship unmodified: the
 * OFL reserved name rule) or when the licence file does not carry the copyright line the notice repeats.
 *
 * The licence allowlist for these files is separate from the runtime packages' one: OFL-1.1 is accepted here, for a
 * font, and nowhere else.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** The manifests, relative to the repository root. */
export const MANIFESTS = ["src/ds/fonts/manifest.json"] as const;

/** Licences a bundled asset may carry. Not the runtime packages' list (licence-policy.ts). */
export const ASSET_ALLOWED = ["OFL-1.1"] as const;

export interface AssetFile {
  file: string;
  sha256: string;
}

export interface Asset {
  name: string;
  package: string;
  version: string;
  source: string;
  from: string;
  copyright: string;
  licence: string;
  licenceFile: string;
  files: AssetFile[];
  /** The folder the manifest is in, relative to the repository root. */
  dir: string;
}

export class AssetMismatch extends Error {}

const sha256 = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");

/** One manifest's assets, with every file's hash and the licence file's copyright line checked. */
export function readManifest(path: string): Asset[] {
  const dir = dirname(path).replace(/\\/g, "/");
  const { assets } = JSON.parse(readFileSync(path, "utf8")) as { assets: Omit<Asset, "dir">[] };
  if (!Array.isArray(assets) || assets.length === 0) throw new AssetMismatch(`${path} lists no assets`);
  return assets.map((a) => {
    for (const key of ["name", "version", "source", "copyright", "licence", "licenceFile"] as const) {
      if (typeof a[key] !== "string" || a[key] === "") throw new AssetMismatch(`${path}: ${a.name ?? "an asset"} has no ${key}`);
    }
    for (const f of a.files) {
      const got = sha256(join(dir, f.file));
      if (got !== f.sha256) throw new AssetMismatch(`${dir}/${f.file} is not the file the manifest names (sha256 ${got}, expected ${f.sha256})`);
    }
    if (!a.files.some((f) => f.file === a.licenceFile)) throw new AssetMismatch(`${path}: ${a.licenceFile} is not in the file list`);
    if (!readFileSync(join(dir, a.licenceFile), "utf8").includes(a.copyright)) {
      throw new AssetMismatch(`${dir}/${a.licenceFile} does not carry the copyright line ${JSON.stringify(a.copyright)}`);
    }
    return { ...a, dir };
  });
}

export function readAssets(manifests: readonly string[] = MANIFESTS): Asset[] {
  return manifests.flatMap(readManifest).sort((a, b) => a.name.localeCompare(b.name, "en"));
}

/** The assets whose licence is not on the asset allowlist. */
export function assetsDisallowed(assets: Asset[]): Asset[] {
  return assets.filter((a) => !(ASSET_ALLOWED as readonly string[]).includes(a.licence));
}

/** The "Bundled assets" section of THIRD_PARTY_NOTICES.md. */
export function renderAssets(assets: Asset[]): string {
  const lines = [
    "",
    "# Bundled assets",
    "",
    "Files the bundle carries that are not npm dependencies, listed from the manifest beside them. Each ships",
    "unmodified; `pnpm check:notices` fails when a file's sha256 is not the manifest's.",
    "",
  ];
  for (const a of assets) {
    lines.push(`## ${a.name} ${a.version}`, "", `Licence: ${a.licence}`, `Home: ${a.source}`, `From: ${a.package} ${a.version}, ${a.from}`);
    lines.push(`Licence text: \`${a.dir}/${a.licenceFile}\``, "", `> ${a.copyright}`, "", "| File | sha256 |", "|---|---|");
    for (const f of a.files) lines.push(`| \`${f.file}\` | \`${f.sha256}\` |`);
    lines.push("");
  }
  return lines.join("\n");
}
