// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** A small history router: the shell needs paths and links, not a routing library. */
import { useEffect, useRef, useSyncExternalStore, type ComponentProps, type MouseEvent } from "react";

/** The entry's place in the session history, kept in `history.state` by `navigate` and `redirect`. */
const AT = "oafAt";

/**
 * Something unsaved that the browser's Back or Forward would lose (oaf-ui#473): while it is held, a step through
 * the history is turned back and `ask` decides. `popstate` cannot be cancelled (it comes once the address has
 * changed), so the step is undone with `history.go` and done again only if the person chooses to leave.
 */
interface Hold {
  path: string;
  /** The entry's place when the step came, to undo it by the same distance; undefined when it cannot be told. */
  at: number | undefined;
  ask(leave: () => void): void;
}

let hold: Hold | null = null;
/** The path shown while a step is being undone, so nothing renders the page the person is not going to. */
let returning: string | null = null;
/** `navigate` and `redirect` fire popstate themselves: the code chose that move, so it is not held. */
let ours = false;

/** The entry's place: the Navigation API's index where there is one, else the one `navigate` wrote. */
function position(): number | undefined {
  const index = (window as { navigation?: { currentEntry?: { index: number } | null } }).navigation?.currentEntry?.index;
  if (typeof index === "number" && index >= 0) return index;
  const state: unknown = window.history.state;
  const at = state && typeof state === "object" ? (state as Record<string, unknown>)[AT] : undefined;
  return typeof at === "number" ? at : undefined;
}

// Added when the module loads, before any screen subscribes, so a held step is stopped before a screen sees it.
window.addEventListener("popstate", (event) => {
  if (ours || !hold) return;
  event.stopImmediatePropagation();
  if (returning !== null) {
    // The step back to the held page: it changes nothing on screen.
    returning = null;
    return;
  }
  const held = hold;
  const now = position();
  if (held.at !== undefined && now !== undefined && now !== held.at) {
    const delta = now - held.at;
    returning = held.path;
    window.history.go(-delta);
    held.ask(() => {
      release(held);
      window.history.go(delta);
    });
  } else {
    // The distance cannot be told (an entry another page wrote): put the held page back on top instead, and leave
    // with one step back, which is where the person was going whether it was Back or Forward.
    window.history.pushState({ [AT]: (held.at ?? 0) + 1 }, "", held.path);
    held.at = position();
    held.ask(() => {
      release(held);
      window.history.back();
    });
  }
});

function release(held: Hold): void {
  if (hold === held) hold = null;
}

function subscribe(cb: () => void): () => void {
  window.addEventListener("popstate", cb);
  return () => window.removeEventListener("popstate", cb);
}

const here = () => `${window.location.pathname}${window.location.search}${window.location.hash}`;

export function usePath(): string {
  return useSyncExternalStore(subscribe, () => (returning ?? window.location.pathname).split(/[?#]/)[0], () => "/");
}

function fire(): void {
  ours = true;
  try {
    window.dispatchEvent(new PopStateEvent("popstate"));
  } finally {
    ours = false;
  }
}

export function navigate(path: string): void {
  if (path === window.location.pathname) return;
  window.history.pushState({ [AT]: (position() ?? 0) + 1 }, "", path);
  fire();
}

/** As `navigate`, but replacing the current history entry: for a redirect the back button must skip. */
export function redirect(path: string): void {
  if (path === window.location.pathname) return;
  window.history.replaceState({ [AT]: position() ?? 0 }, "", path);
  fire();
}

/**
 * While `when` holds, the browser's Back and Forward ask before they leave this page, and a reload or a closed tab
 * gets the browser's own question (`beforeunload`; its words are the browser's). `ask` is given the way to finish the
 * step; not calling it stays. A move the code makes (`navigate`, `redirect`) is not held. One hold at a time.
 */
export function useLeaveGuard(when: boolean, ask: (leave: () => void) => void): void {
  const latest = useRef(ask);
  useEffect(() => {
    latest.current = ask;
  });
  useEffect(() => {
    if (!when) return;
    const held: Hold = { path: here(), at: position(), ask: (leave) => latest.current(leave) };
    hold = held;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Older browsers show the question only when a value is set.
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      release(held);
      if (returning !== null && hold === null) returning = null;
      window.removeEventListener("beforeunload", warn);
    };
  }, [when]);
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
