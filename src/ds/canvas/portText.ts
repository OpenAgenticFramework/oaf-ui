// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import type { Translate } from "../../i18n";
import { portLabel } from "./nodeKinds";

/** A port's translated name: `main`, `true`, `case 2`, `input 3`… */
export function portText(t: Translate, port: string): string {
  const { key, vars } = portLabel(port);
  return t(key, vars);
}
