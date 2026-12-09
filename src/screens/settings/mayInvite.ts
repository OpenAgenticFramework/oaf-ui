// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Admins and owners may invite people (oaf-ui#28); the service decides the same way. Kept apart from
 * the People screen so the settings page can ask without loading that screen.
 */
export function mayInvite(role: string): boolean {
  return role === "admin" || role === "owner";
}
