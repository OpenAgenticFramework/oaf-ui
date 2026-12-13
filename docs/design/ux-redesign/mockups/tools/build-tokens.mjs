// tokens/tokens.json -> tokens/tokens.css + the reference tables in tokens/TOKENS.md.
// Usage: node tools/build-tokens.mjs          (write)
//        node tools/build-tokens.mjs --check  (exit 1 if tokens.css is stale or a derived $value is out of date)
import { readFileSync, writeFileSync } from "node:fs";
import { TOKENS_CSS, TOKENS_MD, aliasOf, isThemed, loadTokens, rawValue, refsOf, replaceBetween, resolve } from "./tokens-lib.mjs";

const tokens = loadTokens();
const check = process.argv.includes("--check");
const cssName = (key) => tokens.get(key.startsWith("component.") ? key.slice(10) : key).css;

// CSS expression for a raw value (aliases stay live as var() so brand overrides cascade).
function expr(tok, raw) {
  if (tok.oaf.mix) {
    const [a, b, p] = tok.oaf.mix;
    return `color-mix(in srgb, var(${cssName(aliasOf(a))}) ${p}%, var(${cssName(aliasOf(b))}))`;
  }
  const one = (v) => {
    const a = aliasOf(v);
    if (a) return `var(${cssName(a)})`;
    if (Array.isArray(v) && tok.type === "cubicBezier") return `cubic-bezier(${v.join(", ")})`;
    if (Array.isArray(v)) return v.map((f) => (/[\s-]/.test(f) && !/^[a-z-]+$/.test(f) ? `"${f}"` : f)).join(", ");
    if (v && typeof v === "object") return [v.offsetX, v.offsetY, v.blur, v.spread].join(" ") + " " + one(v.color);
    return String(v);
  };
  let out = one(raw);
  if (tok.oaf.scaleBy) out = `calc(${out} * var(${cssName(aliasOf(tok.oaf.scaleBy))}))`;
  return out;
}

// Which tokens must be (re)declared on every themed subtree: anything whose value depends on the theme
// through a var() it reads. Declared on `:root, [data-theme]` so a `[data-theme=dark]` panel inside a
// light page recomputes them (custom properties are inherited as computed values).
const dependsOnTheme = new Map();
const depends = (key) => {
  if (dependsOnTheme.has(key)) return dependsOnTheme.get(key);
  dependsOnTheme.set(key, false);
  const tok = tokens.get(key);
  const v = tok.oaf.dark === undefined && (refsOf(tok).some((r) => tokens.get(r).oaf.dark !== undefined || depends(r)) || !!tok.oaf.mix);
  dependsOnTheme.set(key, v);
  return v;
};

const blocks = { constants: [], light: [], dark: [], derived: [], mobile: [] };
let lastGroup = "";
for (const tok of tokens.values()) {
  const line = (v) => `  ${tok.css}: ${v};`;
  if (tok.oaf.dark !== undefined) {
    blocks.light.push(line(expr(tok, tok.value)));
    blocks.dark.push(line(expr(tok, tok.oaf.dark)));
  } else if (depends(tok.key)) {
    blocks.derived.push(line(expr(tok, tok.value)));
  } else {
    if (tok.group !== lastGroup) blocks.constants.push(`\n  /* ${tok.group} */`);
    lastGroup = tok.group;
    blocks.constants.push(line(expr(tok, tok.value)));
  }
  if (tok.oaf.mobile !== undefined) blocks.mobile.push(`    ${tok.css}: ${expr(tok, tok.oaf.mobile)};`);
}

const css = `/*
 * OAF design tokens — GENERATED from tokens.json by tools/build-tokens.mjs. Do not edit by hand.
 * Layers: --oaf-ref-* (primitives: only this file reads them) -> --oaf-* semantic -> --oaf-<component>-*.
 * Theme: <html data-theme="light|dark">; any element with data-theme re-themes its subtree.
 * Brand: override only --oaf-brand-* (on :root) and re-run the contrast check.
 */
:root {${blocks.constants.join("\n")}
}

/* Theme values: light */
:root,
[data-theme="light"] {
  color-scheme: light;
${blocks.light.join("\n")}
}

/* Theme values: dark */
[data-theme="dark"] {
  color-scheme: dark;
${blocks.dark.join("\n")}
}

/* Derived from theme values: recomputed on every themed subtree */
:root,
[data-theme] {
${blocks.derived.join("\n")}
}

/* Mobile and touch: bigger targets, tighter gutter */
@media (max-width: 599px), (pointer: coarse) {
  :root,
  [data-theme] {
${blocks.mobile.join("\n")}
  }
}
`;

// Derived (mix) tokens keep a precomputed light $value in the JSON for tools that cannot do color-mix.
const stale = [];
for (const tok of tokens.values()) {
  if (!tok.oaf.mix) continue;
  const want = resolve(tokens, tok.key, "light");
  if (String(tok.value).toLowerCase() !== want) stale.push(`${tok.key}: $value ${tok.value} should be ${want}`);
}

// Reference tables for TOKENS.md.
const show = (tok, theme) => {
  const v = resolve(tokens, tok.key, theme);
  if (v && typeof v === "object" && !Array.isArray(v)) return `\`${v.offsetX} ${v.offsetY} ${v.blur} ${v.color}\``;
  if (Array.isArray(v)) return tok.type === "cubicBezier" ? `\`cubic-bezier(${v.join(", ")})\`` : "system stack";
  return `\`${v}\``;
};
const esc = (s) => String(s ?? "").replaceAll("|", "\\|");
const pairs = (tok) =>
  [
    tok.oaf.text?.length ? "text on " + tok.oaf.text.map((k) => `\`${cssName(k).slice(6)}\``).join(", ") : "",
    tok.oaf.nonText?.length ? "≥3:1 on " + tok.oaf.nonText.map((k) => `\`${cssName(k).slice(6)}\``).join(", ") : "",
  ]
    .filter(Boolean)
    .join("; ");

const groups = new Map();
for (const tok of tokens.values()) {
  if (tok.group === "ref") continue;
  if (!groups.has(tok.group)) groups.set(tok.group, []);
  groups.get(tok.group).push(tok);
}
let md = "";
for (const [group, list] of groups) {
  const themed = list.some((t) => isThemed(tokens, t.key));
  const hasPairs = list.some((t) => t.oaf.text || t.oaf.nonText);
  md += `\n#### \`${group}\`\n\n`;
  md += `| Token | ${themed ? "Light | Dark" : "Value"} | Role | Don't use for${hasPairs ? " | Allowed pairings" : ""} |\n`;
  md += `|---|${themed ? "---|---" : "---"}|---|---${hasPairs ? "|---" : ""}|\n`;
  for (const t of list) {
    const val = themed ? `${show(t, "light")} | ${show(t, "dark")}` : show(t, "light");
    const ref = aliasOf(rawValue(t, "light"));
    const role = esc(t.description) + (ref && !t.description ? `= \`${cssName(ref)}\`` : "");
    md += `| \`${t.css}\` | ${val} | ${role} | ${esc(t.oaf.avoid)}${hasPairs ? ` | ${pairs(t)}` : ""} |\n`;
  }
}
const refs = [...tokens.values()].filter((t) => t.group === "ref");
md += `\n#### \`ref\` (primitives — never in a screen or component)\n\n`;
const byFamily = Map.groupBy(refs, (t) => t.key.split(".")[1]);
for (const [fam, list] of byFamily) md += `- **${fam}**: ${list.map((t) => `\`${t.key.split(".").slice(2).join(".")}\` ${show(t, "light")}`).join(" · ")}\n`;

if (check) {
  const current = readFileSync(TOKENS_CSS, "utf8");
  const problems = [...stale, ...(current === css ? [] : ["tokens.css is stale: run node tools/build-tokens.mjs"])];
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  console.log("tokens up to date");
} else {
  writeFileSync(TOKENS_CSS, css);
  replaceBetween(TOKENS_MD, "generated:tokens", md);
  if (stale.length) console.warn("Update these derived $value in tokens.json:\n" + stale.join("\n"));
  console.log(`wrote tokens.css (${tokens.size} tokens) and TOKENS.md tables`);
}

