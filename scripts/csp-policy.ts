// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The Content-Security-Policy that nginx serves (`security-headers.conf`, oaf-ui#188), read from that
 * file, and the checks `pnpm check:csp` runs over the built bundle against it. Pure functions, so
 * `csp-policy.test.ts` can feed each one the fault it exists to catch.
 *
 * What the bundle check is for: the policy allows script from this origin only, so an inline
 * `<script>`, an inline event handler, a script or stylesheet from another origin, or code that needs
 * `eval` would build, deploy and then fail in the browser console of whoever opens the page. This
 * moves that failure to the build. The browser suite (`playwright.csp.config.ts`) is the other half:
 * it serves the built bundle under this policy and fails on any violation a screen reports.
 */

/** Directive name to its source list, as written. */
export type Policy = Map<string, string[]>;

const HEADER = /add_header\s+Content-Security-Policy\s+"([^"]+)"/;

/** The CSP text in `security-headers.conf`, with `$oaf_api_origin` replaced by `apiOrigin`. */
export function policyText(conf: string, apiOrigin = ""): string {
  const m = HEADER.exec(conf);
  if (!m) throw new Error("security-headers.conf has no Content-Security-Policy add_header");
  return m[1].replace("$oaf_api_origin", apiOrigin).replace(/\s+;/g, ";").trim();
}

export function parsePolicy(text: string): Policy {
  const policy: Policy = new Map();
  for (const part of text.split(";")) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name) policy.set(name.toLowerCase(), sources);
  }
  return policy;
}

/** The sources that govern `directive`, falling back to `default-src` as a browser does. */
function sourcesFor(policy: Policy, directive: string): string[] {
  return policy.get(directive) ?? policy.get("default-src") ?? [];
}

/**
 * Whether `directive` lets the page load `ref`. A relative reference is this origin ('self'). Only
 * the source forms this policy uses are understood: 'self', a scheme (`data:`), an exact origin.
 */
export function allows(policy: Policy, directive: string, ref: string): boolean {
  const sources = sourcesFor(policy, directive);
  if (sources.includes("'none'")) return false;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(ref)?.[1]?.toLowerCase();
  if (!scheme && !ref.startsWith("//")) return sources.includes("'self'");
  if (scheme && scheme !== "http" && scheme !== "https") return sources.includes(`${scheme}:`);
  let origin: string;
  try {
    origin = new URL(ref, "https://self.invalid").origin;
  } catch {
    return false;
  }
  return sources.some((s) => s.toLowerCase() === origin.toLowerCase() || s === `${scheme}:`);
}

export interface Finding {
  file: string;
  problem: string;
}

const TAG = /<([a-zA-Z][a-zA-Z0-9-]*)(\s[^>]*)?>/g;
const ATTR = /([^\s=/>]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g;

function attributes(raw: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const m of raw.matchAll(ATTR)) {
    const value = m[2] ?? "";
    found.set(m[1].toLowerCase(), value.replace(/^["']|["']$/g, ""));
  }
  return found;
}

/** Each way an HTML page of the bundle would break under the policy. */
export function checkHtml(policy: Policy, file: string, html: string): Finding[] {
  const findings: Finding[] = [];
  const say = (problem: string) => findings.push({ file, problem });
  for (const m of html.matchAll(TAG)) {
    const tag = m[1].toLowerCase();
    const attrs = attributes(m[2] ?? "");
    for (const name of attrs.keys()) {
      if (/^on[a-z]+$/.test(name)) say(`<${tag} ${name}=…>: an inline event handler, which script-src does not allow`);
    }
    if (tag === "script") {
      const src = attrs.get("src");
      if (src === undefined) say("an inline <script>, which script-src does not allow");
      else if (!allows(policy, "script-src", src)) say(`<script src="${src}">: not allowed by script-src`);
    }
    if (tag === "link") {
      const href = attrs.get("href") ?? "";
      const rel = (attrs.get("rel") ?? "").toLowerCase().split(/\s+/);
      if (rel.includes("stylesheet") && !allows(policy, "style-src", href)) say(`<link rel="stylesheet" href="${href}">: not allowed by style-src`);
      if (rel.includes("modulepreload") && !allows(policy, "script-src", href)) say(`<link rel="modulepreload" href="${href}">: not allowed by script-src`);
      if (rel.includes("preload") || rel.includes("prefetch")) {
        // What it fetches is governed by the directive for its `as` type; an unknown type by default-src.
        const as = (attrs.get("as") ?? "").toLowerCase();
        const directive = { script: "script-src", style: "style-src", font: "font-src", image: "img-src", fetch: "connect-src", worker: "worker-src" }[as] ?? "default-src";
        if (!allows(policy, directive, href)) say(`<link rel="${rel.join(" ")}" href="${href}">: not allowed by ${directive}`);
      }
      if (rel.includes("icon") && !allows(policy, "img-src", href)) say(`<link rel="icon" href="${href}">: not allowed by img-src`);
    }
    if (tag === "style" && !sourcesFor(policy, "style-src").includes("'unsafe-inline'")) say("an inline <style>, which style-src does not allow");
    if ((tag === "img" || tag === "iframe") && attrs.has("src")) {
      const directive = tag === "img" ? "img-src" : "frame-src";
      if (!allows(policy, directive, attrs.get("src")!)) say(`<${tag} src="${attrs.get("src")}">: not allowed by ${directive}`);
    }
  }
  return findings;
}

/** A stylesheet's `@import` and `url()` targets, against style-src and img-src or font-src. */
export function checkCss(policy: Policy, file: string, css: string): Finding[] {
  const findings: Finding[] = [];
  for (const m of css.matchAll(/@import\s+(?:url\()?\s*["']?([^"')\s;]+)/g)) {
    if (!allows(policy, "style-src", m[1])) findings.push({ file, problem: `@import ${m[1]}: not allowed by style-src` });
  }
  for (const m of css.matchAll(/url\(\s*["']?([^"')]+?)["']?\s*\)/g)) {
    const ref = m[1].trim();
    if (ref.startsWith("#")) continue; // an SVG fragment reference, not a load
    const font = /\.(woff2?|ttf|otf|eot)(\?|#|$)/i.test(ref) || ref.startsWith("data:font/") || ref.startsWith("data:application/font");
    const directive = font ? "font-src" : "img-src";
    if (!allows(policy, directive, ref)) findings.push({ file, problem: `url(${ref.slice(0, 60)}): not allowed by ${directive}` });
  }
  return findings;
}

/** Code that only runs with `'unsafe-eval'`, which script-src does not have. */
export function checkJs(policy: Policy, file: string, js: string): Finding[] {
  if (sourcesFor(policy, "script-src").includes("'unsafe-eval'")) return [];
  const findings: Finding[] = [];
  if (/\bnew\s+Function\s*\(/.test(js)) findings.push({ file, problem: "new Function(…), which script-src does not allow" });
  if (/(^|[^.\w$])eval\s*\(/.test(js)) findings.push({ file, problem: "eval(…), which script-src does not allow" });
  return findings;
}
