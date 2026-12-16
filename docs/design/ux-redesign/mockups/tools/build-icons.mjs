// The one line-icon set (24 grid, 1.75 stroke, round caps) -> components/icons.css.
// Usage: node tools/build-icons.mjs
// Icon paths: Lucide (https://lucide.dev), ISC license, Copyright (c) Lucide Contributors.
// In mockups an icon is <span class="oaf-icon" data-icon="check" aria-hidden="true"></span>, painted with
// currentColor through a CSS mask (no requests, no copied SVG markup). The app renders the same paths as
// inline <svg>. Add an icon here, never inline a different style in a screen.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./tokens-lib.mjs";

const p = (d) => `<path d="${d}"/>`;
const c = (cx, cy, r, fill = false) => `<circle cx="${cx}" cy="${cy}" r="${r}"${fill ? ' fill="#000"' : ""}/>`;
const r = (x, y, w, h, rx) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;

export const ICONS = {
  // actions
  plus: p("M12 5v14M5 12h14"),
  check: p("M20 6 9 17l-5-5"),
  x: p("M18 6 6 18M6 6l12 12"),
  "arrow-left": p("m12 19-7-7 7-7M19 12H5"),
  "arrow-up": p("m5 12 7-7 7 7M12 19V5"),
  "chevron-down": p("m6 9 6 6 6-6"),
  "chevron-right": p("m9 18 6-6-6-6"),
  "chevron-left": p("m15 18-6-6 6-6"),
  more: c(5, 12, 1.25, true) + c(12, 12, 1.25, true) + c(19, 12, 1.25, true),
  search: c(11, 11, 7) + p("m20 20-4-4"),
  copy: r(8, 8, 13, 13, 2) + p("M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2"),
  retry: p("M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8") + p("M3 3v5h5"),
  stop: r(6, 6, 12, 12, 1.5),
  play: p("M7 4.5v15a.5.5 0 0 0 .76.43l12-7.5a.5.5 0 0 0 0-.86l-12-7.5A.5.5 0 0 0 7 4.5Z"),
  pencil: p("M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"),
  trash: p("M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"),
  paperclip: p("m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"),
  external: p("M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"),
  eye: p("M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z") + c(12, 12, 3),
  menu: p("M4 6h16M4 12h16M4 18h16"),
  sun: c(12, 12, 4) + p("M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"),
  moon: p("M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"),
  // status
  loader: p("M21 12a9 9 0 1 1-6.22-8.56"),
  clock: c(12, 12, 9) + p("M12 7v5l3 2"),
  "clock-x": p("M21.8 13.3A9 9 0 1 0 13.3 21.8") + p("M12 7v5l3 2") + p("m17 17 5 5M22 17l-5 5"),
  hand: p("M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"),
  "circle-check": c(12, 12, 9) + p("m8.5 12 2.5 2.5 4.5-5"),
  "circle-x": c(12, 12, 9) + p("m15 9-6 6M9 9l6 6"),
  ban: c(12, 12, 9) + p("m5.6 5.6 12.8 12.8"),
  alert: p("m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z") + p("M12 9v4M12 17h.01"),
  "alert-circle": c(12, 12, 9) + p("M12 8v4M12 16h.01"),
  info: c(12, 12, 9) + p("M12 16v-4M12 8h.01"),
  dot: c(12, 12, 3.5, true),
  "dot-empty": c(12, 12, 3.5),
  lock: r(4, 11, 16, 10, 2) + p("M8 11V7a4 4 0 0 1 8 0v4"),
  "cloud-off": p("m2 2 20 20") + p("M5.78 5.78A7 7 0 0 0 9 19h8.5a4.5 4.5 0 0 0 1.31-.2M21.53 16.05A4.5 4.5 0 0 0 17.5 10h-1.79A7 7 0 0 0 9.97 5.1"),
  // objects and navigation
  agent: r(4, 8, 16, 12, 2.5) + p("M12 8V4M9 13v2M15 13v2M2 14h2M20 14h2"),
  home: p("M3 10.5 12 3l9 7.5") + p("M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"),
  runs: p("M22 12h-4l-3 9L9 3l-3 9H2"),
  conversation: p("M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"),
  connections: p("M12 22v-5M9 8V2M15 8V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"),
  settings: p("M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"),
  versions: p("M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8") + p("M3 3v5h5") + p("M12 7v5l4 2"),
  checks: p("m3 17 2 2 4-4M3 7l2 2 4-4M13 6h8M13 12h8M13 18h8"),
  trigger: p("M13 2 3 14h9l-1 8 10-12h-9Z"),
  tool: p("M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94Z"),
  assistant: p("M15 4V2M15 16v-2M8 9h2M20 9h2M17.8 11.8 19 13M17.8 6.2 19 5M3 21l9-9M12.2 6.2 11 5"),
  template: r(3, 3, 18, 7, 1.5) + r(3, 14, 9, 7, 1.5) + r(16, 14, 5, 7, 1.5),
  file: p("M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z") + p("M14 2v6h6"),
  book: p("M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"),
  user: c(12, 8, 4) + p("M4 21a8 8 0 0 1 16 0"),
  "panel-right": r(3, 3, 18, 18, 2) + p("M15 3v18"),
  "panel-left": r(3, 3, 18, 18, 2) + p("M9 3v18"),
  // v1.5: the chat drawer's wide/narrow toggle
  maximize: p("M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"),
  minimize: p("M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"),
  help: c(12, 12, 9) + p("M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"),
  "log-out": p("M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"),
  model: r(4, 4, 16, 16, 2) + r(9, 9, 6, 6, 1) + p("M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"),
  // added by the diagram round (D1): agent parts, same shapes as the workflow canvas's node icons
  code: p("m16 18 6-6-6-6M8 6l-6 6 6 6"),
  webhook: p("M18 16.98h-5.99c-1.1 0-1.95.94-2.48 1.9A4 4 0 0 1 2 17c.01-.7.2-1.4.57-2") + p("m6 17 3.13-5.78c.53-.97.1-2.18-.5-3.1a4 4 0 1 1 6.89-4.06") + p("m12 6 3.13 5.73C15.66 12.7 16.9 13 18 13a4 4 0 0 1 0 8"),
  workflow: r(3, 3, 8, 8, 2) + p("M7 11v4a2 2 0 0 0 2 2h4") + r(13, 13, 8, 8, 2),
  mail: r(2, 4, 20, 16, 2) + p("m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"),
  memory: p("M21 5c0 1.1-4 2-9 2S3 6.1 3 5s4-2 9-2 9 .9 9 2Z") + p("M3 5v14c0 1.1 4 2 9 2s9-.9 9-2V5") + p("M3 12c0 1.1 4 2 9 2s9-.9 9-2"),
  gauge: p("m12 14 4-4") + p("M3.34 19a10 10 0 1 1 17.32 0"),
  send: p("M14.54 21.69a.5.5 0 0 0 .94-.03l6.5-19a.5.5 0 0 0-.64-.64l-19 6.5a.5.5 0 0 0-.03.94l7.93 3.18a2 2 0 0 1 1.11 1.11Z") + p("m21.85 2.15-10.94 10.94"),
  "file-text": p("M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z") + p("M14 2v6h6") + p("M16 13H8M16 17H8M10 9H8"),
  list: p("M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"),
  diagram: r(2, 9, 6, 6, 1.5) + r(16, 3, 6, 6, 1.5) + r(16, 15, 6, 6, 1.5) + p("M8 12h4M12 6v12M12 6h4M12 18h4"),
  form: r(3, 4, 18, 5, 1.5) + r(3, 12, 18, 5, 1.5) + p("M3 21h9"),
  minus: p("M5 12h14"),
};

const svg = (body) =>
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='#000' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'>${body.replaceAll('"', "'")}</svg>`;
const uri = (s) => `url("data:image/svg+xml,${s.replaceAll("#", "%23").replaceAll("<", "%3C").replaceAll(">", "%3E")}")`;

const names = Object.keys(ICONS);
const css =
  `/* GENERATED by tools/build-icons.mjs — the one line-icon set. Do not edit by hand. */\n` +
  `/* Icon paths: Lucide (https://lucide.dev), ISC license, Copyright (c) Lucide Contributors. */\n` +
  `/* Usage: <span class="oaf-icon" data-icon="NAME" aria-hidden="true"></span>; .oaf-icon--md for 20px. */\n` +
  `/* Components that draw an icon themselves read --oaf-icon-NAME. */\n:root {\n` +
  names.map((n) => `  --oaf-icon-${n}: ${uri(svg(ICONS[n]))};`).join("\n") +
  "\n}\n" +
  names.map((n) => `[data-icon="${n}"] { --oaf-icon-src: var(--oaf-icon-${n}); }`).join("\n") +
  "\n";
writeFileSync(join(ROOT, "components/icons.css"), css);
console.log(`wrote components/icons.css (${Object.keys(ICONS).length} icons)`);
