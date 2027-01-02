// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";
import oaf from "./eslint-rules/oaf.js";

const LAZY_IMPORT = { name: "react", importNames: ["lazy"], message: "Use lazyRoute from src/lazyRoute.ts." };

export default tseslint.config(
  // `.vite` is Vite's dependency cache (bundled third-party code) when it lands beside the sources.
  { ignores: ["dist", "dist-csp", "coverage", "playwright-report", "test-results", ".vite", "src/api/schema.d.ts", "docs/design"] },
  {
    files: ["**/*.{ts,tsx,js}"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended, reactHooks.configs.flat.recommended],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
  {
    // The UI's own rules apply to the application source.
    files: ["src/**/*.{ts,tsx}"],
    plugins: { oaf },
    rules: {
      "oaf/no-literal-strings": "error",
      "oaf/no-raw-fetch": "error",
      "oaf/no-raw-colours": "error",
      // Font names live only in src/ds/tokens.css and src/ds/fonts/fonts.css (TOKENS.md "Display face").
      "oaf/no-raw-font-family": "error",
      // No border, outline, ring or side stripe in a colour; focus rings stay (TOKENS.md "No coloured borders").
      "oaf/no-colour-borders": "error",
      // A switch is the shared Switch or SwitchRow (src/ds/components/switch.tsx), never a screen's own (oaf-ui#466).
      "oaf/no-raw-switch": "error",
      // A lazy screen loads through `lazyRoute`, which reloads once when an upgrade removed its chunk
      // (oaf-ui#126). A bare `React.lazy` would crash an open tab on its next visit after an upgrade.
      // Every canvas renders through the design system's `Canvas`, which carries the shared React Flow options.
      "no-restricted-imports": ["error", { paths: [LAZY_IMPORT, { name: "@xyflow/react", importNames: ["ReactFlow"], message: "Render a canvas with Canvas from src/ds/canvas." }] }],
      "no-restricted-syntax": ["error", { selector: "MemberExpression[object.name='React'][property.name='lazy']", message: "Use lazyRoute from src/lazyRoute.ts." }],
    },
  },
  {
    // A standalone button or link is a control with a 44 px target (TOKENS.md "Sizes"). The design system, the shell
    // and the screens whose targets are fixed; a screen joins this list once it passes.
    files: [
      "src/ds/**/*.tsx",
      "src/shell/AppShell.tsx",
      "src/screens/m01/SignIn.tsx",
      "src/screens/m08/NodePanel.tsx",
      "src/screens/m08/TestsPanel.tsx",
      "src/screens/m09/RawTimeline.tsx",
      "src/screens/m09/RunIoRows.tsx",
      "src/screens/m09/RunView.tsx",
      "src/screens/m09/RunWorkbench.tsx",
      "src/screens/m09/WorkflowStepPanel.tsx",
      "src/screens/m15/requestWords.tsx",
      "src/screens/starters/UseStarter.tsx",
    ],
    ignores: ["src/**/*.test.tsx"],
    plugins: { oaf },
    rules: { "oaf/control-target": "error" },
  },
  {
    files: ["src/lazyRoute.ts"],
    rules: { "no-restricted-imports": "off" },
  },
  {
    // The one place that renders `<ReactFlow>`, with the shared options.
    files: ["src/ds/canvas/Canvas.tsx"],
    rules: { "no-restricted-imports": ["error", { paths: [LAZY_IMPORT] }] },
  },
  {
    // Tests and the development-only gallery show sample text; the token parser reads colour values.
    files: ["src/**/*.test.{ts,tsx}", "src/dev/**", "src/test-setup.ts"],
    rules: { "oaf/no-literal-strings": "off", "oaf/no-raw-colours": "off", "oaf/no-raw-fetch": "off", "oaf/no-colour-borders": "off" },
  },
  {
    // The canvas demo is how the editor will host the canvas; its strings go through the catalogues.
    files: ["src/dev/CanvasDemo.tsx"],
    rules: { "oaf/no-literal-strings": "error" },
  },
  {
    files: ["src/ds/contrast.ts"],
    rules: { "oaf/no-raw-colours": "off" },
  },
);
