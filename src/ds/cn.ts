// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * The token class names of index.css that tailwind-merge cannot guess. Without them `text-caption`
 * would read as a colour (and drop `text-fg-muted`), and `z-dialog` or `duration-fast` would not
 * override a number. Keep in step with index.css (src/ds/TOKENS.md).
 */
const SPACING = [
  ...["inline-xs", "inline-sm", "inline-md", "inline-lg"],
  ...["stack-xs", "stack-sm", "stack-md", "stack-lg", "stack-xl", "stack-2xl"],
  ...["inset-sm", "inset-md", "inset-lg", "gutter"],
  ...["control-sm", "control-md", "control-lg", "icon-sm", "icon-md", "target", "header"],
];

const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      // `field`: the field text token (Input, Textarea, Select), a size like the six roles
      text: ["caption", "ui", "body", "title", "heading", "display", "field"],
      "font-weight": ["regular"],
      radius: ["pill"],
      shadow: ["popover", "dialog", "toast"],
      spacing: SPACING,
      container: ["dialog", "sheet", "toast", "form", "content", "list", "split", "sidebar", "rail", "panel", "panel-wide", "panel-tight", "prose"],
    },
    classGroups: {
      z: [{ z: ["raised", "sticky", "header", "dropdown", "overlay", "dialog", "popover", "toast", "tooltip"] }],
      duration: [{ duration: ["fast", "normal", "slow", "enter", "exit", "swap", "draw", "cue", "illustrate", "loop", "loop-slow"] }],
    },
  },
});

/** Joins class names, letting a later Tailwind class override an earlier one. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
