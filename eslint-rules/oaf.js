// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The UI's own lint rules (ADR 0007 points 2 and 5, ADR 0011):
 *   oaf/no-literal-strings  every user-facing string goes through useT
 *   oaf/no-raw-fetch        nothing outside src/api/ calls fetch (or EventSource, XMLHttpRequest)
 *   oaf/no-raw-colours      components use tokens, never a colour value or a palette class
 *   oaf/control-target      a standalone button or link has a 44 px target (TOKENS.md "Sizes")
 *   oaf/no-raw-font-family  components use the family tokens, never a font name (TOKENS.md "Display face")
 */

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
    messages: { colour: "Raw colour {{text}}: use a token (bg-surface, text-fg, border-status-failed, ...)." },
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

export default {
  meta: { name: "oaf" },
  rules: {
    "no-literal-strings": noLiteralStrings,
    "no-raw-fetch": noRawFetch,
    "no-raw-colours": noRawColours,
    "control-target": controlTarget,
    "no-raw-font-family": noRawFontFamily,
  },
};
