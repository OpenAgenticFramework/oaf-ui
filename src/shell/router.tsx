// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** A small history router: the shell needs paths and links, not a routing library. */
import { useSyncExternalStore, type ComponentProps, type MouseEvent } from "react";

function subscribe(cb: () => void): () => void {
  window.addEventListener("popstate", cb);
  return () => window.removeEventListener("popstate", cb);
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname, () => "/");
}

export function navigate(path: string): void {
  if (path === window.location.pathname) return;
  window.history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/** As `navigate`, but replacing the current history entry: for a redirect the back button must skip. */
export function redirect(path: string): void {
  if (path === window.location.pathname) return;
  window.history.replaceState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/**
 * Leaves this origin for an address that is not ours to route — an identity provider's authorize
 * page, which `login/start` answers with.
 *
 * A function of its own rather than `window.location.assign` at the call site because jsdom refuses
 * both to navigate and to let a test redefine `assign`: this seam is what makes "the person is sent
 * to the address the service answered with, and to nothing else" assertable at all.
 */
export function leaveOrigin(url: string): void {
  window.location.assign(url);
}

/** An `<a>` that navigates in place; modified clicks (new tab, etc.) keep the browser's behaviour. */
export function Link({ href, onClick, ...props }: ComponentProps<"a"> & { href: string }) {
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(href);
  };
  return <a href={href} onClick={handle} {...props} />;
}
