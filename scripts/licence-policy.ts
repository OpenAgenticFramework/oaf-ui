// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The runtime licence allowlist (M16 section 7) and how a package's licence expression is judged.
 * 0BSD was added by the owner on 2026-10-31 (OpenAgenticFramework#114): Radix pulls in tslib.
 */
export const ALLOWED = ["MIT", "ISC", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0", "0BSD"] as const;

/**
 * Whether an SPDX expression is acceptable. `AND` binds tighter than `OR` and parentheses group, as in
 * the SPDX specification: an `OR` needs one acceptable side, an `AND` needs both. A malformed
 * expression is refused rather than guessed.
 */
export function isAllowed(expression: string): boolean {
  const tokens = expression.match(/\(|\)|[^\s()]+/g) ?? [];
  let pos = 0;
  const peek = () => tokens[pos];
  // or := and ("OR" and)* ; and := atom ("AND" atom)* ; atom := id | "(" or ")"
  const parseOr = (): boolean | null => {
    let value = parseAnd();
    while (value !== null && peek() === "OR") {
      pos++;
      const right = parseAnd();
      if (right === null) return null;
      value = value || right;
    }
    return value;
  };
  const parseAnd = (): boolean | null => {
    let value = parseAtom();
    while (value !== null && peek() === "AND") {
      pos++;
      const right = parseAtom();
      if (right === null) return null;
      value = value && right;
    }
    return value;
  };
  const parseAtom = (): boolean | null => {
    const token = tokens[pos++];
    if (token === undefined || token === ")" || token === "AND" || token === "OR") return null;
    if (token === "(") {
      const inner = parseOr();
      return tokens[pos++] === ")" ? inner : null;
    }
    return (ALLOWED as readonly string[]).includes(token);
  };
  const result = parseOr();
  return result === true && pos === tokens.length;
}

export interface LicenceEntry {
  name: string;
  versions: string[];
  license: string;
}

/** `pnpm licenses list --prod --json` answers `{ "<licence>": [{name, versions, ...}] }`. */
export function disallowed(report: Record<string, LicenceEntry[]>): LicenceEntry[] {
  return Object.entries(report).flatMap(([licence, pkgs]) => (isAllowed(licence) ? [] : pkgs.map((p) => ({ ...p, license: licence }))));
}
