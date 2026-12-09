// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians
import { useMemo, type ReactElement } from "react";
import { encode } from "uqr";

/**
 * The `otpauth://` URI as a QR code, drawn as SVG squares.
 *
 * Drawn here from the encoded matrix rather than inserted as markup or an image URL, so nothing
 * new is needed from the content security policy. Black on white whatever the theme (the `qr` tokens), with the
 * four-module quiet border scanners expect: a QR code in dark-mode colours does not scan.
 */
export default function QrCode({ value, label }: { value: string; label: string }): ReactElement | null {
  const qr = useMemo(() => encode(value, { border: 4 }), [value]);
  const path = useMemo(() => {
    const parts: string[] = [];
    qr.data.forEach((row, y) =>
      row.forEach((on, x) => {
        if (on) parts.push(`M${x} ${y}h1v1h-1z`);
      }),
    );
    return parts.join("");
  }, [qr]);
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${qr.size} ${qr.size}`}
      shapeRendering="crispEdges"
      className="h-48 w-48 rounded-md"
    >
      <rect width={qr.size} height={qr.size} className="fill-qr-light" />
      <path d={path} className="fill-qr-dark" />
    </svg>
  );
}
