// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * M16: the shell — layout, top bar (workspace switcher), main navigation, theme and language switches,
 * and the step-up prompt every screen relies on (design 6.14). Needs an `ApiProvider` and a signed-in
 * session; the root decides what a signed-out visitor sees.
 */
import { useQueryClient } from "@tanstack/react-query";
import { Check, Languages, LogOut, Menu as MenuIcon, Monitor, Moon, Sun, ShieldCheck, UserRound } from "lucide-react";
import { Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../api/errors";
import { ME_KEY, useApi, useMemberships, useSession, useSessionHolder, type Me } from "../api/react";
import { ENROLMENT_REQUIRED } from "../api/session";
import { Button } from "../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../ds/components/dialog";
import { Field, Form } from "../ds/components/form";
import { Input } from "../ds/components/input";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from "../ds/components/menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ds/components/select";
import { useToast } from "../ds/components/toast";
import { ApiErrorMessage } from "../ds/patterns/ApiErrorMessage";
import { ReadErrorBoundary } from "../ds/patterns/ErrorBoundary";
import { cn } from "../ds/cn";
import { useStoredTheme, useTheme, type ThemeChoice } from "../ds/theme";
import { LANGUAGES, useT, type Language } from "../i18n";
import { lazyRoute } from "../lazyRoute";
import { mayInvite } from "../screens/settings/mayInvite";
import { activeItem, navGroups } from "./nav";
import { Link, navigate, usePath } from "./router";
import { SetUpTwoFactor } from "./SetUpTwoFactor";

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

function ShellFrame({ children }: { children: ReactNode }) {
  const t = useT();
  const path = usePath();
  const { me, tenant } = useSession();
  const [navOpen, setNavOpen] = useState(false);
  const groups = navGroups(tenant.is_publisher, me.is_operator, mayInvite(me.role));
  const current = activeItem(groups.flatMap((g) => g.items), path);
  const { setLanguage } = usePersistedPreferences(me);

  // `rail`: the side menu below 1280px is a column of icons (OpenAgenticFramework#654), so the
  // builder's panels keep the width; each label stays the link's accessible name and its tooltip.
  // Each group under its heading; on the icon rail the heading is kept for screen readers and a
  // rule shows where one group ends. A lone group needs no heading.
  const nav = (onNavigate?: () => void, rail = false) => (
    <div className="grid gap-4">
      {groups.map((group, index) => (
        <div key={group.id} className={cn("grid gap-1", index > 0 && rail && "max-xl:border-t max-xl:border-border max-xl:pt-4")}>
          {groups.length > 1 && (
            <h2 className={cn("px-3 text-xs font-semibold tracking-wide text-fg-muted uppercase", rail && "max-xl:sr-only")}>
              {t(`nav.group_${group.id}`)}
            </h2>
          )}
          {/* Not labelled by the heading: "Workspace" is already the workspace switcher's label. */}
          <ul className="grid gap-1">
            {group.items.map((item) => {
              const active = item === current;
              const label = t(`nav.${item.id}`);
              return (
                <li key={item.id}>
                  <Link
                    href={item.path}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    title={rail ? label : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium",
                      rail && "max-xl:justify-center max-xl:px-0",
                      active ? "bg-accent-subtle text-fg" : "text-fg-muted hover:bg-surface-muted hover:text-fg",
                    )}
                  >
                    <item.icon aria-hidden className="size-4 shrink-0" />
                    <span className={rail ? "max-xl:sr-only" : undefined}>{label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-page text-fg">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2">
        {t("shell.skip_to_content")}
      </a>
      <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-border bg-surface px-3 md:px-4">
        <Button variant="ghost" size="icon" className="md:hidden" aria-label={t("nav.open_menu")} onClick={() => setNavOpen(true)}>
          <MenuIcon aria-hidden />
        </Button>
        <Link href="/" className="mr-2 truncate text-sm font-semibold">
          {t("app.title")}
        </Link>
        <div className="ml-auto flex min-w-0 items-center gap-1 md:gap-2">
          <WorkspaceSwitcher />
          <LanguageMenu onChange={setLanguage} />
          <ThemeMenu />
          <AccountMenu name={me.name} role={me.role} />
        </div>
      </header>
      <div className="flex flex-1">
        <nav aria-label={t("nav.label")} className="hidden w-14 shrink-0 border-r border-border bg-surface p-2 md:block xl:w-56 xl:p-3">
          {nav(undefined, true)}
        </nav>
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 p-4 md:p-6">
          {/* A page whose code is still loading keeps the shell on screen: only the page area waits
              (OpenAgenticFramework#654), where before the whole frame was replaced by "Loading…". */}
          <Suspense fallback={<p className="text-fg-muted">{t("shell.loading")}</p>}>{children}</Suspense>
        </main>
      </div>
      <Dialog open={navOpen} onOpenChange={setNavOpen}>
        <DialogContent className="top-0 left-0 h-full max-h-none w-72 max-w-[85vw] translate-x-0 translate-y-0 rounded-none">
          <DialogTitle>{t("nav.label")}</DialogTitle>
          <DialogDescription className="sr-only">{t("app.title")}</DialogDescription>
          <nav aria-label={t("nav.label")}>{nav(() => setNavOpen(false))}</nav>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Creating a workspace is rare, so its dialog and words load when first asked for.
const CreateWorkspaceDialog = lazyRoute(() => import("./CreateWorkspaceDialog"));
/** The switcher's last entry, which opens the dialog rather than naming a membership. */
const CREATE_WORKSPACE = "__create_workspace__";

function WorkspaceSwitcher() {
  const t = useT();
  const memberships = useMemberships();
  const { me, switchTenant } = useSession();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const current = memberships.find((m) => m.membership_id === me.membership_id);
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
        <SelectTrigger aria-label={t("shell.workspace")} className="h-8 max-w-[11rem] md:max-w-[16rem]">
          <SelectValue />
        </SelectTrigger>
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

function ThemeMenu() {
  const t = useT();
  const { theme, resolved, setTheme } = useTheme();
  const Icon = theme === "system" ? Monitor : resolved === "dark" ? Moon : Sun;
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("shell.theme")}>
          <Icon aria-hidden />
        </Button>
      </MenuTrigger>
      <MenuContent align="end">
        <MenuLabel>{t("shell.theme")}</MenuLabel>
        <MenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as ThemeChoice)}>
          <MenuRadioItem value="light">{t("shell.theme_light")}</MenuRadioItem>
          <MenuRadioItem value="dark">{t("shell.theme_dark")}</MenuRadioItem>
          <MenuRadioItem value="system">{t("shell.theme_system")}</MenuRadioItem>
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

function LanguageMenu({ onChange }: { onChange(language: Language): void }) {
  const t = useT();
  const { i18n } = useTranslation();
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("shell.language")}>
          <Languages aria-hidden />
        </Button>
      </MenuTrigger>
      <MenuContent align="end">
        <MenuLabel>{t("shell.language")}</MenuLabel>
        {LANGUAGES.map((lang) => (
          <MenuItem key={lang} lang={lang} onSelect={() => onChange(lang)}>
            <Check aria-hidden className={cn(i18n.language === lang ? "opacity-100" : "opacity-0")} />
            {t(`shell.language_${lang}`)}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

function AccountMenu({ name, role }: { name: string; role: string }) {
  const t = useT();
  const session = useSessionHolder();
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("shell.account")}>
          <UserRound aria-hidden />
        </Button>
      </MenuTrigger>
      <MenuContent align="end">
        <MenuLabel>{name}</MenuLabel>
        <MenuSeparator />
        {/* The account screen (oaf-ui#5) is reached from here; nothing else links to it. */}
        <MenuItem onSelect={() => navigate("/account")}>
          <UserRound aria-hidden />
          {t("auth.account.title")}
        </MenuItem>
        {/* What this person may do here, so a missing button has an answer. */}
        <MenuItem onSelect={() => navigate("/account/role")}>
          <ShieldCheck aria-hidden />
          {t("shell.your_role", { role: t(`settings.people.role_${role}`) })}
        </MenuItem>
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
