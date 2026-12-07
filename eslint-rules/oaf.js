// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The UI's own lint rules (ADR 0007 points 2 and 5, ADR 0011):
 *   oaf/no-literal-strings  every user-facing string goes through useT
 *   oaf/no-raw-fetch        nothing outside src/api/ calls fetch (or EventSource, XMLHttpRequest)
 *   oaf/no-raw-colours      components use tokens, never a colour value or a palette class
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

export default {
  meta: { name: "oaf" },
  rules: {
    "no-literal-strings": noLiteralStrings,
    "no-raw-fetch": noRawFetch,
    "no-raw-colours": noRawColours,
  },
};
