// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What an allowed host looks like, for an agent's list (M06) and a workflow's (M08).
 *
 * The same shape the service takes (`check_allowed_host`): a full host name or an IP address. A
 * scheme, a path, a port and a wildcard are refused there, so they are refused here as they are
 * typed. Whether the host is public, or one of the installation's own, is the service's to say.
 */
const LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
const NAME = new RegExp(`^(?:${LABEL}\\.)+${LABEL}$`, "i");
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const IPV6 = /^[0-9a-f]*:[0-9a-f:]*:[0-9a-f.]*$/i;

/** `host`'s own limit, as the service holds it. */
export const HOST_MAX = 253;

export function hostValid(host: string): boolean {
  if (host.length > HOST_MAX) return false;
  if (IPV4.test(host) || IPV6.test(host)) return true;
  return NAME.test(host) && !/\.\d+$/.test(host);
}
