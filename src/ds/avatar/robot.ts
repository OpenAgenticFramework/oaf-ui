// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agent's robot** (style "Bolt"): a pure function from a seed to a little robot, so people tell
 * agents apart at a glance. The agent stores its seed (`avatar_seed`, oaf-api M06, glue
 * OpenAgenticFramework#240): its own id for every agent made before seeds existed, so no robot changed, and
 * a seed the API picked for every agent made since. Same seed, same robot, on every screen and in every
 * session; drawing it asks nothing of the network. No two live agents of a workspace share a robot as
 * drawn at 16 and 20 px (`robotKey`). It is decorative: the agent's name is always beside it.
 *
 * The algorithm is a contract, because a robot people have learned must not change under them:
 *
 * 1. `hash` = FNV-1a 32 bit over the UTF-16 code units of the seed exactly as given (`agt_` and 32 hex,
 *    `rbt_` and 16 hex, or the fake API's `agt_1`): no trimming, no case folding. A stored seed is ASCII
 *    only (`^[A-Za-z0-9_-]+$`), so oaf-api's copy of this hash gives the same number.
 * 2. A splitmix32 stream seeded with the hash gives one 32-bit word per feature, in this FIXED order:
 *    hue, head, eyes, mouth, antenna, ears, corners, brows, expression. A new feature is only ever appended
 *    (a later word), so every robot keeps the features it had (`robot.golden.test.ts`). `corners`
 *    (2026-12-29) draws its pieces under the rest, so the earlier shapes are unchanged too. `brows` and
 *    `expression` (2026-12-29) only draw from 24 px: brows are added at the end, and an expression swaps the
 *    mouth for a tilted one, an "o" or a triangle. Most robots draw neither (see 3), so most keep their face.
 * 3. Each feature is `word % options`, except: corners is 0 on the pairs in NO_CORNERS, and brows and
 *    expression take `word % 10`, one of ten slots of which 6 (brows) or 7 (expression) mean none; brows report
 *    what is drawn (`drawnBrows`: 0 where they have no room), so about 7 in 10 robots draw none. The option
 *    lists below are frozen: appending one changes every robot after it. A new look is a new style, not an
 *    edit of this one.
 * 4. Colour is by class only (`oaf-avatar__ink`, `oaf-avatar__cut`, the tile) and the hue number; the
 *    stylesheet maps them onto the `--oaf-avatar-<hue>-*` tokens, so a theme change needs no new drawing
 *    and nothing is written inline.
 * 5. Below 24 px (`small`) the mouth, ears, brows and expression are left out, the eyes grow by a quarter
 *    and the drawing is scaled by 1.1, so the face still reads at 16 px. The corner pieces stay: they
 *    change the outline, which is what still reads at 16 and 20 px.
 *
 * The drawing is on a 32 x 32 grid; the tile is the whole square. Measures behind the choices (8 hues,
 * 15,360 robots before corners, contrast in both themes): `.ux-redesign/avatars/report.md` (phase 1 of the
 * work). With corners: 167,424 combinations at full size, 20,928 small (without mouth and ears); the square,
 * tv and tall heads with two antennas draw no corners. With brows and expressions: 1,481,696 at full size,
 * 20,928 small (unchanged).
 */

/** The number of avatar hues (`--oaf-avatar-0-*` … `--oaf-avatar-7-*` in tokens.css). */
export const ROBOT_HUES = 8;

/** A size at or above this draws the full robot; below it, the simpler one. */
export const ROBOT_FULL_FROM = 24;

export interface RobotFeatures {
  hue: number;
  head: number;
  eyes: number;
  mouth: number;
  antenna: number;
  ears: number;
  /** What sits on the head's two top corners (`CORNERS`); 0 is nothing. */
  corners: number;
  /** The brows drawn (`BROWS`), from 24 px; 0 is none, also where the dealt brows have no room (`drawnBrows`). */
  brows: number;
  /** The mouth's expression (`EXPRESSIONS`); 0 keeps the mouth as it is, drawn from 24 px. */
  expression: number;
}

/** One shape of the drawing: `ink` is the robot, `cut` is drawn in the tile's colour over it. */
export type RobotShape =
  | { tag: "path"; tone: "ink" | "cut"; d: string }
  | { tag: "circle"; tone: "ink" | "cut"; cx: number; cy: number; r: number }
  | { tag: "rect"; tone: "ink" | "cut"; x: number; y: number; width: number; height: number; rx: number };

export interface Robot {
  features: RobotFeatures;
  /** In drawing order. */
  shapes: RobotShape[];
  /** Whether this is the simpler drawing for small sizes (then scaled by `ROBOT_SMALL_SCALE` around the centre). */
  small: boolean;
}

export const ROBOT_SMALL_SCALE = 1.1;

export function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function splitmix32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return (z ^ (z >>> 16)) >>> 0;
  };
}

// The option lists. FROZEN (see the module's notes): never reorder, never append.
const HEADS = [
  "M6 11h20a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V14a3 3 0 0 1 3-3z", // square
  "M11 10h10a8 8 0 0 1 8 8v2a8 8 0 0 1-8 8H11a8 8 0 0 1-8-8v-2a8 8 0 0 1 8-8z", // round
  "M4 12h24a1.5 1.5 0 0 1 1.5 1.5v12A1.5 1.5 0 0 1 28 27H4a1.5 1.5 0 0 1-1.5-1.5v-12A1.5 1.5 0 0 1 4 12z", // tv
  "M4 28v-8a12 11 0 0 1 24 0v8z", // dome
  "M10 9h12a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3V12a3 3 0 0 1 3-3z", // tall
  "M9 10h14l5 5v8l-5 5H9l-5-5v-8z", // chamfer
] as const;
/** Where each head's top edge is, for the antenna. */
const HEAD_TOP = [11, 10, 12, 9, 9, 10] as const;
const EYES = 8; // dots, squares, visor, cyclops, slits, rings, odd pair, happy
const MOUTHS = 4; // none, line, grille, smile
const ANTENNAS = 5; // none, ball, two, spike, cap
const EARS = 2; // none, side bolts
/**
 * none, round ears, pointed ears, long ears, horns, lugs, bolts, one bolt (right), one round ear (left),
 * one pointed ear (right), double spikes, one long ear (left).
 */
export const CORNERS = 12;
/** Each head's top-left corner, where its corner pieces stand (the right one mirrors at x = 32 - x). */
const HEAD_CORNER = [
  [6.4, 11.8], // square
  [7, 11.8], // round
  [6.6, 12.4], // tv
  [7.4, 12.6], // dome
  [8.4, 10.4], // tall
  [6.6, 12.4], // chamfer
] as const;
/** How big the corner pieces are around their corner. */
const PIECE_SCALE = 1.25;
/**
 * Where an antenna would touch the corner pieces, keyed `head-antenna`: the corner moves `dx` outward and `dy`
 * down and the pieces take `scale`, just enough to keep about 1 unit of air (`robot.test.ts` measures every
 * head x antenna x corners). The other pairs keep the corner and PIECE_SCALE, except NO_CORNERS.
 */
const CORNER_CLEARANCE: Readonly<Record<string, { dx: number; dy: number; scale: number }>> = {
  "0-4": { dx: 0.5, dy: 0, scale: 1.15 }, // square, cap
  "1-2": { dx: 1, dy: 0.5, scale: 0.95 }, // round, two antennas
  "1-4": { dx: 0.5, dy: 0, scale: 1.15 }, // round, cap
  "2-4": { dx: 0.5, dy: 0.5, scale: 1.15 }, // tv, cap
  "3-2": { dx: 1, dy: 0.5, scale: 1.05 }, // dome, two antennas
  "3-4": { dx: 0.5, dy: 0.5, scale: 1.15 }, // dome, cap
  "4-3": { dx: 1, dy: 0, scale: 1.25 }, // tall, spike
  "4-4": { dx: 1, dy: 2, scale: 0.95 }, // tall, cap
  "5-2": { dx: 0.5, dy: 0.5, scale: 0.95 }, // chamfer, two antennas
  "5-4": { dx: 0, dy: 0, scale: 1.05 }, // chamfer, cap
};

/**
 * Head and antenna pairs that never draw corner pieces: the square, tv and tall heads with two antennas. There
 * the antennas stand over the corners, and pieces small enough to clear them did not read at 16 px (user
 * decision 2026-12-29). Their `corners` feature is 0, so whatever tells robots apart counts them as none.
 */
const NO_CORNERS: ReadonlySet<string> = new Set(["0-2", "2-2", "4-2"]);

/** Brows: none, flat, arched, short, leaning. */
export const BROWS = 5;
/** Mouth expressions: none, tilted, surprise (a small "o"), triangle. */
export const EXPRESSIONS = 4;
/** Of the ten slots a brows or expression word picks from, how many mean none; each other slot is one option. */
const BROWS_NONE = 6;
const EXPRESSIONS_NONE = 7;
const slot = (word: number, none: number) => Math.max(0, (word % 10) - none + 1);

/** The robot's features: the whole contract between an id and its picture. */
export function robotFeatures(id: string): RobotFeatures {
  const next = splitmix32(fnv1a(id));
  const hue = next() % ROBOT_HUES;
  const head = next() % HEADS.length;
  const eyes = next() % EYES;
  const mouth = next() % MOUTHS;
  const antenna = next() % ANTENNAS;
  const ears = next() % EARS;
  const word = next(); // always taken, so the words after it stay where they are
  const corners = NO_CORNERS.has(`${head}-${antenna}`) ? 0 : word % CORNERS;
  const dealt = slot(next(), BROWS_NONE);
  const said = slot(next(), EXPRESSIONS_NONE); // always taken; a robot without a mouth has no expression
  const expression = mouth ? said : 0;
  return { hue, head, eyes, mouth, antenna, ears, corners, brows: drawnBrows(dealt, head, eyes, expression), expression };
}

const r = (n: number) => Math.round(n * 1000) / 1000;
const circle = (tone: "ink" | "cut", cx: number, cy: number, rad: number): RobotShape => ({ tag: "circle", tone, cx: r(cx), cy: r(cy), r: r(rad) });
const rect = (tone: "ink" | "cut", x: number, y: number, width: number, height: number, rx: number): RobotShape => ({
  tag: "rect",
  tone,
  x: r(x),
  y: r(y),
  width: r(width),
  height: r(height),
  rx: r(rx),
});
const path = (tone: "ink" | "cut", d: string): RobotShape => ({ tag: "path", tone, d });

function eyes(kind: number, small: boolean): RobotShape[] {
  const k = small ? 1.25 : 1;
  const y = 18;
  switch (kind) {
    case 0:
      return [circle("cut", 12, y, 2.4 * k), circle("cut", 20, y, 2.4 * k)];
    case 1:
      return [rect("cut", 12 - 2.2 * k, y - 2.2 * k, 4.4 * k, 4.4 * k, 0.6), rect("cut", 20 - 2.2 * k, y - 2.2 * k, 4.4 * k, 4.4 * k, 0.6)];
    case 2:
      return [rect("cut", 8.5, y - 2 * k, 15, 4 * k, 2 * k)];
    case 3:
      return [circle("cut", 16, y, 3.6 * k)];
    case 4:
      return [rect("cut", 9, y - k, 6, 2.2 * k, 1), rect("cut", 17, y - k, 6, 2.2 * k, 1)];
    case 5:
      return [circle("cut", 12, y, 3 * k), circle("cut", 20, y, 3 * k), circle("ink", 12, y, 1.2 * k), circle("ink", 20, y, 1.2 * k)];
    case 6:
      return [circle("cut", 11.5, y, 3.1 * k), circle("cut", 21, y, 1.7 * k)];
    default: {
      const h = r(4 * k);
      return [path("cut", `M8.5 ${y + 1.5}l3.5-${h} 3.5 ${h}zM16.5 ${y + 1.5}l3.5-${h} 3.5 ${h}z`)];
    }
  }
}

function mouth(kind: number): RobotShape[] {
  switch (kind) {
    case 0:
      return [];
    case 1:
      return [rect("cut", 12, 23.2, 8, 1.6, 0.8)];
    case 2:
      return [rect("cut", 11, 22.6, 2, 2.6, 0.4), rect("cut", 15, 22.6, 2, 2.6, 0.4), rect("cut", 19, 22.6, 2, 2.6, 0.4)];
    default:
      return [path("cut", "M11.5 22.5a4.5 3 0 0 0 9 0h-1.8a2.7 1.6 0 0 1-5.4 0z")];
  }
}

/** A brow: a bar from (x1, y1) to (x2, y2), `w` thick, bulging `bend` up in the middle. */
function bar(x1: number, y1: number, x2: number, y2: number, bend = 0, w = 1.6): RobotShape {
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2 - bend;
  const h = w / 2;
  return path("cut", `M${r(x1)} ${r(y1 - h)}Q${r(mx)} ${r(my - h)} ${r(x2)} ${r(y2 - h)}L${r(x2)} ${r(y2 + h)}Q${r(mx)} ${r(my + h)} ${r(x1)} ${r(y1 + h)}z`);
}

/** The top of each eye kind at full size, and how far each brow kind reaches above and below its line. */
const EYE_TOP = [15.6, 15.8, 16, 14.4, 17, 15, 14.9, 15.5] as const;
const BROW_UP = [0, 0.8, 1, 0.9, 1.2] as const;
const BROW_DOWN = [0, 0.8, 1.4, 0.9, 1.4] as const;
const SURPRISE = 2;
/**
 * How low each head's top edge comes over the brows' ends (x 9.6 and 22.4); the dome's arc is lower and slanted
 * there, so its value is the one that keeps BROW_AIR on every brow (`robot.test.ts` measures every case).
 */
const BROW_ROOF = [11, 10.2, 12, 10.8, 9.1, 10] as const;
/** Brows keep this much air (grid units) from the eyes and from the head's top edge. */
const BROW_AIR = 1.05;

/**
 * The brows a robot draws for the brows it was dealt: flat for arched over a surprised mouth, and 0 where they
 * have no room. `robotFeatures` reports this, so a feature never says brows the picture does not show.
 */
export function drawnBrows(kind: number, head: number, eyes: number, expression: number): number {
  const k = kind === 2 && expression === SURPRISE ? 1 : kind;
  if (!k) return 0;
  return BROW_ROOF[head] + BROW_AIR + BROW_UP[k] > EYE_TOP[eyes] - BROW_AIR - BROW_DOWN[k] ? 0 : k;
}

/**
 * The brows, above the eyes: their line is at 13.4 (or 2 below the head's top), always BROW_AIR (about 1 unit,
 * 0.75 px at 24 px) clear of the top edge and of the eyes, so they never merge with them. Where there is no such
 * room (50 of the 192 head x eyes x brows, most on the low tv head and the dome) there are no brows. A surprised
 * mouth never gets arched brows, the face closest to alarm: it gets flat ones.
 */
export function browShapes(kind: number, head: number, eyes: number, expression: number): RobotShape[] {
  const k = drawnBrows(kind, head, eyes, expression);
  if (!k) return [];
  const lo = BROW_ROOF[head] + BROW_AIR + BROW_UP[k];
  const hi = EYE_TOP[eyes] - BROW_AIR - BROW_DOWN[k];
  const y = Math.min(Math.max(13.4, HEAD_TOP[head] + 2, lo), hi);
  switch (k) {
    case 1: // flat
      return [bar(9.6, y, 14.2, y), bar(17.8, y, 22.4, y)];
    case 2: // arched
      return [bar(9.6, y + 0.6, 14.2, y + 0.6, 1.6), bar(17.8, y + 0.6, 22.4, y + 0.6, 1.6)];
    case 3: // short and thick, over the eyes' centres
      return [bar(10.8, y, 13.2, y, 0, 1.8), bar(18.8, y, 21.2, y, 0, 1.8)];
    default: // leaning, both the same way. Never inner ends lower (angry) or higher (worried).
      return [bar(9.6, y - 0.4, 14.2, y + 0.6), bar(17.8, y - 0.4, 22.4, y + 0.6)];
  }
}

/**
 * The tilt: 10 degrees about (16, 24), right end up, 0.15 down and at 90 % of the size, which keeps about 1
 * unit from the eyes and from the bottom of the low tv head (`robot.test.ts` measures every case).
 */
const TILT = (-10 * Math.PI) / 180;
const TILT_SCALE = 0.9;
const [tc, ts] = [Math.cos(TILT) * TILT_SCALE, Math.sin(TILT) * TILT_SCALE];
const turn = (x: number, y: number) => `${r(16 + (x - 16) * tc - (y - 24) * ts)} ${r(24.15 + (x - 16) * ts + (y - 24) * tc)}`;
const vec = (dx: number, dy: number) => `${r(dx * tc - dy * ts)} ${r(dx * ts + dy * tc)}`;
/** A rounded rect, tilted: four sides and four quarter circles. */
function tiltedRect(x: number, y: number, w: number, h: number, q: number): RobotShape {
  const a = (dx: number, dy: number) => `a${r(q * TILT_SCALE)} ${r(q * TILT_SCALE)} 0 0 1 ${vec(dx, dy)}`;
  return path("cut", `M${turn(x + q, y)}L${turn(x + w - q, y)}${a(q, q)}L${turn(x + w, y + h - q)}${a(-q, q)}L${turn(x + q, y + h)}${a(-q, -q)}L${turn(x, y + q)}${a(q, -q)}z`);
}

/** The mouth as drawn: as it is, or as its expression changes it. A robot without a mouth gets no expression. */
export function mouthShapes(kind: number, expression: number): RobotShape[] {
  if (!kind || !expression) return mouth(kind);
  switch (expression) {
    case 1: // tilted: the same mouth, turned
      if (kind === 1) return [tiltedRect(12, 23.2, 8, 1.6, 0.8)];
      if (kind === 2) return [tiltedRect(11, 22.6, 2, 2.6, 0.4), tiltedRect(15, 22.6, 2, 2.6, 0.4), tiltedRect(19, 22.6, 2, 2.6, 0.4)];
      return [path("cut", `M${turn(11.5, 22.5)}a${r(4.5 * TILT_SCALE)} ${r(3 * TILT_SCALE)} -10 0 0 ${vec(9, 0)}l${vec(-1.8, 0)}a${r(2.7 * TILT_SCALE)} ${r(1.6 * TILT_SCALE)} -10 0 1 ${vec(-5.4, 0)}z`)];
    case SURPRISE: // a small "o", narrower than any mouth: an "oh", not a shout
      return [path("cut", "M14.5 24.2a1.5 1.6 0 1 0 3 0a1.5 1.6 0 1 0-3 0z")];
    default: // a triangle, open and pointing down
      return [path("cut", "M12.4 22.6L19.6 22.6L16 25.8z")];
  }
}

function antenna(kind: number, top: number): RobotShape[] {
  switch (kind) {
    case 0:
      return [];
    case 1:
      return [rect("ink", 15.2, top - 5, 1.6, 5, 0), circle("ink", 16, top - 5.5, 2.2)];
    case 2:
      return [path("ink", `M10.2 ${top}l-2.6-5 1.4-.8 2.8 5.2zM21.8 ${top}l2.6-5-1.4-.8-2.8 5.2z`), circle("ink", 8.2, top - 5.5, 1.6), circle("ink", 23.8, top - 5.5, 1.6)];
    case 3:
      return [path("ink", `M16 ${top - 6.5}l3.5 6.5h-7z`)];
    default:
      return [rect("ink", 10, top - 3.2, 12, 2.2, 1.1), rect("ink", 15.2, top - 1.4, 1.6, 1.6, 0)];
  }
}

/**
 * One corner's piece, in ink. `(ax, ay)` is the corner and `s` is -1 on the left, +1 on the right. Pieces lean
 * outward 60 degrees from the horizontal, so they rise more than they spread and stay on the tile at every
 * size (`robot.test.ts` checks it).
 */
function cornerPiece(kind: number, ax: number, ay: number, s: 1 | -1, k: number): RobotShape[] {
  const out = [s * 0.5, -0.866];
  const across = [0.866, s * 0.5];
  const at = (u: number, v: number): [number, number] => [ax + k * (out[0] * u + across[0] * v), ay + k * (out[1] * u + across[1] * v)];
  const xy = (dx: number, dy: number): [number, number] => [ax + k * s * dx, ay + k * dy];
  const poly = (points: [number, number][]) => path("ink", `M${points.map(([x, y]) => `${r(x)} ${r(y)}`).join("L")}z`);
  switch (kind) {
    case 1: // a round ear
      return [circle("ink", ...at(1.6, 0), 2.5 * k)];
    case 2: // a pointed ear
      return [poly([at(-0.8, -2.9), at(4.6, 0), at(-0.8, 2.9)])];
    case 3: {
      // a long ear, straight up
      const [x0, y0] = xy(-1.4, 1);
      return [path("ink", `M${r(x0)} ${r(y0)}V${r(ay - 4.6 * k)}a${r(1.4 * k)} ${r(1.4 * k)} 0 0 ${s < 0 ? 0 : 1} ${r(2.8 * k * s)} 0V${r(y0)}z`)];
    }
    case 4: // a horn, leaning out
      return [poly([xy(-1.8, 0.8), xy(1.6, -6), xy(1.4, 0.8)])];
    case 5: // a lug
      return [rect("ink", xy(s < 0 ? 2.1 : -2.1, 0)[0], ay - 5 * k, 4.2 * k, 5.4 * k, 0.8 * k)];
    case 6: // a bolt: a ball on a stub (2.2 wide, so at least 1 px at 16 px)
      return [poly([at(0, -1.1), at(2.4, -1.1), at(2.4, 1.1), at(0, 1.1)]), circle("ink", ...at(3.2, 0), 1.9 * k)];
    default: // double spikes (10), the notch wide enough not to fill in at 16 px
      return [poly([at(-0.4, -3.2), at(3.6, -1.9), at(0.6, 0), at(3.6, 1.9), at(-0.4, 3.2)])];
  }
}

/** The corner pieces for a head and its antenna, drawn first (under the robot): they only change its outline. */
export function cornerPieces(kind: number, head: number, antenna: number): RobotShape[] {
  if (NO_CORNERS.has(`${head}-${antenna}`)) return [];
  const fit = CORNER_CLEARANCE[`${head}-${antenna}`] ?? { dx: 0, dy: 0, scale: PIECE_SCALE };
  const ax = HEAD_CORNER[head][0] - fit.dx;
  const ay = HEAD_CORNER[head][1] + fit.dy;
  const bx = 32 - ax;
  const k = fit.scale;
  switch (kind) {
    case 0:
      return [];
    case 7:
      return cornerPiece(6, bx, ay, 1, k); // one bolt, right
    case 8:
      return cornerPiece(1, ax, ay, -1, k); // one round ear, left
    case 9:
      return cornerPiece(2, bx, ay, 1, k); // one pointed ear, right
    case 11:
      return cornerPiece(3, ax, ay, -1, k); // one long ear, left
    default:
      return [...cornerPiece(kind, ax, ay, -1, k), ...cornerPiece(kind, bx, ay, 1, k)];
  }
}

const ears = (kind: number): RobotShape[] => (kind ? [rect("ink", 0.8, 16, 2.4, 6, 1), rect("ink", 28.8, 16, 2.4, 6, 1)] : []);

/** How many robot keys exist (`robotKey` answers 0..23,039). */
export const ROBOT_KEY_RANGE = ROBOT_HUES * HEADS.length * EYES * ANTENNAS * CORNERS;
/**
 * How many of them a robot can have: 20,928 (the square, tv and tall heads with two antennas have corners 0 only). A
 * literal on purpose: `robot.key.test.ts` counts it by enumerating every trait, so a trait change that moves it fails
 * there, and then oaf-api's copy of the key and its golden vectors change with it.
 */
export const ROBOT_KEYS = 20928;

/**
 * **What tells two robots apart at 16 and 20 px**: hue, head, eyes, antenna and corners, the traits the small
 * drawing has (`(((hue * 6 + head) * 8 + eyes) * 5 + antenna) * 12 + corners`). Two agents with different keys
 * never look the same at any size. This is a contract shared with oaf-api, which computes the same number to
 * keep robots unique in a workspace (glue M06 amendment, OpenAgenticFramework#240; `robot_keys.json` pins it).
 */
export function robotKey(seed: string): number {
  const f = robotFeatures(seed);
  return (((f.hue * HEADS.length + f.head) * EYES + f.eyes) * ANTENNAS + f.antenna) * CORNERS + f.corners;
}

/** The robot for `id` drawn for `size` CSS pixels (the size only picks the full or the simpler drawing). */
export function robot(id: string, size: number): Robot {
  const features = robotFeatures(id);
  const small = size < ROBOT_FULL_FROM;
  const shapes = [
    ...cornerPieces(features.corners, features.head, features.antenna),
    ...(small ? [] : ears(features.ears)),
    ...antenna(features.antenna, HEAD_TOP[features.head]),
    path("ink", HEADS[features.head]),
    ...eyes(features.eyes, small),
    ...(small ? [] : mouthShapes(features.mouth, features.expression)),
    ...(small ? [] : browShapes(features.brows, features.head, features.eyes, features.expression)),
  ];
  return { features, shapes, small };
}
