// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { AssetMismatch, assetsDisallowed, readAssets, readManifest, renderAssets, type Asset } from "./bundled-assets-policy";
import { isAllowed } from "./licence-policy";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");

/** A folder with one font file, its licence and a manifest; `edit` changes the manifest before it is written. */
function fixture(edit: (a: Record<string, unknown>) => void = () => {}): string {
  const dir = mkdtempSync(join(tmpdir(), "oaf-assets-"));
  writeFileSync(join(dir, "Face.woff2"), "font bytes");
  writeFileSync(join(dir, "LICENSE.txt"), "Copyright 2020 Someone\n\nOFL text");
  const asset: Record<string, unknown> = {
    name: "Face",
    package: "face",
    version: "1.0.0",
    source: "https://example.org/face",
    from: "release archive, unmodified",
    copyright: "Copyright 2020 Someone",
    licence: "OFL-1.1",
    licenceFile: "LICENSE.txt",
    files: [
      { file: "Face.woff2", sha256: hash("font bytes") },
      { file: "LICENSE.txt", sha256: hash("Copyright 2020 Someone\n\nOFL text") },
    ],
  };
  edit(asset);
  writeFileSync(join(dir, "manifest.json"), JSON.stringify({ assets: [asset] }));
  return join(dir, "manifest.json");
}

describe("bundled assets", () => {
  test("the shipped manifest matches its files and its licence is accepted", () => {
    const assets = readAssets();
    expect(assets.map((a) => `${a.name} ${a.version} ${a.licence}`)).toEqual(["IBM Plex Sans SemiBold 2.0.0 OFL-1.1"]);
    expect(assets[0].files.map((f) => f.file)).toEqual([
      "IBMPlexSans-SemiBold-Latin1.woff2",
      "IBMPlexSans-SemiBold-Latin2.woff2",
      "IBMPlexSans-SemiBold-Latin3.woff2",
      "IBMPlexSans-LICENSE.txt",
    ]);
    expect(assetsDisallowed(assets)).toEqual([]);
  });

  test("OFL-1.1 is accepted for a bundled asset only, never for a runtime package", () => {
    expect(isAllowed("OFL-1.1")).toBe(false);
    const asset = (licence: string) => ({ licence }) as Asset;
    expect(assetsDisallowed([asset("OFL-1.1")])).toEqual([]);
    expect(assetsDisallowed([asset("GPL-3.0")])).toEqual([asset("GPL-3.0")]);
  });

  test("a changed file fails: the files ship unmodified", () => {
    const path = fixture((a) => {
      (a.files as { sha256: string }[])[0].sha256 = hash("other bytes");
    });
    expect(() => readManifest(path)).toThrow(AssetMismatch);
  });

  test("a licence file without the copyright line fails", () => {
    const path = fixture((a) => {
      a.copyright = "Copyright 2021 Someone Else";
    });
    expect(() => readManifest(path)).toThrow(/does not carry the copyright line/);
  });

  test("a licence file outside the file list fails", () => {
    const path = fixture((a) => {
      a.files = (a.files as { file: string }[]).filter((f) => f.file !== "LICENSE.txt");
    });
    expect(() => readManifest(path)).toThrow(/not in the file list/);
  });

  test("the notices section names the copyright, licence and every file with its sha256", () => {
    const text = renderAssets(readManifest(fixture()));
    expect(text).toContain("# Bundled assets");
    expect(text).toContain("## Face 1.0.0");
    expect(text).toContain("Licence: OFL-1.1");
    expect(text).toContain("> Copyright 2020 Someone");
    expect(text).toContain(`| \`Face.woff2\` | \`${hash("font bytes")}\` |`);
  });
});
