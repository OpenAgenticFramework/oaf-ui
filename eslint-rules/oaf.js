// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The UI's own lint rules (ADR 0007 points 2 and 5, ADR 0011):
 *   oaf/no-literal-strings  every user-facing string goes through useT
 *   oaf/no-raw-fetch        nothing outside src/api/ calls fetch (or EventSource, XMLHttpRequest)
 *   oaf/no-raw-colours      components use tokens, never a colour value or a palette class
 *   oaf/control-target      a standalone button or link has a 44 px target (TOKENS.md "Sizes")
 *   oaf/no-raw-font-family  components use the family tokens, never a font name (TOKENS.md "Display face")
 *   oaf/no-colour-borders   no border, outline, ring or side stripe in a colour (TOKENS.md "No coloured borders")
 *   oaf/no-raw-switch       a screen draws a switch only through the design system's Switch (COMPONENTS.md "Switch")
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

const LETTER = /\p{L}/u;
// Attributes whose text a person reads or hears.
const TEXT_ATTRIBUTES = new Set(["aria-label", "aria-description", "aria-roledescription", "aria-valuetext", "title", "placeholder", "alt", "label"]);

function isStringLiteral(node) {
  return (node.type === "Literal" && typeof node.value === "string") || (node.type === "TemplateLiteral" && node.expressions.length === 0);
}

function literalText(node) {
  return node.type === "Literal" ? node.value : node.quasis.map((q) => q.value.cooked).join("");
}

/** @type {import("eslint").Rule.RuleModule} */
const noLiteralStrings = {
  meta: {
    type: "problem",
    docs: { description: "User-facing text must come from the catalogues through useT" },
    messages: { literal: "Literal user-facing text {{text}}: add a key to src/i18n/{en,es}.json and use useT()." },
    schema: [],
  },
  create(context) {
    const report = (node, text) =>
      context.report({ node, messageId: "literal", data: { text: JSON.stringify(text.trim().slice(0, 40)) } });
    return {
      JSXText(node) {
        if (LETTER.test(node.value)) report(node, node.value);
      },
      JSXExpressionContainer(node) {
        if (node.parent.type !== "JSXElement" && node.parent.type !== "JSXFragment") return;
        const e = node.expression;
        if (isStringLiteral(e) && LETTER.test(literalText(e))) report(e, literalText(e));
      },
      JSXAttribute(node) {
        const name = typeof node.name.name === "string" ? node.name.name : "";
        if (!TEXT_ATTRIBUTES.has(name) || !node.value) return;
        const v = node.value.type === "JSXExpressionContainer" ? node.value.expression : node.value;
        if (isStringLiteral(v) && LETTER.test(literalText(v))) report(v, literalText(v));
      },
    };
  },
};

/** @type {import("eslint").Rule.RuleModule} */
const noRawFetch = {
  meta: {
    type: "problem",
    docs: { description: "Calls to the API go through the generated client in src/api/" },
    messages: {
      fetch: "Raw {{what}} outside src/api/: call the API through useApi() (the generated client).",
    },
    schema: [],
  },
  create(context) {
    const filename = context.filename.replace(/\\/g, "/");
    if (/\/src\/api\//.test(filename)) return {};
    const report = (node, what) => context.report({ node, messageId: "fetch", data: { what } });
    const globalName = (callee) => {
      if (callee.type === "Identifier") return callee.name;
      if (
        callee.type === "MemberExpression" &&
        callee.object.type === "Identifier" &&
        ["window", "globalThis", "self"].includes(callee.object.name) &&
        callee.property.type === "Identifier"
      )
        return callee.property.name;
      return null;
    };
    return {
      CallExpression(node) {
        if (globalName(node.callee) === "fetch") report(node, "fetch");
      },
      NewExpression(node) {
        const name = globalName(node.callee);
        if (name === "EventSource" || name === "XMLHttpRequest") report(node, name);
      },
    };
  },
};

const PALETTE =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black|white";
const RAW_COLOUR = new RegExp(
  [
    "#[0-9a-fA-F]{3,8}\\b",
    "\\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\\(",
    `(?:^|[\\s:"'\`])(?:bg|text|border|ring|fill|stroke|outline|from|to|via|decoration|accent|caret|shadow|divide|placeholder)-(?:${PALETTE})(?:-\\d{2,3})?(?:/\\d+)?\\b`,
    "\\b(?:bg|text|border|fill|stroke)-\\[(?:#|rgb|hsl)",
  ].join("|"),
);

/** @type {import("eslint").Rule.RuleModule} */
const noRawColours = {
  meta: {
    type: "problem",
    docs: { description: "Components use design tokens, never raw colours" },
    messages: { colour: "Raw colour {{text}}: use a token (bg-surface, text-fg, border-border, ...)." },
    schema: [],
  },
  create(context) {
    const check = (node, text) => {
      const m = RAW_COLOUR.exec(text);
      if (m) context.report({ node, messageId: "colour", data: { text: JSON.stringify(m[0].trim()) } });
    };
    return {
      Literal(node) {
        if (typeof node.value === "string") check(node, node.value);
      },
      TemplateElement(node) {
        check(node, node.value.cooked ?? "");
      },
    };
  },
};

// A class that gives an action its 44 px target at every pointer: drawn that tall (`min-h-target`, `h-target`,
// `size-target`, the `-lg` control size) or given the hit region (`hit-target`). The `-sm` and `-md` control sizes
// are 28 and 36 px with a fine pointer, so on their own they are not a target. A variant prefix (`desktop:`) counts.
const TARGET_CLASS = /(?:^|[\s:])(?:hit-target|min-h-target|h-target|size-target|(?:min-h|h|size)-control-lg)(?=\s|$)/;
const ACTION_ELEMENTS = new Set(["button", "a", "Link"]);
// Radix parts that render a button of their own (`DialogPrimitive.Close`, `TabsPrimitive.Trigger`), unless `asChild`
// hands the rendering to a child, which is checked where it is written.
const ACTION_PARTS = new Set(["Close", "Trigger"]);
// Components that hand their classes, target included, to their one child under `asChild` (`<Button asChild><Link>`):
// the child is drawn with the component's classes, so it is not checked on its own.
const TARGET_COMPONENTS = new Set(["Button"]);
// Imported class constants and class builders that always carry a target (src/ds).
const TARGET_IMPORTS = new Set(["ACTION_LINK"]);
const TARGET_BUILDERS = new Set(["buttonVariants"]);

/**
 * The class strings an expression can hold: literals, template text, the arguments of `cn(...)`, both sides of
 * a condition, and a constant defined in the same file. `unknown` is set when part of it cannot be read (a prop).
 */
function classStrings(node, context, out, seen = new Set()) {
  if (!node || seen.has(node)) return out;
  seen.add(node);
  switch (node.type) {
    case "Literal":
      if (typeof node.value === "string") out.strings.push(node.value);
      break;
    case "TemplateLiteral":
      out.strings.push(node.quasis.map((q) => q.value.cooked ?? "").join(" "));
      node.expressions.forEach((e) => classStrings(e, context, out, seen));
      break;
    case "JSXExpressionContainer":
      classStrings(node.expression, context, out, seen);
      break;
    case "CallExpression":
      if (node.callee.type === "Identifier" && TARGET_BUILDERS.has(node.callee.name)) {
        out.strings.push("hit-target");
        break;
      }
      node.arguments.forEach((a) => classStrings(a, context, out, seen));
      if (node.arguments.length === 0) out.unknown = true;
      break;
    case "ConditionalExpression":
      classStrings(node.consequent, context, out, seen);
      classStrings(node.alternate, context, out, seen);
      break;
    case "LogicalExpression":
    case "BinaryExpression":
      classStrings(node.left, context, out, seen);
      classStrings(node.right, context, out, seen);
      break;
    case "ArrayExpression":
      node.elements.forEach((e) => classStrings(e, context, out, seen));
      break;
    case "ObjectExpression":
      node.properties.forEach((p) => p.type === "Property" && classStrings(p.key.type === "Literal" ? p.key : p.value, context, out, seen));
      break;
    case "Identifier": {
      let scope = context.sourceCode.getScope(node);
      let variable;
      while (scope && !variable) {
        variable = scope.set.get(node.name);
        scope = scope.upper;
      }
      const def = variable?.defs[0];
      if (def?.type === "ImportBinding" && TARGET_IMPORTS.has(node.name)) out.strings.push("hit-target");
      else if (def?.type === "Variable" && def.node.init && def.parent?.kind === "const") classStrings(def.node.init, context, out, seen);
      else out.unknown = true;
      break;
    }
    default:
      out.unknown = true;
  }
  return out;
}

/** Whether a JSX element is the child of `<Button asChild>`, which draws it with its own classes and target. */
function insideTargetComponent(node) {
  const parent = node.parent?.parent;
  if (parent?.type !== "JSXElement") return false;
  const opening = parent.openingElement;
  return (
    opening.name.type === "JSXIdentifier" &&
    TARGET_COMPONENTS.has(opening.name.name) &&
    opening.attributes.some((a) => a.type === "JSXAttribute" && a.name.name === "asChild" && (a.value === null || a.value.expression?.value !== false))
  );
}

/** @type {import("eslint").Rule.RuleModule} */
const controlTarget = {
  meta: {
    type: "problem",
    docs: { description: "A standalone button or link has a 44 px target: hit-target, min-h-target or h-control-lg" },
    messages: {
      target:
        "<{{name}}> on its own is a control: give it a 44 px target (`hit-target`, `min-h-target`, `h-control-lg`; a `-sm` or `-md` control size also needs `hit-target`) or use Button / ActionLink. A link inside a sentence may disable this line with its reason.",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        const attrs = node.attributes;
        const part = node.name.type === "JSXMemberExpression" && ACTION_PARTS.has(node.name.property.name);
        if (part && attrs.some((a) => a.type === "JSXAttribute" && a.name.name === "asChild")) return;
        if (!part && (node.name.type !== "JSXIdentifier" || !ACTION_ELEMENTS.has(node.name.name))) return;
        if (insideTargetComponent(node)) return;
        const name = part ? `${node.name.object.name}.${node.name.property.name}` : node.name.name;
        const className = attrs.find((a) => a.type === "JSXAttribute" && a.name.name === "className");
        // Its classes come from the caller or a spread: nothing to read here.
        if (!className && attrs.some((a) => a.type === "JSXSpreadAttribute")) return;
        // A plain anchor with no href is not an action.
        if (name === "a" && !attrs.some((a) => a.type === "JSXAttribute" && a.name.name === "href")) return;
        const found = className?.value ? classStrings(className.value, context, { strings: [], unknown: false }) : { strings: [], unknown: false };
        if (TARGET_CLASS.test(found.strings.join(" "))) return;
        // Wholly from elsewhere (a prop, a variants call with no literal): the caller is checked where it is written.
        if (found.unknown && found.strings.length === 0) return;
        context.report({ node, messageId: "target", data: { name } });
      },
    };
  },
};

// A family a component may name: a family token or the parent's. Font names live only in tokens.css and fonts.css.
const ALLOWED_FAMILY = /^\s*(?:var\(--oaf-font-family-[a-z]+\)|inherit)\s*$/;
// `font-family: <value>` inside a string (an inline style or injected CSS).
const CSS_FAMILY = /font-family\s*:\s*([^;"'`}]*)/gi;
// A Tailwind arbitrary font class (`font-[Inter]`, `md:font-['IBM_Plex_Sans']`): use font-sans, font-display or font-mono.
const ARBITRARY_FONT = /(?:^|[\s:"'`!])font-\[/;

function propertyName(node) {
  if (node.computed) return node.key.type === "Literal" ? String(node.key.value) : null;
  if (node.key.type === "Identifier") return node.key.name;
  if (node.key.type === "Literal") return String(node.key.value);
  return null;
}

/** @type {import("eslint").Rule.RuleModule} */
const noRawFontFamily = {
  meta: {
    type: "problem",
    docs: { description: "Components use the font family tokens, never a font name" },
    messages: {
      family:
        "Raw font family {{text}}: use font-sans, font-display or font-mono (or var(--oaf-font-family-*)). Font names live only in src/ds/tokens.css and src/ds/fonts/fonts.css.",
      arbitrary: "Arbitrary font class {{text}}: use font-sans, font-display or font-mono.",
    },
    schema: [],
  },
  create(context) {
    const checkText = (node, text) => {
      const arbitrary = ARBITRARY_FONT.exec(text);
      if (arbitrary) context.report({ node, messageId: "arbitrary", data: { text: JSON.stringify(arbitrary[0].trim()) } });
      for (const m of text.matchAll(CSS_FAMILY)) {
        if (!ALLOWED_FAMILY.test(m[1])) context.report({ node, messageId: "family", data: { text: JSON.stringify(m[1].trim().slice(0, 40)) } });
      }
    };
    const checkValue = (v) => {
      if (isStringLiteral(v) && ALLOWED_FAMILY.test(literalText(v))) return;
      const text = isStringLiteral(v) ? literalText(v) : context.sourceCode.getText(v);
      context.report({ node: v, messageId: "family", data: { text: JSON.stringify(text.trim().slice(0, 40)) } });
    };
    return {
      // `{ fontFamily: ... }`, `{ "font-family": ... }`
      Property(node) {
        const name = propertyName(node);
        if (name === "fontFamily" || name === "font-family") checkValue(node.value);
      },
      // `el.style.fontFamily = ...`
      AssignmentExpression(node) {
        const t = node.left;
        if (t.type === "MemberExpression" && !t.computed && t.property.type === "Identifier" && t.property.name === "fontFamily") checkValue(node.right);
      },
      // `el.style.setProperty("font-family", ...)`
      CallExpression(node) {
        const c = node.callee;
        const [prop, value] = node.arguments;
        if (c.type !== "MemberExpression" || c.property.type !== "Identifier" || c.property.name !== "setProperty" || !value) return;
        if (isStringLiteral(prop) && literalText(prop) === "font-family") checkValue(value);
      },
      Literal(node) {
        if (typeof node.value === "string") checkText(node, node.value);
      },
      TemplateElement(node) {
        checkText(node, node.value.cooked ?? "");
      },
    };
  },
};

// ---------- no coloured borders (TOKENS.md "No coloured borders") ----------

/** src/index.css beside this folder; under a test runner that serves modules over http, from the repository root. */
function themeFile() {
  const url = new URL("../src/index.css", import.meta.url);
  return url.protocol === "file:" ? url : join(process.cwd(), "src/index.css");
}

// Every colour name the Tailwind theme knows (`--color-*` in src/index.css). A border, outline, ring or divider class
// is a colour class only when its value is one of these, so a test id such as `outline-meta` is never read as one.
const THEME_COLOURS = new Set(
  [...readFileSync(themeFile(), "utf8").matchAll(/^\s*--color-([a-z0-9_-]+)\s*:/gm)].map((m) => m[1]),
);
// The neutral ones a line may take: the grounds (a gap the colour of what is under it), the ink and the two line greys.
const NEUTRAL_LINE = new Set(["transparent", "page", "surface", "subtle", "surface-muted", "canvas", "inset", "fg", "fg-muted", "border", "border-strong", "diagram-link"]);
// The tokens a line drawn in CSS or an arbitrary class may read (`var(--oaf-…)`), and the focus ring's.
const NEUTRAL_VAR = /^--oaf-(?:color-(?:bg-page|bg-surface|bg-subtle|bg-canvas|bg-inset|fg|fg-muted|border|border-strong)|input-border|material-border|diagram-link-color|illustration-border|field-error-border|attention-ring-color|activity-ring-track)$/;
// Windows contrast themes: system colours, for `forced-colors:` variants.
const SYSTEM_COLOUR = /^(?:Canvas|CanvasText|LinkText|VisitedText|ActiveText|ButtonFace|ButtonText|ButtonBorder|Field|FieldText|Highlight|HighlightText|SelectedItem|SelectedItemText|Mark|MarkText|GrayText|AccentColor|AccentColorText)$/;
// The focus ring stays, and only for keyboard focus: `focus:` alone would draw it on a mouse click too.
const FOCUS_VARIANT = /^(?:(?:group|peer|has|in)-)?focus-visible$/;
// The utilities that draw a line, with every side Tailwind 4 knows (physical, logical and block/inline).
const LINE_UTILITY = /^-?(border|outline|ring-offset|ring|inset-ring|divide)(?:-(?:x|y|s|e|t|r|b|l|bs|be|is|ie))?-(.+)$/;
const SHADOW_UTILITY = /^-?(shadow|inset-shadow|drop-shadow)-(.+)$/;
// A CSS property that draws a line, in an arbitrary property class (`[border-left:…]`) or in a style object.
const LINE_PROPERTY = /^(?:-webkit-)?(?:border|outline|box-shadow|column-rule)(?:-|$)/;
// Variables that hold a length, never a colour (`--oaf-border-width`).
const LENGTH_VAR = /-(?:width|offset|size|radius|distance|spread|blur|x|y)(?:-|$)/;
// A colour written out: hex, a colour function, or a CSS colour name (the common ones; any other is caught by
// no-raw-colours' hex and function checks).
const LITERAL_COLOUR =
  /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|oklch|oklab|lab|lch|color|color-mix)\(|\b(?:red|green|blue|orange|yellow|purple|pink|teal|cyan|magenta|lime|navy|maroon|olive|aqua|fuchsia|crimson|coral|gold|indigo|violet|tomato|salmon|turquoise|black|white|gray|grey|silver)\b/i;

/** A class's variants (`hover`, `aria-[current=true]`) and its utility, split on the colons outside brackets. */
function splitVariants(token) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < token.length; i++) {
    const ch = token[i];
    if (ch === "[" || ch === "(") depth++;
    else if (ch === "]" || ch === ")") depth--;
    else if (ch === ":" && depth === 0) {
      parts.push(token.slice(start, i));
      start = i + 1;
    }
  }
  return { variants: parts, utility: token.slice(start).replace(/^!/, "") };
}

/**
 * Whether a CSS value (`var(--oaf-color-danger)`, `3px solid red`, `inset 0 0 0 1px var(--oaf-color-fg)`) carries a
 * colour that is not neutral. `focus`: the value belongs to a keyboard focus ring, which may take the focus colour.
 */
export function colouredValue(value, focus = false) {
  const text = value.replace(/_/g, " ");
  for (const m of text.matchAll(/(--[a-z0-9-]+)/g)) {
    const name = m[1];
    if (NEUTRAL_VAR.test(name) || LENGTH_VAR.test(name) || /^--oaf-shadow-/.test(name)) continue;
    if (focus && name === "--oaf-color-focus") continue;
    return true;
  }
  // The colours written out, outside variable names (`--oaf-color-red-ish` is a name, not red).
  const bare = text.replace(/--[a-z0-9-]+/g, "").replace(/\b(?:transparent|currentcolor|inherit|initial|unset|none)\b/gi, "");
  if (bare.split(/[\s,()]+/).some((w) => SYSTEM_COLOUR.test(w))) return false;
  return LITERAL_COLOUR.test(bare);
}

/** Why a class draws a coloured line, or null. Exported for the unit test. */
export function colouredLine(token) {
  const { variants, utility } = splitVariants(token);
  const focus = variants.some((v) => FOCUS_VARIANT.test(v));
  // An arbitrary property class: `[border-left:3px_solid_var(--oaf-color-danger)]`, `[box-shadow:…]`.
  const prop = /^\[([a-z-]+):(.+)\]$/.exec(utility);
  if (prop) {
    if (!LINE_PROPERTY.test(prop[1])) return null;
    return colouredValue(prop[2], focus) ? (prop[1].includes("shadow") ? "shadow" : "line") : null;
  }
  // A bar drawn by a pseudo-element (`after:bg-accent` on a 2 px `after:w-0.5`): only the ink or a ground.
  if (variants.some((v) => v === "before" || v === "after")) {
    const bg = /^bg-(.+?)(?:\/\d+)?$/.exec(utility);
    if (bg) {
      const v = bg[1];
      if (v.startsWith("[") || v.startsWith("(")) return colouredValue(v.slice(1, -1)) ? "bar" : null;
      if (THEME_COLOURS.has(v) && !NEUTRAL_LINE.has(v)) return "bar";
      return null;
    }
  }
  const sh = SHADOW_UTILITY.exec(utility);
  if (sh) {
    const value = sh[2].replace(/\/\d+$/, "");
    if (value.startsWith("[") || value.startsWith("(")) return colouredValue(value.slice(1, -1)) ? "shadow" : null;
    return THEME_COLOURS.has(value) && !NEUTRAL_LINE.has(value) ? "shadow" : null;
  }
  const m = LINE_UTILITY.exec(utility);
  if (!m) return null;
  const [, kind, raw] = m;
  const value = raw.replace(/\/\d+$/, "");
  // `border-[…]` and `border-(…)`: a colour, a variable or a length. A length or a width never carries a colour.
  if (value.startsWith("[") || value.startsWith("(")) {
    if (/^[[(](?:length|line-width|number|percentage):/.test(value)) return null;
    const inner = value.slice(1, -1).replace(/^color:/, "");
    if (SYSTEM_COLOUR.test(inner)) return null;
    return colouredValue(inner, focus && (kind === "outline" || kind === "ring")) ? "line" : null;
  }
  if (NEUTRAL_LINE.has(value)) return null;
  // A tone's edge (`danger-border`, `needs-you-border`): the theme no longer maps them, so they would draw nothing.
  if (!THEME_COLOURS.has(value) && !/-border$/.test(value)) return null;
  // The focus ring stays: the outline or ring of a focus variant, in the focus colour or the accent it derives from.
  if (focus && (kind === "outline" || kind === "ring") && (value === "accent" || value === "focus")) return null;
  return "line";
}

// The start of a line class whose colour comes from an expression: `border-${tone}`, `ring-${look}/40`.
const DYNAMIC_LINE = /(?:^|\s)(?:[\w[\]=-]+:)*!?-?(?:border|outline|ring-offset|ring|inset-ring|divide|shadow|inset-shadow|drop-shadow)(?:-(?:x|y|s|e|t|r|b|l|bs|be|is|ie))?-$/;

/** A style object's key in kebab case (`borderLeftColor` → `border-left-color`). */
const kebab = (name) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** @type {import("eslint").Rule.RuleModule} */
const noColourBorders = {
  meta: {
    type: "problem",
    docs: { description: "No border, outline, ring or side stripe in a colour: status is an icon and a word" },
    messages: {
      line: "Coloured line {{text}}: use border-border, border-border-strong or none; say the state with an icon and a word (TOKENS.md \"No coloured borders\"). Focus rings use the focus-visible variant.",
      shadow: "Coloured shadow {{text}}: no bar or ring in a tone (TOKENS.md \"No coloured borders\").",
      bar: "Coloured bar {{text}}: a pseudo-element bar or stripe takes the ink (bg-fg) or nothing (TOKENS.md \"No coloured borders\").",
      dynamic: "Line class built from an expression {{text}}: write the class out so the colour can be checked (TOKENS.md \"No coloured borders\").",
      style: "Coloured line in a style {{text}}: use a neutral line or none (TOKENS.md \"No coloured borders\").",
    },
    schema: [],
  },
  create(context) {
    const check = (node, text) => {
      for (const token of text.split(/\s+/)) {
        if (!token) continue;
        const why = colouredLine(token);
        if (why) context.report({ node, messageId: why, data: { text: JSON.stringify(token) } });
      }
    };
    /** A style value: a string, or a template whose fixed parts are checked. */
    const styleText = (node) => {
      if (node.type === "Literal" && typeof node.value === "string") return node.value;
      if (node.type === "TemplateLiteral") return node.quasis.map((q) => q.value.cooked ?? "").join(" ");
      return null;
    };
    const checkStyle = (node, property, valueNode) => {
      if (!LINE_PROPERTY.test(property)) return;
      const text = styleText(valueNode);
      if (text !== null && colouredValue(text)) context.report({ node, messageId: "style", data: { text: JSON.stringify(`${property}: ${text}`) } });
    };
    return {
      Literal(node) {
        if (typeof node.value === "string") check(node, node.value);
      },
      TemplateElement(node) {
        check(node, node.value.cooked ?? "");
      },
      TemplateLiteral(node) {
        node.quasis.slice(0, -1).forEach((q) => {
          const text = q.value.cooked ?? "";
          if (DYNAMIC_LINE.test(text)) context.report({ node: q, messageId: "dynamic", data: { text: JSON.stringify(text.trim().split(/\s+/).pop() + "${…}") } });
        });
      },
      // `style={{ borderLeft: "3px solid var(--oaf-color-danger)" }}` and any object with a line property.
      Property(node) {
        if (node.computed) return;
        const key = node.key.type === "Identifier" ? node.key.name : node.key.type === "Literal" ? String(node.key.value) : null;
        if (key) checkStyle(node, kebab(key), node.value);
      },
      // `el.style.borderColor = …`
      AssignmentExpression(node) {
        const t = node.left;
        if (t.type === "MemberExpression" && !t.computed && t.property.type === "Identifier" && t.object.type === "MemberExpression" && t.object.property.type === "Identifier" && t.object.property.name === "style") {
          checkStyle(node, kebab(t.property.name), node.right);
        }
      },
      // `el.style.setProperty("border-color", …)`
      CallExpression(node) {
        const c = node.callee;
        const [prop, value] = node.arguments;
        if (c.type !== "MemberExpression" || c.property.type !== "Identifier" || c.property.name !== "setProperty" || !value) return;
        if (prop && prop.type === "Literal" && typeof prop.value === "string") checkStyle(node, prop.value, value);
      },
    };
  },
};

/** The one file that may write `role="switch"` (the shared Switch and SwitchRow, oaf-ui#466). */
const SWITCH_FILE = "src/ds/components/switch.tsx";

/** @type {import("eslint").Rule.RuleModule} */
const noRawSwitch = {
  meta: {
    type: "problem",
    docs: { description: "A switch is the design system's Switch or SwitchRow, never a checkbox given role=switch" },
    messages: { raw: 'role="switch" outside src/ds/components/switch.tsx: use Switch or SwitchRow from "ds/components/switch".' },
    schema: [],
  },
  create(context) {
    if (context.filename.replace(/\\/g, "/").endsWith(SWITCH_FILE)) return {};
    // Whether an expression can be "switch": a literal, either branch of `a ? b : c` or `a && b` / `a || b` / `a ?? b`,
    // a cast, or a variable whose initial value can be (review 472 P3-4). `depth` stops a variable that refers to itself.
    const canBeSwitch = (expr, node, depth = 0) => {
      if (!expr || depth > 5) return false;
      if (isStringLiteral(expr)) return literalText(expr) === "switch";
      if (expr.type === "ConditionalExpression") return canBeSwitch(expr.consequent, node, depth + 1) || canBeSwitch(expr.alternate, node, depth + 1);
      if (expr.type === "LogicalExpression") return canBeSwitch(expr.left, node, depth + 1) || canBeSwitch(expr.right, node, depth + 1);
      if (expr.type === "TSAsExpression" || expr.type === "TSNonNullExpression" || expr.type === "TSSatisfiesExpression") return canBeSwitch(expr.expression, node, depth + 1);
      if (expr.type === "Identifier") {
        for (let scope = context.sourceCode.getScope(node); scope; scope = scope.upper) {
          const variable = scope.set.get(expr.name);
          if (variable) return variable.defs.some((d) => d.type === "Variable" && canBeSwitch(d.node.init, node, depth + 1));
        }
      }
      return false;
    };
    const isSwitch = (value, node) => value && (value.type === "JSXExpressionContainer" ? canBeSwitch(value.expression, node) : canBeSwitch(value, node));
    return {
      JSXAttribute(node) {
        if (node.name.type === "JSXIdentifier" && node.name.name === "role" && isSwitch(node.value, node)) context.report({ node, messageId: "raw" });
      },
      // `role: "switch"` spread into an element, or handed to createElement.
      Property(node) {
        const key = node.key.type === "Identifier" ? node.key.name : node.key.type === "Literal" ? node.key.value : null;
        if (key === "role" && canBeSwitch(node.value, node)) context.report({ node, messageId: "raw" });
      },
    };
  },
};

export default {
  meta: { name: "oaf" },
  rules: {
    "no-literal-strings": noLiteralStrings,
    "no-raw-fetch": noRawFetch,
    "no-raw-colours": noRawColours,
    "control-target": controlTarget,
    "no-raw-font-family": noRawFontFamily,
    "no-colour-borders": noColourBorders,
    "no-raw-switch": noRawSwitch,
  },
};
