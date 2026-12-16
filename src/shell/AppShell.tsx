// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * M16: the shell — the navigation drawer (there is no top bar: the brand, the workspace switcher, the
 * main navigation, and theme, language and the account at its foot), and the step-up prompt every screen
 * relies on (design 6.14; redesign slice C2). Needs an `ApiProvider` and a signed-in
 * session; the root decides what a signed-out visitor sees.
 */
import { useQueryClient } from "@tanstack/react-query";
import { Bot, Building2, LogOut, Menu as MenuIcon, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Plus, ShieldCheck, UserRound, Workflow } from "lucide-react";
import { Suspense, useCallback, type ComponentType, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../api/errors";
import { ME_KEY, useApi, useMemberships, useMyActions, useSession, useSessionHolder, type Me } from "../api/react";
import { ENROLMENT_REQUIRED } from "../api/session";
import { Button } from "../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../ds/components/dialog";
import { Field, Form } from "../ds/components/form";
import { Input } from "../ds/components/input";
import { DOCK_QUERY, useMediaQuery } from "../ds/components/layoutShared";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from "../ds/components/menu";
import { NavDrawer } from "../ds/components/navDrawer";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ds/components/select";
import { useToast } from "../ds/components/toast";
import { ApiErrorMessage } from "../ds/patterns/ApiErrorMessage";
import { ReadErrorBoundary } from "../ds/patterns/ErrorBoundary";
import { cn } from "../ds/cn";
import { useStoredTheme, useTheme, type ThemeChoice } from "../ds/theme";
import { LANGUAGES, useT, type Language } from "../i18n";
import { lazyRoute } from "../lazyRoute";
import { AGENT_EDIT } from "../screens/m06/profile";
import { mayInvite } from "../screens/settings/mayInvite";
import { activeItem, isImmersive, navGroups } from "./nav";
import { Link, navigate, usePath } from "./router";
import { SetUpTwoFactor } from "./SetUpTwoFactor";
import "./shell.css";

export function AppShell(props: { children: ReactNode }) {
  const t = useT();
  return (
    <>
      {/* A read the shell needs failed (network, refusal): say why by message key and offer a retry. */}
      <ReadErrorBoundary>
        <Suspense fallback={<p className="p-8 text-fg-muted">{t("shell.loading")}</p>}>
          <ShellFrame>{props.children}</ShellFrame>
        </Suspense>
      </ReadErrorBoundary>
      {/* Outside the suspending frame, so a refusal while the shell loads can still ask for a code. */}
      <StepUpPrompt />
    </>
  );
}

function usePersistedPreferences(me: Me) {
  const client = useApi();
  const queryClient = useQueryClient();
  const { i18n } = useTranslation();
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
    if (i18n.language !== me.language) void i18n.changeLanguage(me.language);
  }, [i18n, me.language]);
  return {
    setLanguage: (language: Language) => {
      void i18n.changeLanguage(language);
      void store({ language });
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
  const { me } = useSession();
  const { setLanguage } = usePersistedPreferences(me);
  const immersive = isImmersive(path);
  const docked = useMediaQuery(DOCK_QUERY) && !immersive;
  const [rail, setRail] = useRail();
  const asRail = docked && rail;
  // Open for the page it was opened on: following a link (or the browser's back) closes it, with no effect
  // to keep in step with the address.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const open = openedOn === path;
  const setOpen = (next: boolean) => setOpenedOn(next ? path : null);
  const floatRef = useRef<HTMLButtonElement>(null);
  const mode = immersive ? "immersive" : docked ? (rail ? "rail" : "expanded") : "overlay";

  return (
    <div className="oaf-shell relative flex min-h-dvh bg-page text-fg" data-shell={mode}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2">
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
          returnFocus={immersive ? undefined : () => floatRef.current}
          className={docked ? "h-full" : undefined}
          header={<DrawerHead docked={docked} rail={asRail} onRailChange={setRail} onNavigate={() => setOpen(false)} />}
        >
          <DrawerBody rail={asRail} onNavigate={() => setOpen(false)} onLanguage={setLanguage} />
        </NavDrawer>
      </div>
      <main id="main" tabIndex={-1} className="oaf-shell-main min-w-0 flex-1 px-gutter pt-stack-lg pb-stack-2xl">
        {/* A page whose code is still loading keeps the shell on screen: only the page area waits
            (OpenAgenticFramework#654), where before the whole frame was replaced by "Loading…". */}
        <Suspense fallback={<p className="text-fg-muted">{t("shell.loading")}</p>}>{children}</Suspense>
      </main>
    </div>
  );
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
        <Link href="/" onClick={onNavigate} className="min-w-0 flex-1 truncate text-sm font-semibold">
          {t("app.title")}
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

function DrawerBody({ rail, onNavigate, onLanguage }: { rail: boolean; onNavigate(): void; onLanguage(language: Language): void }) {
  const t = useT();
  const path = usePath();
  const { me, tenant } = useSession();
  const actions = useMyActions();
  const groups = navGroups(tenant.is_publisher, me.is_operator, mayInvite(me.role));
  const current = activeItem(groups.flatMap((g) => g.items), path);
  const itemClass = (active: boolean) =>
    cn(
      "flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium",
      rail && "justify-center px-0",
      active ? "bg-accent-subtle text-fg" : "text-fg-muted hover:bg-surface-muted hover:text-fg",
    );

  return (
    <div className="flex min-h-full flex-col gap-4">
      <WorkspaceSwitcher rail={rail} />
      {/* The one way to create an agent from anywhere (proposal 3.1): the New agent modal (slice C4a),
          with the assistant, blank, from a template or as a copy. Under it, only where New agent is,
          New workflow (decision 27, oaf-ui#121): the same kind of modal for a workflow. On the rail the
          two would be two identical "+", so there they are one "+" with a small menu (oaf-ui#128). */}
      {actions.has(AGENT_EDIT) &&
        (rail && actions.has(WORKFLOW_EDIT) ? (
          <NewMenu className={itemClass(false)} />
        ) : (
          <div className="grid gap-1">
            <NewEntry rail={rail} className={itemClass(false)} label={t("agents.list.new")} Modal={NewAgentDialog} />
            {actions.has(WORKFLOW_EDIT) && <NewEntry rail={rail} className={itemClass(false)} label={t("workflows.list.new")} Modal={NewWorkflowDialog} />}
          </div>
        ))}
      {/* Each group under its heading; on the rail the heading is kept for screen readers and a rule shows
          where one group ends. A lone group needs no heading. */}
      <nav aria-label={t("nav.label")} className="grid gap-4">
        {groups.map((group, index) => (
          <div key={group.id} className={cn("grid gap-1", index > 0 && rail && "border-t border-border pt-4")}>
            {groups.length > 1 && <h2 className={cn("px-3 text-xs font-semibold tracking-wide text-fg-muted uppercase", rail && "sr-only")}>{t(`nav.group_${group.id}`)}</h2>}
            {/* Not labelled by the heading: "Workspace" is already the workspace switcher's label. */}
            <ul className="grid gap-1">
              {group.items.map((item) => {
                const active = item === current;
                const label = t(`nav.${item.id}`);
                return (
                  <li key={item.id}>
                    <Link href={item.path} onClick={onNavigate} aria-current={active ? "page" : undefined} data-rail-item="" className={itemClass(active)}>
                      <item.icon aria-hidden className="size-4 shrink-0" />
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
        <AccountMenu name={me.name} role={me.role} rail={rail} onNavigate={onNavigate} onLanguage={onLanguage} />
      </div>
    </div>
  );
}

/** A New … entry: a button that opens its create modal over the current page. */
function NewEntry({ rail, className, label, Modal }: { rail: boolean; className: string; label: string; Modal: ComponentType<{ onClose(): void }> }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" data-rail-item="" className={className} onClick={() => setOpen(true)}>
        <Plus aria-hidden className="size-4 shrink-0" />
        {rail ? <RailTip label={label} /> : <span>{label}</span>}
      </button>
      {open && (
        <Suspense fallback={null}>
          <Modal onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}

/**
 * The rail's one "+" (oaf-ui#128, team decision 2026-12-15): a menu with New agent and New workflow,
 * opening to the right as the account menu does. A choice opens its create modal once the menu has
 * closed and given focus back to the "+", so the modal returns focus there when it closes.
 */
function NewMenu({ className }: { className: string }) {
  const t = useT();
  const [chosen, setChosen] = useState<"agent" | "workflow" | null>(null);
  const [open, setOpen] = useState<"agent" | "workflow" | null>(null);
  const label = t("nav.new");
  const Modal = open === "agent" ? NewAgentDialog : open === "workflow" ? NewWorkflowDialog : null;
  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <button type="button" aria-label={label} data-rail-item="" className={className}>
            <Plus aria-hidden className="size-4 shrink-0" />
            <RailTip label={label} hidden />
          </button>
        </MenuTrigger>
        <MenuContent
          side="right"
          align="start"
          onCloseAutoFocus={() => {
            // Focus is back on the "+" right after this; the modal opens then and remembers it.
            if (chosen === null) return;
            const next = chosen;
            setChosen(null);
            window.setTimeout(() => setOpen(next), 0);
          }}
        >
          <MenuItem aria-haspopup="dialog" onSelect={() => setChosen("agent")}>
            <Bot aria-hidden />
            {t("agents.list.new")}
          </MenuItem>
          <MenuItem aria-haspopup="dialog" onSelect={() => setChosen("workflow")}>
            <Workflow aria-hidden />
            {t("workflows.list.new")}
          </MenuItem>
        </MenuContent>
      </Menu>
      {Modal && (
        <Suspense fallback={null}>
          <Modal onClose={() => setOpen(null)} />
        </Suspense>
      )}
    </>
  );
}

// The New agent modal has its own chunk and words, loaded when first opened (the list and Home load it too).
const NewAgentDialog = lazyRoute(() => import("../screens/m06/NewAgentDialog"));
// So has New workflow (the workflows list loads it too).
const NewWorkflowDialog = lazyRoute(() => import("../screens/m08/NewWorkflowDialog"));
/** M08's edit action; named here so the shell does not load the workflow screens' module for it. */
const WORKFLOW_EDIT = "workflow.edit";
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
          <Building2 aria-hidden className="size-4 shrink-0" />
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
                {m.state === "setting_up" ? t("shell.workspace_setting_up", { name: m.workspace_name }) : m.workspace_name}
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
        <Suspense fallback={null}>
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
function AccountMenu({ name, role, rail, onNavigate, onLanguage }: { name: string; role: string; rail: boolean; onNavigate(): void; onLanguage(language: Language): void }) {
  const t = useT();
  const session = useSessionHolder();
  const { i18n } = useTranslation();
  const { theme, setTheme } = useTheme();
  // Named by its content, "Ana Pérez, your account": the visible name first (WCAG 2.5.3), the initials hidden.
  const label = `${name}${t("shell.account_suffix")}`;
  return (
    <Menu>
      <MenuTrigger asChild>
        <button
          type="button"
          data-rail-item=""
          className={cn("flex w-full min-w-0 items-center gap-3 rounded-md px-2 py-2 text-sm font-medium text-fg hover:bg-surface-muted", rail && "justify-center px-0")}
        >
          <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-accent-subtle text-xs font-semibold">
            {initials(name)}
          </span>
          <span className={rail ? "sr-only" : "min-w-0 flex-1 truncate text-start"}>
            {name}
            <span className="sr-only">{t("shell.account_suffix")}</span>
          </span>
          {rail ? <RailTip label={label} hidden /> : <MoreHorizontal aria-hidden className="size-4 shrink-0 text-fg-muted" />}
        </button>
      </MenuTrigger>
      <MenuContent side={rail ? "right" : "top"} align="start" className="min-w-56">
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

/** Answers `auth.step_up_required` for every call (ADR 0009 point 8): ask for the code, then retry. */
function StepUpPrompt() {
  const t = useT();
  const session = useSessionHolder();
  const [pending, setPending] = useState<((code: string | null) => void) | null>(null);
  const [code, setCode] = useState("");
  const [retry, setRetry] = useState(false);

  useEffect(() => {
    session.setStepUpPrompter(
      ({ retry }) =>
        new Promise<string | null>((resolve) => {
          setCode("");
          setRetry(retry);
          setPending(() => resolve);
        }),
    );
    return () => session.setStepUpPrompter(null);
  }, [session]);

  const finish = (value: string | null) => {
    pending?.(value);
    setPending(null);
  };
  // The holder asks again after a wrong code; say so on the second ask.
  const wrongCode = {
    error: { code: "auth.second_factor_invalid", message: "", message_key: "errors.auth.second_factor_invalid", details: {}, request_id: "" },
  };

  return (
    <Dialog open={pending !== null} onOpenChange={(open) => !open && finish(null)}>
      <DialogContent>
        <DialogTitle>{t("ds.step_up.title")}</DialogTitle>
        <DialogDescription>{t("ds.step_up.body")}</DialogDescription>
        {retry && <ApiErrorMessage error={wrongCode} />}
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim()) finish(code.trim());
          }}
        >
          <Field label={t("ds.step_up.code")}>
            {(p) => <Input {...p} value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" autoFocus />}
          </Field>
          <DialogFooter>
            <Button variant="secondary" onClick={() => finish(null)}>
              {t("ds.cancel")}
            </Button>
            <Button type="submit">{t("ds.step_up.submit")}</Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
