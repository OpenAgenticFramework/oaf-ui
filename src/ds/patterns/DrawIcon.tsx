// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import type { LucideIcon, LucideProps } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { cn } from "../cn";

/** The SVG shapes whose stroke `fb-draw` draws in. */
const DRAWN = "path, line, polyline, polygon, circle, ellipse, rect";

export type DrawIconProps = Omit<LucideProps, "ref"> & {
  /** The lucide icon to draw: a success check, an error X, an empty state's picture. */
  icon: LucideIcon;
  /** Draw it now. False shows it finished (the static look); default true. */
  play?: boolean;
  /** The slower 640 ms draw for an empty state's picture (`fb-draw-illustrate`), not the 200 ms mark. */
  illustrate?: boolean;
};

/**
 * **An icon whose strokes draw in once** (d-outcome success/error B, d-state empty A): `fb-draw` animates
 * `stroke-dashoffset` from 1 to 0, so every stroke needs `pathLength="1"`; lucide gives no way to pass
 * that to an icon's own shapes, so this sets it on them before the first paint.
 *
 * Under reduced motion `fb-draw` does nothing and the icon is whole from the start: the finished icon is
 * the static cue. Decoration only (`aria-hidden` by default): the word next to it says what happened.
 */
export function DrawIcon({ icon: Icon, play = true, illustrate, className, ...rest }: DrawIconProps) {
  const svg = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    svg.current?.querySelectorAll(DRAWN).forEach((shape) => shape.setAttribute("pathLength", "1"));
  });
  return (
    <Icon
      aria-hidden
      data-draw-icon=""
      {...rest}
      ref={svg}
      className={cn(play && "fb-draw", play && illustrate && "fb-draw-illustrate", className)}
    />
  );
}
