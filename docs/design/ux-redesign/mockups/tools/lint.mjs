// Static checks for the mockups. Usage: node tools/lint.mjs [files...]   (default: everything)
// - no raw values (hex/rgb/hsl colours, px/rem/em/ms/s lengths, numeric z-index) outside tokens/ and icons.css
// - every var(--oaf-*) exists; screens never read --oaf-ref-*
// - every oaf-* class used in HTML exists in components.css; every data-icon exists
// - one <h1> per screen, <html lang>, the three standard includes
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { ROOT } from "./tokens-lib.mjs";

const read = (p) => readFileSync(join(ROOT, p), "utf8");
const tokensCss = read("tokens/tokens.css");
const componentsCss = read("components/components.css");
const iconsCss = read("components/icons.css");
const defined = new Set([...(tokensCss + componentsCss + iconsCss).matchAll(/(--oaf-[\w-]+)\s*:/g)].map((m) => m[1]));
const classes = new Set([...componentsCss.matchAll(/\.(oaf-[\w-]+)/g)].map((m) => m[1]));
const icons = new Set([...iconsCss.matchAll(/\[data-icon="([\w-]+)"\]/g)].map((m) => m[1]));

const RAW = [
  [/#[0-9a-fA-F]{3,8}\b/g, "raw colour"],
  [/\b(?:rgba?|hsla?|oklch|oklab)\(/g, "raw colour function"],
  [/(?<![\w-])-?\d*\.?\d+(?:px|rem|em|ms|s)\b/g, "raw length/duration"],
  [/z-index:\s*-?\d+/g, "raw z-index"],
];

const problems = [];
const report = (file, msg) => problems.push(`${file}: ${msg}`);

function lintCss(file, css, { screen }) {
  // Allowed exceptions: @media breakpoints (CSS cannot read variables there) and lines marked lint-allow.
  const body = css
    .split("\n")
    .filter((l) => !l.includes("lint-allow"))
    .join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/url\("data:[^"]*"\)/g, "")
    .replace(/@media[^{]*/g, "");
  for (const [re, what] of RAW) for (const m of body.matchAll(re)) report(file, `${what} "${m[0]}"`);
  for (const m of body.matchAll(/var\((--oaf-[\w-]+)/g)) {
    if (!defined.has(m[1]) && !m[1].startsWith("--_")) report(file, `unknown token ${m[1]}`);
    if (screen && m[1].startsWith("--oaf-ref-")) report(file, `screens must not read ${m[1]} (use a semantic token)`);
  }
}

function lintHtml(file, html) {
  const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");
  const inline = [...html.matchAll(/\sstyle="([^"]*)"/g)].map((m) => m[1]).join(";\n");
  lintCss(file, styles + "\n" + inline, { screen: true });
  const markup = html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<!--[\s\S]*?-->/g, "");
  for (const m of markup.matchAll(/class="([^"]*)"/g))
    for (const c of m[1].split(/\s+/)) if (c.startsWith("oaf-") && !classes.has(c)) report(file, `unknown class .${c}`);
  for (const m of markup.matchAll(/data-icon="([\w-]+)"/g)) if (!icons.has(m[1])) report(file, `unknown icon "${m[1]}" (add it in tools/build-icons.mjs)`);
  if (!/<html[^>]*\slang="/.test(html)) report(file, "missing <html lang>");
  if (file.startsWith("screens/")) {
    const h1 = (markup.match(/<h1[\s>]/g) ?? []).length;
    if (h1 !== 1) report(file, `${h1} <h1> elements (exactly one per view)`);
    for (const inc of ["../tokens/tokens.css", "../components/components.css", "mock.js"])
      if (!html.includes(inc)) report(file, `missing include ${inc}`);
  }
  if (/\b(?:src|href)="(?:https?:)?\/\//.test(markup)) report(file, "external URL (no requests outside the mockups)");
}

const all = [
  "components/components.css",
  "index.html",
  ...readdirSync(join(ROOT, "screens")).filter((f) => f.endsWith(".html")).map((f) => `screens/${f}`),
];
const files = process.argv.slice(2).length ? process.argv.slice(2).map((f) => relative(ROOT, join(process.cwd(), f))) : all;
for (const f of files) {
  let src;
  try {
    src = read(f);
  } catch {
    continue;
  }
  if (f.endsWith(".css")) lintCss(f, src, { screen: false });
  else lintHtml(f, src);
}
if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\n${problems.length} problem(s)`);
  process.exit(1);
}
console.log(`lint ok (${files.length} files)`);
