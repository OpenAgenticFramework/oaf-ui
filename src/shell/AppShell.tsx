// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * M16: the shell — the navigation drawer (there is no top bar: the brand, the workspace switcher, the
 * main navigation, and theme, language and the account at its foot), and the step-up prompt every screen
 * relies on (design 6.14; redesign slice C2). Needs an `ApiProvider` and a signed-in
 * session; the root decides what a signed-out visitor sees.
 */
import { useQueryClient } from "@tanstack/react-query";
import { Building2, LoaderCircle, LogOut, Menu as MenuIcon, MoreHorizontal, PanelLeftClose, PanelLeftOpen, ShieldCheck, UserRound } from "lucide-react";
import { Suspense, useCallback, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../api/errors";
import { ME_KEY, useApi, useMemberships, useSession, useSessionHolder, type Me } from "../api/react";
import { ENROLMENT_REQUIRED } from "../api/session";
import { Button } from "../ds/components/button";
import { DOCK_QUERY, useMediaQuery } from "../ds/components/layoutShared";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from "../ds/components/menu";
import { NavDrawer } from "../ds/components/navDrawer";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ds/components/select";
import { useToast } from "../ds/components/toast";
import { ReadErrorBoundary } from "../ds/patterns/ErrorBoundary";
import { RouteFallback } from "../ds/patterns/Loading";
import { OfflineBanner } from "../ds/patterns/OfflineBanner";
import { cn } from "../ds/cn";
import { focusPageHeading } from "../ds/returnFocus";
import { useStoredTheme, useTheme, type ThemeChoice } from "../ds/theme";
import { LANGUAGES, useT, type Language } from "../i18n";
import { lazyRoute } from "../lazyRoute";
import { mayInvite } from "../screens/settings/mayInvite";
import { activeItem, isImmersive, navGroups } from "./nav";
import { lastRouteChange } from "./routeChange";
import { Link, navigate, usePath } from "./router";
import { SetUpTwoFactor } from "./SetUpTwoFactor";
import { StepUpPrompt } from "./StepUpPrompt";
import "./shell.css";

export function AppShell(props: { children: ReactNode }) {
  return (
    <>
      {/* A read the shell needs failed (network, refusal): say why by message key and offer a retry. */}
      <ReadErrorBoundary>
        <Suspense fallback={<RouteFallback />}>
          <SavedLanguage>
            <ShellFrame>{props.children}</ShellFrame>
          </SavedLanguage>
        </Suspense>
      </ReadErrorBoundary>
      {/* Outside the suspending frame, so a refusal while the shell loads can still ask for a code. */}
      <StepUpPrompt />
    </>
  );
}

/**
 * The shell's first paint is in the person's saved language (oaf-ui#13). The page starts in the language last
 * shown on this device, or the browser's; when the account's differs (a new device, a choice made elsewhere),
 * the shell waits on the loading look for that catalogue rather than painting in one language and switching to
 * the other. Only the first paint waits: a later change of language switches in place once its words are in.
 * If the catalogue cannot be fetched, the shell draws in the language it has, whole.
 */
function SavedLanguage({ children }: { children: ReactNode }) {
  const { me } = useSession();
  const { i18n } = useTranslation();
  const [settled, setSettled] = useState(() => i18n.language === me.language);
  useEffect(() => {
    if (settled) return;
    let live = true;
    i18n
      .changeLanguage(me.language)
      .catch((error: unknown) => console.error(error))
      .finally(() => {
        if (live) setSettled(true);
      });
    return () => {
      live = false;
    };
  }, [settled, i18n, me.language]);
  return settled ? children : <RouteFallback />;
}

function usePersistedPreferences(me: Me) {
  const client = useApi();
  const queryClient = useQueryClient();
  const { i18n } = useTranslation();
  const t = useT();
  const toast = useToast();
  const store = useCallback(
    async (patch: { theme?: ThemeChoice; language?: Language }) => {
      const { data } = await client.PATCH("/v1/me", { body: patch });
      if (data) queryClient.setQueryData(ME_KEY, data);
    },
    [client, queryClient],
  );
  const storeTheme = useCallback((theme: ThemeChoice) => store({ theme }), [store]);
  useStoredTheme(me.theme, storeTheme);
  useEffect(() => {
    if (i18n.language !== me.language) i18n.changeLanguage(me.language).catch((error: unknown) => console.error(error));
  }, [i18n, me.language]);
  return {
    // Saved only once its words are in: a switch that could not load them leaves the page, and the account, as
    // they were, and says so.
    setLanguage: (language: Language) => {
      i18n.changeLanguage(language).then(
        () => void store({ language }),
        () => toast({ title: t("shell.language_failed"), tone: "danger" }),
      );
    },
  };
}

/** The drawer's id: the floating button and the Menu ribbon both name it in `aria-controls`. */
const NAV_ID = "oaf-nav";
/** Where the person's expanded-or-rail choice is kept (the mockups' `oaf.shell`). */
const SHELL_KEY = "oaf.shell";

function readRail(): boolean {
  try {
    return window.localStorage.getItem(SHELL_KEY) === "rail";
  } catch {
    return false;
  }
}

/** The docked drawer's width, the person's choice: the full drawer or the 56 px rail, kept between visits. */
function useRail(): [boolean, (rail: boolean) => void] {
  const [rail, setRail] = useState(readRail);
  return [
    rail,
    (next: boolean) => {
      setRail(next);
      try {
        window.localStorage.setItem(SHELL_KEY, next ? "rail" : "expanded");
      } catch {
        // Storage refused (private mode): the choice lasts for this page only.
      }
    },
  ];
}

/**
 * The shell has no top bar: the navigation drawer is the shell (proposal v1 section 4.5, decisions 15-19;
 * COMPONENTS.md "App shell").
 *
 * - **Docked** from 1024 px on ordinary pages, full (232 px) or as the 56 px rail, the person's choice.
 * - **Overlay** below 1024 px, opened by the one floating menu button at the top left; the first row of the
 *   page starts beside it (`--oaf-shell-offset`, shell.css).
 * - **Immersive** routes (canvas and split views, `isImmersive`): no drawer at any width, only the left
 *   "Menu" ribbon, which opens the overlay drawer.
 *
 * What lived in the top bar is in the drawer: the brand at its head, the workspace switcher under it, and
 * theme, language and the account (with sign out) in the account menu at its foot.
 */
function ShellFrame({ children }: { children: ReactNode }) {
  const t = useT();
  const path = usePath();
  const refocus = useFocusHeadingOnRoute(path);
  const { me } = useSession();
  // The drawer's workspace switcher reads the memberships. Below the dock width and on immersive pages the
  // drawer is drawn only when opened, so the shell reads them here, with the person and the workspace: a
  // drawer opened offline then has them, instead of a failed first read that takes the whole shell.
  useMemberships();
  const { setLanguage } = usePersistedPreferences(me);
  const immersive = isImmersive(path);
  const docked = useMediaQuery(DOCK_QUERY) && !immersive;
  const [rail, setRail] = useRail();
  const asRail = docked && rail;
  // Open for the page it was opened on: following a link (or the browser's back) closes it, with no effect
  // to keep in step with the address.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const open = openedOn === path;
  const floatRef = useRef<HTMLButtonElement>(null);
  // The address the drawer was opened on: when it has closed on another (a link, the browser's Back or Forward),
  // the new page has the focus, not the button that opened the drawer.
  const openedAt = useRef(path);
  const setOpen = (next: boolean) => {
    if (next) openedAt.current = window.location.pathname;
    setOpenedOn(next ? path : null);
  };
  const mode = immersive ? "immersive" : docked ? (rail ? "rail" : "expanded") : "overlay";

  return (
    <div className="oaf-shell relative flex min-h-dvh text-fg" data-shell={mode}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:inline-flex focus:min-h-target focus:items-center focus:top-stack-sm focus:left-inline-sm focus:z-50 focus:rounded-md focus:bg-surface focus:px-inline-md focus:py-inset-sm">
        {t("shell.skip_to_content")}
      </a>
      {mode === "overlay" && (
        <div className="oaf-shell-float">
          <Button
            ref={floatRef}
            variant="secondary"
            size="icon"
            aria-label={t("nav.open_menu")}
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-controls={NAV_ID}
            onClick={() => setOpen(true)}
          >
            <MenuIcon aria-hidden />
          </Button>
        </div>
      )}
      <div className={docked ? "sticky top-0 h-dvh shrink-0" : undefined} {...railTipHandlers(asRail)}>
        <NavDrawer
          id={NAV_ID}
          label={t("nav.drawer")}
          immersive={immersive}
          open={open}
          onOpenChange={setOpen}
          labels={{ close: t("nav.close_menu") }}
          ribbon={immersive ? { label: t("nav.menu") } : undefined}
          returnFocus={() => {
            if (openedAt.current !== window.location.pathname) {
              // The drawer's focus trap may have kept the focus off the heading while it was still open: give it
              // again. While the new page has no heading yet, the route's own wait does it when it comes.
              refocus();
              return false;
            }
            return immersive ? undefined : floatRef.current;
          }}
          className={docked ? "h-full" : undefined}
          header={<DrawerHead docked={docked} rail={asRail} onRailChange={setRail} onNavigate={() => setOpen(false)} />}
        >
          <DrawerBody rail={asRail} refocus={refocus} onNavigate={() => setOpen(false)} onLanguage={setLanguage} />
        </NavDrawer>
      </div>
      <main id="main" tabIndex={-1} className="oaf-shell-main relative min-w-0 flex-1 px-gutter pt-stack-lg pb-stack-2xl">
        {/* The one offline notice of the app (feedback states, offline A), mounted always: it draws nothing
            while all is well (an empty live region with no status role, so a page's own status stays the
            only one; shell.css treats the page after it as the first row). Back online is a success toast. */}
        <OfflineBanner backOnline="toast" />
        {/* A page whose code is still loading keeps the shell on screen: only the page area waits
            (OpenAgenticFramework#654): nothing for 300 ms, then the activity bar on its top edge. A page
            whose first read fails says so here too, with Try again: the drawer and the offline notice stay,
            so the person can go elsewhere, and going elsewhere leaves the error behind. */}
        <ReadErrorBoundary resetKey={path} inPage>
          <Suspense fallback={<RouteFallback />}>{children}</Suspense>
        </ReadErrorBoundary>
      </main>
    </div>
  );
}

/** How long a page that loads its code or its first read may take to draw its heading before the focus settles on the page area. */
const HEADING_WAIT_MS = 5_000;

/**
 * After a route change the focus goes to the new page's h1, so a keyboard user starts the page from its top and a
 * screen reader announces its title (oaf-ui#95, WCAG 2.4.3). Answers a function that gives the heading the focus
 * again, for a drawer or menu that closes after the route changed and whose focus trap held it off meanwhile.
 *
 * - **The new page's heading, not the old one's.** The address changes before the page does: a lazy page keeps the
 *   previous one on screen while its code loads, and on a history traversal React keeps showing the old page until
 *   the new one is ready. The headings on screen when the address changed (`routeChange.ts`, taken before React draws
 *   anything) are skipped, and the shell watches the page area until another
 *   visible one is drawn. A route that keeps its heading (the sections of one page, `SectionLinks`) is one page: the
 *   focus stays on the link the person used.
 * - **Not on the first load**, which keeps the browser's own start with the skip link as the first stop: a route
 *   change counts when the browser traversed history, or the person has used the page (a redirect a page makes
 *   as it opens does not).
 * - **The person and the page win.** Any Tab, key or click, a focus that goes anywhere else (the page's own error
 *   notice, an autofocused field) ends the wait and is left where it is. Without a heading after `HEADING_WAIT_MS`
 *   the page area takes the focus, so it is not lost to the body.
 */
function useFocusHeadingOnRoute(path: string): () => void {
  const previous = useRef(path);
  const landed = useRef<HTMLElement | null>(null);
  const used = useRef(false);
  useEffect(() => {
    const use = () => void (used.current = true);
    window.addEventListener("pointerdown", use, true);
    window.addEventListener("keydown", use, true);
    return () => {
      window.removeEventListener("pointerdown", use, true);
      window.removeEventListener("keydown", use, true);
    };
  }, []);
  useEffect(() => {
    if (previous.current === path) return;
    previous.current = path;
    landed.current = null;
    const { headings, focused: start, trusted } = lastRouteChange();
    const main = document.getElementById("main");
    if (!main || !(trusted || used.current)) return;
    // The overlay drawer and the account menu close moving the focus inside themselves: not a choice of the person's.
    const inDrawer = (node: EventTarget | null) => node instanceof Element && node.closest(`#${NAV_ID}, [role="menu"]`) !== null;
    const claimed = () => {
      const at = document.activeElement;
      return at !== start && at !== null && at !== document.body && at !== main && main.contains(at);
    };
    const stop = () => {
      observer.disconnect();
      window.clearTimeout(timer);
      for (const type of ["pointerdown", "keydown"]) window.removeEventListener(type, stop, true);
      document.removeEventListener("focusin", taken);
    };
    const taken = (e: Event) => {
      if (!inDrawer(e.target)) stop();
    };
    // The page being left keeps its heading and the focus was on something that is gone (a section's control, after
    // Back or Forward between the sections of one page): a focus on the body would restart the person from the top
    // of the document, so it goes to what names where they are, the section link that is current, else the heading.
    const startedOnSomething = start !== null && start !== document.body && start !== main;
    const lost = () => document.activeElement === null || document.activeElement === document.body || document.activeElement === main;
    const keptHeading = () => ([...headings].find((h) => h.isConnected && (h.checkVisibility?.() ?? true)) as HTMLElement | undefined) ?? null;
    const settleInPage = (): boolean => {
      const heading = keptHeading();
      if (!heading || !startedOnSomething || !lost()) return false;
      const target = main.querySelector<HTMLElement>('[aria-current="page"]') ?? heading;
      if (!target.hasAttribute("tabindex") && target === heading) target.setAttribute("tabindex", "-1");
      target.focus({ preventScroll: trusted });
      if (document.activeElement !== target) return false;
      landed.current = target;
      return true;
    };
    const settle = () => {
      if (claimed()) return stop();
      const heading = focusPageHeading({ skip: headings, preventScroll: trusted });
      if (heading) {
        landed.current = heading;
        return stop();
      }
      if (settleInPage()) stop();
    };
    const observer = new MutationObserver(settle);
    const timer = window.setTimeout(() => {
      stop();
      // A heading the page still shows, the same one as before: the route is one page (its sections), and the
      // person's focus is where they left it. No heading at all: the page area, so the focus is not lost.
      if (!keptHeading()) main.focus();
    }, HEADING_WAIT_MS);
    observer.observe(main, { childList: true, subtree: true });
    for (const type of ["pointerdown", "keydown"]) window.addEventListener(type, stop, true);
    document.addEventListener("focusin", taken);
    settle();
    return stop;
  }, [path]);
  return () => {
    const heading = landed.current?.isConnected ? landed.current : focusPageHeading({ skip: lastRouteChange().headings, preventScroll: lastRouteChange().trusted });
    if (!heading) return;
    landed.current = heading;
    heading.focus({ preventScroll: lastRouteChange().trusted });
  };
}

/**
 * The rail's tooltips, in CSS (shell.css `.oaf-rail-tip`) rather than a tooltip component, which the
 * first load has no room for. A tip is `position: fixed` so the drawer's scrolling body does not clip
 * it; this keeps its line in step with the control under the pointer or the focus, and Esc hides the
 * tips until the pointer or the focus moves (WCAG 1.4.13).
 */
function railTipHandlers(enabled: boolean) {
  if (!enabled) return {};
  const place = (target: EventTarget, root: HTMLElement) => {
    const item = target instanceof Element ? target.closest<HTMLElement>("[data-rail-item]") : null;
    if (!item) return;
    const box = item.getBoundingClientRect();
    item.style.setProperty("--oaf-rail-tip-y", `${box.top + box.height / 2}px`);
    delete root.dataset.tips;
  };
  return {
    onPointerOver: (e: PointerEvent<HTMLElement>) => place(e.target, e.currentTarget),
    onFocus: (e: FocusEvent<HTMLElement>) => place(e.target, e.currentTarget),
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.key === "Escape") e.currentTarget.dataset.tips = "hidden";
    },
  };
}

/** A rail control's visible tip: its label, or (`hidden`) a repeat of a name set with `aria-label`. */
function RailTip({ label, hidden = false }: { label: string; hidden?: boolean }) {
  return (
    <span className="oaf-rail-tip" aria-hidden={hidden || undefined}>
      {label}
    </span>
  );
}

function DrawerHead({ docked, rail, onRailChange, onNavigate }: { docked: boolean; rail: boolean; onRailChange(rail: boolean): void; onNavigate(): void }) {
  const t = useT();
  const toggle = rail ? t("nav.expand") : t("nav.collapse");
  return (
    <div className={cn("flex min-w-0 flex-1 items-center gap-2", rail && "justify-center")}>
      {!rail && (
        <Link href="/" onClick={onNavigate} className="flex min-h-target min-w-0 flex-1 items-center text-ui font-semibold">
          <span className="truncate">{t("app.title")}</span>
        </Link>
      )}
      {docked && (
        <Button variant="ghost" size="icon" data-rail-item="" aria-label={toggle} aria-expanded={!rail} aria-controls={NAV_ID} onClick={() => onRailChange(!rail)}>
          {rail ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
          {rail && <RailTip label={toggle} hidden />}
        </Button>
      )}
    </div>
  );
}

function DrawerBody({ rail, refocus, onNavigate, onLanguage }: { rail: boolean; refocus(): void; onNavigate(): void; onLanguage(language: Language): void }) {
  const t = useT();
  const path = usePath();
  const { me, tenant } = useSession();
  const groups = navGroups(tenant.is_publisher, me.is_operator, mayInvite(me.role));
  const current = activeItem(groups.flatMap((g) => g.items), path);
  const itemClass = (active: boolean) =>
    cn(
      // A stacked row is drawn at the 44 px target (TOKENS.md "Sizes").
      "flex min-h-target w-full items-center gap-inline-md rounded-md px-inline-md py-inset-sm text-ui font-medium",
      rail && "justify-center px-0",
      active ? "bg-selected text-accent" : "text-fg-muted hover:bg-surface-hover hover:text-fg",
    );

  return (
    <div className="flex min-h-full flex-col gap-stack-md">
      <WorkspaceSwitcher rail={rail} />
      {/* Each group under its heading; on the rail the heading is kept for screen readers and a rule shows
          where one group ends. A lone group needs no heading. */}
      <nav aria-label={t("nav.label")} className="grid gap-stack-md">
        {groups.map((group, index) => (
          <div key={group.id} className={cn("grid gap-1", index > 0 && rail && "border-t border-border pt-4")}>
            {groups.length > 1 && <h2 className={cn("px-inline-md text-caption font-semibold tracking-wide text-fg-muted uppercase", rail && "sr-only")}>{t(`nav.group_${group.id}`)}</h2>}
            {/* Not labelled by the heading: "Workspace" is already the workspace switcher's label. */}
            <ul className="grid gap-1">
              {group.items.map((item) => {
                const active = item === current;
                const label = t(`nav.${item.id}`);
                return (
                  <li key={item.id}>
                    <Link href={item.path} onClick={onNavigate} aria-current={active ? "page" : undefined} data-rail-item="" className={itemClass(active)}>
                      <item.icon aria-hidden className="size-icon-sm shrink-0" />
                      {rail ? <RailTip label={label} /> : <span>{label}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="mt-auto border-t border-border pt-2">
        <AccountMenu name={me.name} role={me.role} rail={rail} refocus={refocus} onNavigate={onNavigate} onLanguage={onLanguage} />
      </div>
    </div>
  );
}

// Creating a workspace is rare, so its dialog and words load when first asked for.
const CreateWorkspaceDialog = lazyRoute(() => import("./CreateWorkspaceDialog"));
/** The switcher's last entry, which opens the dialog rather than naming a membership. */
const CREATE_WORKSPACE = "__create_workspace__";

function WorkspaceSwitcher({ rail }: { rail: boolean }) {
  const t = useT();
  const memberships = useMemberships();
  const { me, switchTenant } = useSession();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const current = memberships.find((m) => m.membership_id === me.membership_id);
  const trigger = (
    <SelectTrigger aria-label={t("shell.workspace")} data-rail-item={rail ? "" : undefined} className={rail ? "justify-center px-0 [&>svg:last-child]:hidden" : undefined}>
      {rail ? (
        <>
          <Building2 aria-hidden className="size-icon-sm shrink-0" />
          <span className="sr-only">
            <SelectValue />
          </span>
          <RailTip label={current?.workspace_name ?? t("shell.workspace")} hidden />
        </>
      ) : (
        <SelectValue />
      )}
    </SelectTrigger>
  );
  return (
    <div className="min-w-0">
      <Select
        value={me.membership_id}
        onValueChange={(id) => {
          if (id === CREATE_WORKSPACE) return setCreating(true);
          void switchTenant(id).catch((thrown: unknown) =>
            toast({
              title: t("shell.switch_failed"),
              tone: "danger",
              // The other workspace requires two-factor. This one goes on working, so the person is
              // told what to do and where, and is not moved.
              body: asErrorBody(thrown).error.code === ENROLMENT_REQUIRED && <SetUpTwoFactor />,
            }),
          );
        }}
      >
        {trigger}
        <SelectContent>
          {memberships
            .filter((m) => m.state === "active" || m.state === "setting_up")
            .map((m) => (
              <SelectItem key={m.membership_id} value={m.membership_id} disabled={m.state === "setting_up"}>
                {m.state === "setting_up" ? (
                  // Still being set up: the activity spinner beside the words (feedback states, F-073).
                  <span className="inline-flex items-center gap-inline-xs">
                    <LoaderCircle aria-hidden data-setting-up="" className="size-icon-sm shrink-0 fb-spin text-activity" />
                    {t("shell.workspace_setting_up", { name: m.workspace_name })}
                  </span>
                ) : (
                  m.workspace_name
                )}
              </SelectItem>
            ))}
          {me.may_create_workspace && (
            <SelectItem value={CREATE_WORKSPACE} className="mt-1 border-t border-border">
              {t("shell.create_workspace")}
            </SelectItem>
          )}
        </SelectContent>
      </Select>
      {current?.state === "setting_up" && <span className="sr-only">{t("shell.workspace_setting_up_notice")}</span>}
      {creating && (
        <Suspense fallback={<RouteFallback />}>
          <CreateWorkspaceDialog onClose={() => setCreating(false)} />
        </Suspense>
      )}
    </div>
  );
}

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? "?").slice(0, 2)).toUpperCase();
}

/**
 * The drawer's foot: the person, and what the top bar's three menus held. Account, theme (light, dark,
 * follow the system), language, sign out and sign out everywhere, in one menu that opens upward (to the
 * right on the rail).
 */
function AccountMenu({ name, role, rail, refocus, onNavigate, onLanguage }: { name: string; role: string; rail: boolean; refocus(): void; onNavigate(): void; onLanguage(language: Language): void }) {
  const t = useT();
  const session = useSessionHolder();
  const { i18n } = useTranslation();
  const { theme, setTheme } = useTheme();
  // Named by its content, "Ana Pérez, your account": the visible name first (WCAG 2.5.3), the initials hidden.
  const label = `${name}${t("shell.account_suffix")}`;
  // The menu's trigger outlives a route change (the docked drawer stays), and Radix gives it the focus back as the
  // menu closes: after Account or Your role that would undo the move to the new page's heading.
  const openedAt = useRef(window.location.pathname);
  return (
    <Menu onOpenChange={(open) => open && (openedAt.current = window.location.pathname)}>
      <MenuTrigger asChild>
        <button
          type="button"
          data-rail-item=""
          className={cn("flex min-h-target w-full min-w-0 items-center gap-inline-md rounded-md px-inline-sm py-inset-sm text-ui font-medium text-fg hover:bg-surface-hover", rail && "justify-center px-0")}
        >
          <span aria-hidden className="grid size-(--oaf-shell-avatar-size) shrink-0 place-items-center rounded-full bg-subtle text-caption font-semibold">
            {initials(name)}
          </span>
          <span className={rail ? "sr-only" : "min-w-0 flex-1 truncate text-start"}>
            {name}
            <span className="sr-only">{t("shell.account_suffix")}</span>
          </span>
          {rail ? <RailTip label={label} hidden /> : <MoreHorizontal aria-hidden className="size-icon-sm shrink-0 text-fg-muted" />}
        </button>
      </MenuTrigger>
      <MenuContent
        side={rail ? "right" : "top"}
        align="start"
        className="min-w-56"
        onCloseAutoFocus={(e) => {
          if (openedAt.current === window.location.pathname) return;
          // The menu's own focus trap may have kept the focus off the heading while it was open: give it again.
          e.preventDefault();
          refocus();
        }}
      >
        <MenuLabel>{name}</MenuLabel>
        {/* The account screen (oaf-ui#5) is reached from here; nothing else links to it. */}
        <MenuItem
          onSelect={() => {
            onNavigate();
            navigate("/account");
          }}
        >
          <UserRound aria-hidden />
          {t("auth.account.title")}
        </MenuItem>
        {/* What this person may do here, so a missing button has an answer (oaf-ui#112). */}
        <MenuItem
          onSelect={() => {
            onNavigate();
            navigate("/account/role");
          }}
        >
          <ShieldCheck aria-hidden />
          {t("shell.your_role", { role: t(`settings.people.role_${role}`) })}
        </MenuItem>
        <MenuSeparator />
        <MenuLabel>{t("shell.theme")}</MenuLabel>
        <MenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as ThemeChoice)}>
          <MenuRadioItem value="light">{t("shell.theme_light")}</MenuRadioItem>
          <MenuRadioItem value="dark">{t("shell.theme_dark")}</MenuRadioItem>
          <MenuRadioItem value="system">{t("shell.theme_system")}</MenuRadioItem>
        </MenuRadioGroup>
        <MenuSeparator />
        <MenuLabel>{t("shell.language")}</MenuLabel>
        <MenuRadioGroup value={i18n.language} onValueChange={(v) => onLanguage(v as Language)}>
          {LANGUAGES.map((lang) => (
            <MenuRadioItem key={lang} value={lang} lang={lang}>
              {t(`shell.language_${lang}`)}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
        <MenuSeparator />
        <MenuItem onSelect={() => void session.logout()}>
          <LogOut aria-hidden />
          {t("shell.logout")}
        </MenuItem>
        <MenuItem onSelect={() => void session.logout({ everywhere: true })}>
          <LogOut aria-hidden />
          {t("shell.logout_everywhere")}
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
