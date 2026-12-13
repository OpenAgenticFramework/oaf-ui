// Shared reader for tokens/tokens.json (W3C DTCG). No dependencies: run with plain `node`.
// Token key = its JSON path without a leading "component." segment; CSS name = `--oaf-` + key with dots as dashes.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const TOKENS_JSON = join(ROOT, "tokens/tokens.json");
export const TOKENS_CSS = join(ROOT, "tokens/tokens.css");
export const TOKENS_MD = join(ROOT, "tokens/TOKENS.md");
export const THEMES = ["light", "dark"];

/** Flattens the DTCG tree into an ordered Map key -> {key, css, type, value, description, oaf, group}. */
export function loadTokens(file = TOKENS_JSON) {
  const tree = JSON.parse(readFileSync(file, "utf8"));
  const tokens = new Map();
  const walk = (node, path, type) => {
    const t = node.$type ?? type;
    if ("$value" in node) {
      const key = (path[0] === "component" ? path.slice(1) : path).join(".");
      tokens.set(key, {
        key,
        css: `--oaf-${key.replaceAll(".", "-")}`,
        type: t,
        value: node.$value,
        description: node.$description ?? "",
        oaf: node.$extensions?.oaf ?? {},
        group: path[0] === "component" ? `component.${path[1]}` : path[0],
      });
      return;
    }
    for (const [k, v] of Object.entries(node)) if (!k.startsWith("$") && v && typeof v === "object") walk(v, [...path, k], t);
  };
  walk(tree, [], undefined);
  return tokens;
}

const ALIAS = /^\{([^}]+)\}$/;
export const aliasOf = (v) => (typeof v === "string" ? ALIAS.exec(v)?.[1] : undefined);
const norm = (k) => (k.startsWith("component.") ? k.slice(10) : k);

/** Raw (unresolved) value of a token in a theme. */
export function rawValue(tok, theme) {
  return theme === "dark" && tok.oaf.dark !== undefined ? tok.oaf.dark : tok.value;
}

/** Fully resolved value in a theme (aliases followed, mixes computed to #rrggbb). */
export function resolve(tokens, key, theme, seen = new Set()) {
  key = norm(key);
  const tok = tokens.get(key);
  if (!tok) throw new Error(`unknown token {${key}}`);
  if (seen.has(key)) throw new Error(`alias cycle at {${key}}`);
  seen.add(key);
  if (tok.oaf.mix) {
    const [a, b, p] = tok.oaf.mix;
    return mixHex(resolve(tokens, aliasOf(a), theme, new Set(seen)), resolve(tokens, aliasOf(b), theme, new Set(seen)), p);
  }
  const resolveDeep = (v) => {
    const a = aliasOf(v);
    if (a) return resolve(tokens, a, theme, new Set(seen));
    if (v && typeof v === "object" && !Array.isArray(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolveDeep(x)]));
    return v;
  };
  return resolveDeep(rawValue(tok, theme));
}

/** Does the token's value differ between themes (directly or through what it reads)? */
export function isThemed(tokens, key) {
  const [l, d] = THEMES.map((t) => JSON.stringify(resolve(tokens, key, t)));
  return l !== d || tokens.get(norm(key)).oaf.dark !== undefined;
}

/** Every token key the token reads (aliases, mix operands, scaleBy). */
export function refsOf(tok) {
  const out = [];
  const scan = (v) => {
    const a = aliasOf(v);
    if (a) out.push(norm(a));
    else if (v && typeof v === "object") Object.values(v).forEach(scan);
  };
  scan(tok.value);
  scan(tok.oaf.dark);
  scan(tok.oaf.mobile);
  if (tok.oaf.mix) scan(tok.oaf.mix.slice(0, 2));
  if (tok.oaf.scaleBy) scan(tok.oaf.scaleBy);
  return out;
}

// ---- colour maths (sRGB, WCAG 2.x) ----
export function hexToRgba(hex) {
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(String(hex).trim());
  if (!m) throw new Error(`not a #rrggbb[aa] colour: ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, m[2] ? parseInt(m[2], 16) / 255 : 1];
}
const toHex = (rgb) => "#" + rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("");
/** color-mix(in srgb, a p%, b) */
export function mixHex(a, b, p) {
  const [x, y] = [hexToRgba(a), hexToRgba(b)];
  return toHex([0, 1, 2].map((i) => x[i] * (p / 100) + y[i] * (1 - p / 100)));
}
const channel = (c) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
export function luminance(hex) {
  const [r, g, b] = hexToRgba(hex).map(channel);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Replaces the text between `<!-- name:start -->` and `<!-- name:end -->` in a file. */
export function replaceBetween(file, name, body) {
  const src = readFileSync(file, "utf8");
  const start = `<!-- ${name}:start -->`;
  const end = `<!-- ${name}:end -->`;
  const i = src.indexOf(start);
  const j = src.indexOf(end);
  if (i < 0 || j < i) throw new Error(`${file}: markers for ${name} not found`);
  writeFileSync(file, src.slice(0, i + start.length) + "\n" + body.trim() + "\n" + src.slice(j));
}
