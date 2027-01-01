// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The root: one session holder and client for the page, then the shell or the signed-out view. */
import { Suspense, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { APPROVAL_PATH, takeApprovalLink } from "./api/approvalLink";
import { createApiClient } from "./api/client";
import { uiError, type ApiErrorBody } from "./api/errors";
import { ApiProvider, useEnrolmentRequired, useMe, useSession } from "./api/react";
import { SessionHolder, type FragmentLogin } from "./api/session";
import { TooltipProvider } from "./ds/components/tooltip";
import { ToastProvider } from "./ds/components/toast";
import { ReadErrorBoundary } from "./ds/patterns/ErrorBoundary";
import { RouteFallback } from "./ds/patterns/Loading";
import { ThemeProvider } from "./ds/theme";
import { i18n } from "./i18n";
import HealthPage from "./screens/health/HealthPage";
import Home from "./screens/home/Home";
import Profile from "./screens/m01/Profile";
import ResetPassword from "./screens/m01/ResetPassword";
import { forgetReturnPath, returnPath } from "./screens/m01/returnTo";
import SecondFactor from "./screens/m01/SecondFactor";
import SignIn from "./screens/m01/SignIn";
import SignUp from "./screens/m01/SignUp";
import VerifyEmail from "./screens/m01/VerifyEmail";
import { OAUTH_DONE_PATH } from "./screens/m05/data";
import { OAuthDone } from "./screens/m05/OAuthDone";
import { TRIGGERS_TAB } from "./screens/m06/TriggersAndApiTab";
import { TESTS_TAB } from "./screens/m06/TestsPanel";
import { TechnicalLevelProvider } from "./screens/m15/TechnicalLevelProvider";
import RunPage from "./screens/m09/RunPage";
import RunsList from "./screens/m09/RunsList";
import { TelegramUnavailable } from "./screens/m13/ChatAdapterSettings";
import NotificationChannels from "./screens/m13/NotificationChannels";
import { keepSetupTokenForReload, takeSetupToken } from "./screens/setup/setup";
import { AppShell } from "./shell/AppShell";
import { activeItem, navItems } from "./shell/nav";
import { PlaceholderPage } from "./shell/pages";
import { redirect, usePath } from "./shell/router";
import { AGENT_EXPORT_PATH, AGENT_IMPORT_PATH, WORKFLOW_EXPORT_PATH, WORKFLOW_IMPORT_PATH } from "./screens/portability/paths";
import { lazyRoute } from "./lazyRoute";

// The workflow screens carry the canvas (React Flow), which the rest of the app does not need: they
// load when first opened, so the initial bundle stays inside its budget (`check:bundle-size`).
const loadWorkflowList = () => import("./screens/m08/WorkflowList");
const loadWorkflowPage = () => import("./screens/m08/WorkflowPage");
const loadWorkflowBuilder = () => import("./screens/m15/WorkflowBuilder");
const loadAgentBuilder = () => import("./screens/m15/AgentBuilder");
const WorkflowList = lazyRoute(loadWorkflowList);
const WorkflowPage = lazyRoute(loadWorkflowPage);
const WorkflowBuilder = lazyRoute(loadWorkflowBuilder);
// The connections sections and the trust policy (oaf-ui#13) load when first opened too: the initial
// bundle sits close to its budget, and AI providers (the section most people open) stays in it.
// The agent profile is the largest screen, so it loads with its route rather than with the entry
// script (oaf-ui#107). A smaller entry bundle, not a screen nobody waits for: a direct visit or a
// refresh at `/agents/:id` can fetch the chunk as soon as the signed-in shell renders that route.
// It stays out of the entry bundle only while nothing the entry reaches imports it statically. One
// static VALUE import was enough to undo that -- `TestsPanel` took `AGENT_EDIT` from the screen --
// so the shared actions live in `./screens/m06/profile`. A type-only import never mattered here.
const AgentProfile = lazyRoute(() => import("./screens/m06/AgentProfile"));
// The agents list (redesign slice C2) loads with its address too: with each agent's author and the All ·
// Mine filter it outgrew the room the first load has. The navigation drawer's "New agent" opens the same
// dialog from the same chunk.
const AgentsList = lazyRoute(() => import("./screens/m06/AgentsList"));
// Needs you (oaf-ui#137): the inbox and one request's page load with their route; what the run card and
// the Runs header share with them lives in `PendingActionShared`, which stays in the first load.
const PendingActions = lazyRoute(() => import("./screens/m09/PendingActions"));
const PendingActionPage = lazyRoute(() => import("./screens/m09/PendingActionPage").then((m) => ({ default: m.PendingActionPage })));
// The approval link page (M13) too: it is opened from an email or a chat, alone, never from the app.
const ApprovalLinkPage = lazyRoute(() => import("./screens/m13/ApprovalLinkPage"));
const Connections = lazyRoute(() => import("./screens/m05/Connections"));
// Invites and the sign-up policy (oaf-ui#28): opened rarely, so not part of every first download.
const People = lazyRoute(() => import("./screens/settings/People"));
// Workspace settings and their sections (oaf-ui#109), with their own words.
const Settings = lazyRoute(() => import("./screens/settings/Settings"));
// Templates (oaf-ui#68): the ready-made workflows, and the form of one.
const Templates = lazyRoute(() => import("./screens/starters/Templates"));
// Export and import of agents and workflows (oaf-ui#73). Opened from the two lists and from one
// agent's or workflow's own page, and nowhere else, so both screens load with their address — and
// so does `ListActions`, the two buttons, because the agents list is in the first load and the
// first load has about a kilobyte of its budget left.
const ExportScreen = lazyRoute(() => import("./screens/portability/ExportScreen"));
const ImportScreen = lazyRoute(() => import("./screens/portability/ImportScreen"));
const ChangePassword = lazyRoute(() => import("./screens/m01/ChangePassword"));
// Account -> Two-factor verification, and the enrolment a workspace that requires it walks a member
// through (oaf-ui#56). Both carry the QR encoder and their own catalogue, so both load with their
// moment rather than with every first page.
const MyRole = lazyRoute(() => import("./screens/m01/MyRole"));
const TwoFactor = lazyRoute(() => import("./screens/m01/TwoFactor"));
const TwoFactorRequired = lazyRoute(() => import("./screens/m01/TwoFactorRequired"));
/**
 * The first-run wizard, reached at `/setup` and nowhere else, so it loads with that address
 * (oaf-ui#107's shape). Measured: it takes the initial JavaScript from **299.7 KB to 295.7 KB
 * gzip**, which is what pays for the two screens above rather than spending the budget's last
 * kilobyte. Seven step screens and the operator recovery leave the first load with it; the setup
 * words stay in `en.json` and `es.json`, which load by language rather than by screen (oaf-ui#13).
 */
const SetupWizard = lazyRoute(() => import("./screens/setup/SetupWizard"), keepSetupTokenForReload);
// The operator console (oaf-ui#127): every section of Server, opened by one person per installation,
// so it loads with its route.
const OperatorConsole = lazyRoute(() => import("./screens/operator/OperatorConsole"));
const AcceptInvitation = lazyRoute(() => import("./screens/m01/AcceptInvitation"));
// The agent builder's split view (oaf-ui#20) loads when first opened, like the workflow builder.
const AgentBuilder = lazyRoute(loadAgentBuilder);
// An address that leads nowhere (feedback states, approved 7b): rare, so its page and words load with it.
const NotFoundPage = lazyRoute(() => import("./shell/Blocked"));

/**
 * The route chunks fetched shortly after sign-in (OpenAgenticFramework#654): opening a workflow or a
 * builder then waits on nothing, where before every first visit showed "Loading…" for as long as the
 * chunk took. They are lazy chunks, so the first-load budget is not touched; a failed fetch is left
 * for the route itself to retry.
 */
export const PREFETCHED_ROUTES = [loadWorkflowList, loadWorkflowPage, loadWorkflowBuilder, loadAgentBuilder];

export function prefetchRoutes(loaders: readonly (() => Promise<unknown>)[] = PREFETCHED_ROUTES): void {
  for (const load of loaders) load().catch(() => undefined);
}

function PrefetchRoutes() {
  // After the first page has drawn, and not under the unit tests: jsdom would evaluate every screen
  // module behind the one being tested.
  useEffect(() => {
    if (import.meta.env.MODE === "test") return;
    const timer = setTimeout(prefetchRoutes, 2_000);
    return () => clearTimeout(timer);
  }, []);
  return null;
}

export function Providers({
  session,
  queryClient,
  children,
}: {
  session: SessionHolder;
  /** A cache to share with the caller — a test acting as the top bar does needs the same one. */
  queryClient?: QueryClient;
  children: ReactNode;
}) {
  const [client] = useState(() => createApiClient(session.baseUrl, session));
  return (
    <I18nextProvider i18n={i18n}>
      <ThemeProvider>
        <TooltipProvider>
          <ToastProvider>
            <ApiProvider client={client} session={session} queryClient={queryClient}>
              {children}
            </ApiProvider>
          </ToastProvider>
        </TooltipProvider>
      </ThemeProvider>
    </I18nextProvider>
  );
}

export function App({ apiBaseUrl }: { apiBaseUrl: string }) {
  const [session] = useState(() => new SessionHolder({ baseUrl: apiBaseUrl }));
  return (
    <Providers session={session}>
      <Routes session={session} apiBaseUrl={apiBaseUrl} />
    </Providers>
  );
}

/** Where oaf-api sends a provider sign-in back, with a one-time handoff code in the fragment. */
export const CALLBACK_PATH = "/auth/callback";

/** The paths a signed-out visitor may reach. Anything else shows the sign-in screen. */
export const SIGNED_OUT_PATHS = ["/sign-in", "/sign-up", "/verify-email", "/reset-password", CALLBACK_PATH] as const;

/**
 * The paths oaf-api puts in its emails (M01: `<UI origin>/auth/verify-email#token=…` and
 * `/auth/reset-password#token=…`), read as the screens that use them. Without this a mailed link
 * opened the sign-in form and the token was never spent.
 */
const EMAILED_PATHS: Record<string, string> = {
  "/auth/verify-email": "/verify-email",
  "/auth/reset-password": "/reset-password",
};

export function routePath(path: string): string {
  return EMAILED_PATHS[path] ?? path;
}

function SignedOutRoutes({ path, notice }: { path: string; notice?: ApiErrorBody }) {
  if (path === "/sign-up") return <SignUp />;
  // The link an invite carries (oaf-ui#28): signed out, it is the sign-up form with its token.
  if (path === "/auth/invitation") return <SignUp tokenName="token" />;
  if (path === "/verify-email") return <VerifyEmail />;
  if (path === "/reset-password") return <ResetPassword />;
  return <SignIn notice={notice} />;
}

/**
 * `/auth/callback`: the provider sent the person back here (M01 section 3, amended in
 * OpenAgenticFramework#221).
 *
 * **The code is not read here.** It is read and spent by the boot in `Routes`, before any screen
 * draws, so the fragment leaves the address bar at once rather than one render later — the same
 * reason `/setup` takes its link out there. What is left for this screen is where the person goes:
 * into the app, into the challenge, or back to the form with the reason it did not work.
 */
function CallbackRoute({ login, signedIn }: { login: FragmentLogin; signedIn: boolean }) {
  const challenge = login.outcome === "second_factor" && !signedIn;
  // Read once on the first render, and forgotten in the effect: StrictMode runs effects twice.
  const [back] = useState(returnPath);
  useEffect(() => {
    // Replaced rather than pushed: nothing should bring the person back to a callback whose
    // one-time code has been spent. The reason a refused one did not work travels in `notice`,
    // which is why it survives the move to a path that never saw the code.
    // Signed in, the page the person asked for before leaving for the provider (oaf-ui#143).
    if (challenge) return;
    if (signedIn) forgetReturnPath();
    redirect(signedIn ? back : "/sign-in");
  }, [challenge, signedIn, back]);
  if (challenge) return <SecondFactor onSignedIn={() => redirect(back)} onStartAgain={() => redirect("/sign-in")} />;
  return <RouteFallback />;
}

export function Routes({ session, apiBaseUrl }: { session: SessionHolder; apiBaseUrl: string }) {
  const path = routePath(usePath());
  const [booted, setBooted] = useState(false);
  const [login, setLogin] = useState<FragmentLogin>({ outcome: "no_code" });
  /** What the signed-out screens have to tell the person: a session that ended, or a login that failed. */
  const [notice, setNotice] = useState<ApiErrorBody | undefined>(undefined);
  const state = useSyncExternalStore(
    (cb) => session.subscribe(cb),
    () => session.state,
  );

  /**
   * **The boot runs once per holder, and the guard is load-bearing.** It spends a one-time handoff
   * code, and StrictMode mounts this effect twice: the second run finds the fragment already
   * cleared, reads that as *no login was in progress*, and would overwrite the first run's outcome
   * with it — which is how the challenge screen used to vanish between two keystrokes.
   */
  const booting = useRef<SessionHolder | null>(null);

  useEffect(() => {
    const off = session.subscribe((e) => {
      if (e.notice === "ui.session_expired") setNotice(uiError("ui.session_expired"));
      if (e.state === "signed_in") setNotice(undefined);
    });
    if (booting.current !== session) {
      booting.current = session;
      void (async () => {
        // A handoff code in the fragment is a login in progress, so it is spent before anything
        // else and the refresh cookie is not asked about: `resume` answers only the ordinary case
        // of a page opened with a session already behind it.
        const result = await session.completeLoginFromFragment();
        if (result.outcome === "no_code") await session.resume().catch(() => false);
        setLogin(result);
        if (result.error) setNotice(result.error);
        setBooted(true);
      })();
    }
    return off;
  }, [session]);

  if (path === "/health") return <HealthPage apiBaseUrl={apiBaseUrl} />;
  // Where a connection's OAuth sign-in sends its popup back (M05 `redirect_after`): the page only
  // closes the window. The screen that opened it reads the connection's new status itself.
  if (path === OAUTH_DONE_PATH) return <OAuthDone />;
  // An approval link (M13, ruling R16): its credential leaves the address bar during this render,
  // before the boot reads the fragment or anything draws, and the page answers with the link and
  // never with the session, so it needs neither a sign-in nor the boot to finish.
  const approval = new RegExp(`^${APPROVAL_PATH}/([^/]+)$`).exec(path);
  if (approval) {
    const credential = takeApprovalLink();
    return (
      <Suspense fallback={<RouteFallback />}>
        <ApprovalLinkPage key={approval[1]} actionId={decodeURIComponent(approval[1])} credential={credential} session={session} />
      </Suspense>
    );
  }
  // The setup link's token leaves the address bar now, while the session is still being resumed,
  // rather than once the wizard first draws (rule 2). It is held in memory for the wizard.
  if (path === "/setup") takeSetupToken();
  if (!booted) return <RouteFallback />;
  // First run (M17). Before the signed-out branch, because the wizard runs on both sides of a
  // sign-in: its first step has no session and its later steps act with the operator's. And
  // outside `AppShell`, because until the first admin confirms two-factor enrolment their session
  // cannot read the workspace the shell's top bar draws (M01's first-admin exception).
  if (path === "/setup")
    return (
      <Suspense fallback={<RouteFallback />}>
        <SetupWizard />
      </Suspense>
    );
  // Before the signed-out branch: a login waiting on a second-factor code is not a session, so the
  // holder is signed out while the challenge is on screen.
  if (path === CALLBACK_PATH) return <CallbackRoute login={login} signedIn={state === "signed_in"} />;
  if (state === "signed_out" || state === "signing_in") return <SignedOutRoutes path={path} notice={notice} />;
  return (
    <EnrolmentGate>
      <PrefetchRoutes />
      <AppShell>
        <ShellRoutes path={path} />
      </AppShell>
    </EnrolmentGate>
  );
}

/**
 * Keeps a session that has to enrol in two-factor out of the shell, for the two reasons there are.
 *
 * **The first admin** (M01's first-admin exception). Their session is refused everything the shell
 * reads, so on any path but `/setup` the shell would show a refusal whose only offer is a retry that
 * is refused again. Instead every path sends them into the wizard, which is where enrolment is
 * finished. Reached by more than typing the root address: the handoff after `createFirstAdmin` can
 * fail, and the way back from that is signing in with the new account's password — which lands on
 * `/sign-in` signed in, and from here on `/setup`.
 *
 * **A member of a workspace that requires two-factor** (oaf-api#122, oaf-ui#56). Nothing they may
 * read says so — the workspace setting is one of the things they are refused — so the signal is the
 * refusal itself, which the holder keeps and this gate watches. The first refusal is therefore a
 * call the shell already made: it is answered, the gate re-renders, and the enrolment screen
 * replaces the shell without anybody navigating.
 *
 * **The operator's branch is read first**, because an operator who is not enrolled is refused the
 * same way and `/setup` is where their enrolment is. Both branches at once would otherwise show them
 * a member's screen, which cannot record the setup step their install is waiting on.
 */
function EnrolmentGate({ children }: { children: ReactNode }) {
  return (
    <ReadErrorBoundary>
      <Suspense fallback={<RouteFallback />}>
        <MeGate>{children}</MeGate>
      </Suspense>
    </ReadErrorBoundary>
  );
}

function MeGate({ children }: { children: ReactNode }) {
  const me = useMe();
  const enrolmentRequired = useEnrolmentRequired();
  // The installation operator's own exception, whose enrolment lives in the wizard.
  if (!me.two_factor_enrolled && me.is_operator) return <SetupGate />;
  // A member this workspace asks to enrol. The refusal outlives nothing: once a code is confirmed
  // the screen tells the holder, and this gate stops standing in the way on the same render.
  if (!me.two_factor_enrolled && enrolmentRequired) return <TwoFactorRequired />;
  return children;
}

/**
 * An operator without two-factor is either the first admin mid-setup or an operator who just reset
 * their password with a recovery link. Either way the session is good for enrolment only, and
 * `/setup` is where enrolment is, open or finished.
 */
function SetupGate() {
  useEffect(() => {
    redirect("/setup");
  }, []);
  return <RouteFallback />;
}

/** The tabs later tasks add to the agent profile (oaf-ui#17: Triggers & API; oaf-ui#18: Tests). */
const AGENT_EXTRA_TABS = [TRIGGERS_TAB, TESTS_TAB];

/**
 * The signed-in pages by path (placeholders until each module's screens land), each in the
 * viewer's technical level from their onboarding profile (M15 rule 3).
 */
export function ShellRoutes({ path }: { path: string }) {
  return (
    <TechnicalLevelProvider>
      <SignedInPage path={path} />
    </TechnicalLevelProvider>
  );
}

function SignedInPage({ path }: { path: string }) {
  const { me, tenant } = useSession();
  // A sign-in or sign-up form is not shown to somebody who is already signed in, and a credential
  // that came in that link must still not be left in the address bar: the screen that would have
  // scrubbed it is not the one being shown.
  const redirected = path === "/sign-in" || path === "/sign-up";
  useEffect(() => {
    // The query string as well as the fragment: an invitation can arrive either way (see
    // `useLinkToken`), and the screen that would have taken it out of the address is not the one
    // being shown.
    if (redirected && (window.location.hash || window.location.search))
      window.history.replaceState(null, "", window.location.pathname);
  }, [redirected]);

  if (path === "/account") return <Profile />;
  if (path === "/account/password") return <ChangePassword />;
  // Account → Your role (OpenAgenticFramework#153): what this person may do in this workspace.
  if (path === "/account/role") return <MyRole />;
  // Account -> Two-factor verification (oaf-ui#56): enrol, and remove.
  if (path === "/account/two-factor") return <TwoFactor />;
  // Account → My notifications (Task 7d): the person's own Mattermost channels.
  if (path === "/account/notifications") return <NotificationChannels />;
  // The areas whose screens have landed. The rest still answer with their placeholder, which is
  // what `navItems` and `PlaceholderPage` below are for.
  // Settings → People (oaf-ui#28): invite people and take invites back, for admins and owners. Its
  // own entry in the navigation, not a settings section (oaf-ui#109).
  if (path === "/settings/people") return <People />;
  // Admin → Invite people: the same screen, opened on the invite form.
  if (path === "/settings/people/invite") return <People focusInvite />;
  // An invite link opened while signed in joins the workspace it is for.
  if (path === "/auth/invitation") return <AcceptInvitation />;
  // Workspace settings (oaf-ui#109): General at `/settings`, and its other sections (models, runs,
  // usage, alerts, notifications, security, delete) at the addresses under it. A section somebody may
  // not use opens General, and its reads never start.
  if (path === "/settings" || path.startsWith("/settings/")) return <Settings path={path} />;
  // Connections (P1-30, Phase 3 Task 2g): AI providers at `/connections`, and its other sections
  // (services, MCP servers, OAuth apps, extensions) at the addresses under it.
  if (path === "/connections" || path.startsWith("/connections/")) return <Connections path={path} />;
  // Agents (S37): the list, and one agent's page with its chat. `/agents/new` (the retired Try an
  // agent, redesign C4a) is the list with the New agent modal open, and leaves for `/agents`; before
  // the pattern, which would otherwise read "new" as an agent id.
  if (path === "/agents") return <AgentsList />;
  if (path === "/agents/new") return <AgentsList openNew />;
  // Export and import (oaf-ui#73), before the profile's pattern, which would read "export" as an
  // agent id. `/agents/export/<id>` is the Export action on one agent's own page.
  if (path === AGENT_EXPORT_PATH) return <ExportScreen area="agents" />;
  if (path === AGENT_IMPORT_PATH) return <ImportScreen area="agents" />;
  const exportingAgent = /^\/agents\/export\/([^/]+)$/.exec(path);
  if (exportingAgent) return <ExportScreen area="agents" preselect={decodeURIComponent(exportingAgent[1])} />;
  // The agent builder (Phase 3 Task 8c): before the profile's pattern, which would read "build" as
  // an agent id. Its start form is retired (redesign C4b): an agent starts in the New agent modal, so
  // `/agents/build` opens it, keeping whatever the address carried.
  if (path === "/agents/build") return <ToNewAgent />;
  const buildingAgent = /^\/agents\/build\/([^/]+)$/.exec(path);
  if (buildingAgent) return <AgentBuilder key={buildingAgent[1]} conversationId={decodeURIComponent(buildingAgent[1])} />;
  const agent = /^\/agents\/([^/]+)$/.exec(path);
  if (agent) return <AgentProfile key={agent[1]} agentId={decodeURIComponent(agent[1])} extraTabs={AGENT_EXTRA_TABS} />;
  // Workflows (Phase 4 Task 6): the list, and one workflow in the editor. `/workflows/new` is the list
  // with the New workflow modal open (oaf-ui#121, decision 27), and leaves for `/workflows`; before
  // the editor's pattern, which would otherwise read "new" as a workflow id.
  if (path === "/workflows") return <WorkflowList />;
  if (path === "/workflows/new") return <WorkflowList openNew />;
  // Export and import (oaf-ui#73), before the editor's pattern, as on the agents side.
  if (path === WORKFLOW_EXPORT_PATH) return <ExportScreen area="workflows" />;
  if (path === WORKFLOW_IMPORT_PATH) return <ImportScreen area="workflows" />;
  const exportingWorkflow = /^\/workflows\/export\/([^/]+)$/.exec(path);
  if (exportingWorkflow) return <ExportScreen area="workflows" preselect={decodeURIComponent(exportingWorkflow[1])} />;
  // The workflow builder (Phase 4 Task 8c): before the editor's pattern, which would read "build" as
  // a workflow id. Its start page is retired (oaf-ui#121): a workflow starts in the New workflow
  // modal, so `/workflows/build` opens it over the list, keeping whatever the address carried.
  if (path === "/workflows/build") return <ToNewWorkflow />;
  const building = /^\/workflows\/build\/([^/]+)$/.exec(path);
  if (building) return <WorkflowBuilder key={building[1]} conversationId={decodeURIComponent(building[1])} />;
  const workflow = /^\/workflows\/([^/]+)$/.exec(path);
  if (workflow) return <WorkflowPage key={workflow[1]} workflowId={decodeURIComponent(workflow[1])} />;
  // Templates (oaf-ui#68): the ready-made workflows, and the form of one.
  if (path === "/templates" || path.startsWith("/templates/")) return <Templates path={path} />;
  // Runs (S37 narrows oaf-ui#9): the list, and one run.
  if (path === "/runs") return <RunsList />;
  // Pending actions (oaf-ui#10) live under Runs, before the run pattern, which would otherwise read
  // "pending" as a run id.
  if (path === "/runs/pending") return <PendingActions />;
  const pending = /^\/runs\/pending\/([^/]+)$/.exec(path);
  if (pending) return <PendingActionPage key={pending[1]} actionId={decodeURIComponent(pending[1])} />;
  const run = /^\/runs\/([^/]+)$/.exec(path);
  if (run) return <RunPage key={run[1]} runId={decodeURIComponent(run[1])} />;
  // Operator console (oaf-ui#127): Server, one page whose sections are Health, Maintenance, Run limits,
  // Telemetry, Trust, Sign-up, Email, Workspaces and Users, each at its own address. Every read in it is
  // refused by the API for anybody but the operator with a recent second factor. Somebody who is not
  // the operator gets what any address outside their navigation gets: the not-found page below, and
  // no screen and no read start.
  // Chat notifications is not a section: in no menu, and says Telegram is not available yet (oaf-api#534).
  if (path === "/operator/notifications" && me.is_operator) return <TelegramUnavailable />;
  if (path.startsWith("/operator/") && me.is_operator) return <OperatorConsole path={path} />;
  // Verification and reset work the same signed in as signed out — both call operations that need
  // no session — so following one of those links lands on the screen that does the work rather
  // than on a home page that silently drops it.
  if (path === "/verify-email") return <VerifyEmail />;
  if (path === "/reset-password") return <ResetPassword />;

  // Home (M15, phase 3) is the assistant's place.
  if (redirected || path === "/") return <Home />;
  // An entry whose screens have not landed answers with its placeholder, at its own address.
  const item = activeItem(navItems(tenant.is_publisher, me.is_operator), path);
  if (item && item.path === path) return item.id === "home" ? <Home /> : <PlaceholderPage id={item.id} />;
  // Anything else leads nowhere, and says so (feedback states, approved 7b), where before it showed
  // Home without a word: a mistyped or out-of-date link, a section this person has no entry for.
  return <NotFoundPage path={path} />;
}

/** `/agents/build`, the builder's retired start form: the New agent modal (`/agents?new=1`), the rest of the query kept. */
function ToNewAgent() {
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    query.delete("new");
    const rest = query.toString();
    redirect(`/agents?new=1${rest ? `&${rest}` : ""}`);
  }, []);
  return null;
}

/** `/workflows/build`, the builder's retired start page: the New workflow modal (`/workflows?new=1`), the rest of the query kept. */
function ToNewWorkflow() {
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    query.delete("new");
    const rest = query.toString();
    redirect(`/workflows?new=1${rest ? `&${rest}` : ""}`);
  }, []);
  return null;
}
