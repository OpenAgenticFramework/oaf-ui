// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * M17 first run (design 6.15): the wizard a clean install is met by, at `/setup`.
 *
 * It is drawn **outside the app shell**, and that is not a style choice. Until the first admin
 * confirms two-factor enrolment their session is admitted only to `getCurrentUser`, the enrolment
 * pair, `logout` and `getSetupStatus` — M01's first-admin exception — so a shell that reads the
 * workspace, the memberships and the role catalogue to draw its top bar would be refused
 * `auth.two_factor_enrolment_required` before the person had done anything wrong.
 *
 * Which step is shown comes from `getSetupStatus` every time (see `setup.ts`): nothing here
 * remembers where it was.
 */
import { Suspense, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, CircleDashed, LoaderCircle } from "lucide-react";
import { useApi, useMe, useSessionState } from "../../api/react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { ReadErrorBoundary } from "../../ds/patterns/ErrorBoundary";
import { RouteFallback } from "../../ds/patterns/Loading";
import { ProgressBar } from "../../ds/patterns/ProgressBar";
import { usePageTitle } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import setupScreenWords from "../../i18n/lazy/setupScreen.json";
import { cn } from "../../ds/cn";
import { Link, navigate } from "../../shell/router";
import { StepUpPrompt } from "../../shell/StepUpPrompt";
import FirstAdmin from "./FirstAdmin";
import MasterKeyStep from "./MasterKeyStep";
import ProviderStep from "./ProviderStep";
import RecoverAccess, { RecoveryTwoFactor } from "./RecoverAccess";
import RunnerStep from "./RunnerStep";
import SignInStep from "./SignInStep";
import TwoFactorStep from "./TwoFactorStep";
import {
  placeOf,
  refusalNamesRunnerStep,
  SETUP_KEY,
  stateByStep,
  stepNameKey,
  STEP_NAMES,
  takeSetupToken,
  useSetupStatus,
  type Place,
} from "./setup";

addCatalogue(setupScreenWords);

export default function SetupWizard() {
  // The link's token comes out of the address bar here, on the wizard's first render and before
  // anything below can make a call or choose a branch. Only `FirstAdmin` ever uses it; every other
  // branch (a failed status read, a session that already exists, a later step, a finished install)
  // would otherwise have left it in the bar and the history (rule 2).
  const [token, setToken] = useState(takeSetupToken);
  // Opened without a token, the page asks for the link, and it is usually pasted into this same tab.
  // Only the fragment changes, so there is no reload: look again when the address does.
  useEffect(() => {
    if (token !== null) return;
    const look = () => {
      const read = takeSetupToken();
      if (read !== null) setToken(read);
    };
    window.addEventListener("hashchange", look);
    window.addEventListener("popstate", look);
    return () => {
      window.removeEventListener("hashchange", look);
      window.removeEventListener("popstate", look);
    };
  }, [token]);
  return (
    // The boundary is not optional here: this screen is drawn outside `AppShell`, so without one a
    // failed `getSetupStatus` — a server still starting up is the likely case — would unwind to the
    // root and leave a blank page in front of somebody installing the product.
    <>
      <ReadErrorBoundary>
        <Suspense fallback={<RouteFallback />}>
          <Wizard token={token} />
        </Suspense>
      </ReadErrorBoundary>
      {/* Recording a step needs a recent second factor (oaf-api `complete_setup_step`). The shell's
          prompt is not mounted here, so the wizard mounts its own: a step refused
          `auth.step_up_required` asks for a code and is then retried (oaf-ui#265). */}
      <StepUpPrompt />
    </>
  );
}

function Wizard({ token }: { token: string | null }) {
  const status = useSetupStatus();
  // The finish's refusal outlives the finish screen: when it sends the person back to step 6, the
  // step is drawn with the words of the refusal that put it there (see `FinishStep`).
  const [finishRefusal, setFinishRefusal] = useState<ApiErrorBody | null>(null);
  // The step the wizard opened on keeps the focus where the page put it, but only until the wizard first moves:
  // from then on every step drawn may take it, including a return to the first one (a refused Finish sending
  // the person back to the step the page opened on).
  const [firstPlace] = useState<Place | null>(() => (status.open ? placeOf(status) : null));
  const [moved, setMoved] = useState(false);
  if (!status.open) return <Finished token={token} />;
  const place = placeOf(status);
  if (!moved && place !== firstPlace) setMoved(true);
  return (
    <SetupFrame place={place} states={stateByStep(status)}>
      {/* Its own boundary, so a step's read suspends the step and not the chrome: the list of where
          we are must not vanish and come back every time a step loads what it needs. */}
      <Suspense fallback={<RouteFallback />}>
        <StepBody place={place} token={token} finishRefusal={finishRefusal} onFinishRefused={setFinishRefusal} />
        {/* In the same boundary as the step, so it mounts when the step's content does, however long its
            reads take: a step that loads slowly still gets the focus once it is there. */}
        <StepFocus key={String(place)} arrived={moved || place !== firstPlace} />
      </Suspense>
    </SetupFrame>
  );
}

function StepBody({
  place,
  token,
  finishRefusal,
  onFinishRefused,
}: {
  place: Place;
  token: string | null;
  finishRefusal: ApiErrorBody | null;
  onFinishRefused: (refusal: ApiErrorBody | null) => void;
}) {
  const state = useSessionState();
  // Step 2 is two halves: create the first admin, then enrol. The first is done with the setup
  // link and no session; the second with the session the first one handed off.
  if (place === 2) return state === "signed_in" ? <TwoFactorStep /> : <FirstAdmin token={token} />;
  if (place === 3) return <MasterKeyStep />;
  if (place === 4) return <ProviderStep />;
  if (place === 5) return <SignInStep />;
  if (place === 6) return <RunnerStep finishRefusal={finishRefusal} />;
  return <FinishStep onRefused={onFinishRefused} />;
}

/**
 * A new step replaced the one whose button had the focus (a step recorded, often after a code): the new step's
 * heading takes it, never the body. A focus the person or the step's own field already took is left alone.
 */
function StepFocus({ arrived }: { arrived: boolean }) {
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!arrived) return;
    const at = document.activeElement;
    if (at !== null && at !== document.body) return;
    const heading = marker.current?.closest("section")?.querySelector<HTMLElement>("h2");
    if (!heading) return;
    if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
    heading.focus();
  }, [arrived]);
  return <span ref={marker} hidden />;
}

/** The wizard's chrome: where we are, and what is still to come. */
function SetupFrame({ place, states, children }: { place: Place; states: Record<number, string>; children: React.ReactNode }) {
  const t = useT();
  usePageTitle(t("setup.title"));
  const stepNumbers = [1, 2, 3, 4, 5, 6, 7] as const;
  const currentNumber = place === "finish" ? 7 : place;
  const settled = stepNumbers.filter((step) => states[step] === "done" || states[step] === "skipped").length;
  return (
    // At 200 % text on a 320 px phone the line is narrower than some single words ("OpenAgenticFramework", a step's
    // name), and an implicit grid column grows to its widest content: the page scrolled sideways. So the columns
    // may shrink (`minmax(0, 1fr)`) and only a word wider than its whole line breaks (`break-words`, which leaves
    // min-content sizes alone; `wrap-anywhere` shrank them and split ordinary words letter by letter).
    // And the nested padding left a few letters a line there: on a page narrower than 18 root ems (a phone at a
    // large text size, never at the default one) the step drops its card frame, the page's side padding shrinks
    // and the title steps down one size, so ordinary words fit their lines.
    <div className="@container w-full">
      <main className="oaf-plate mx-auto grid w-full max-w-2xl grid-cols-[minmax(0,1fr)] gap-6 p-6 break-words md:p-8 @max-[18rem]:px-4">
        <header className="grid grid-cols-[minmax(0,1fr)] gap-1">
          <p className="text-sm font-medium text-fg-muted">{t("app.title")}</p>
          <h1 className="text-2xl font-semibold text-fg @max-[18rem]:text-xl">{t("setup.title")}</h1>
          {/* The one line a test and a person both read for "where am I": the current step's name. */}
          <p className="text-sm text-fg-muted">
            <span data-testid="setup-step" className="font-medium text-fg">
              {t(stepNameKey(place))}
            </span>
          </p>
        </header>
        {/* Progress A: the activity bar fills with the settled steps, "Step 3 of 7 · 29 %" under it, and a
            polite status says each new step (never each percent). */}
        <ProgressBar label={t("setup.steps_label")} value={settled / stepNumbers.length} step={currentNumber} total={stepNumbers.length} />
        <ol className="grid gap-1" aria-label={t("setup.steps_label")}>
          {stepNumbers.map((step) => {
            const done = states[step] === "done" || states[step] === "skipped";
            const current = step === currentNumber;
            // State is never colour alone: each one carries its own icon beside its own words. The step under
            // way turns in the activity tone (still under reduced motion: its word "now" says it); a
            // done one is the success check.
            const Icon = done ? Check : current ? LoaderCircle : CircleDashed;
            return (
              <li
                key={step}
                aria-current={current ? "step" : undefined}
                data-step-state={done ? "done" : current ? "current" : "later"}
                className={cn("flex items-center gap-2 text-sm", current ? "font-medium text-fg" : "text-fg-muted")}
              >
                <Icon
                  aria-hidden
                  data-icon
                  className={cn("size-4 shrink-0", current && !done && "fb-spin text-activity", done && states[step] === "done" && "text-success")}
                />
                {/* The state word follows the name in the same run of text, so both wrap between words in whatever
                    room is left, and the state word itself never splits. */}
                <span className="min-w-0">
                  {t(`setup.step.${STEP_NAMES[step]}`)}{" "}
                  <span className="ms-1 text-xs whitespace-nowrap">
                    {t(`setup.state.${states[step] === "skipped" ? "skipped" : done ? "done" : current ? "current" : "later"}`)}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
        <section className="grid grid-cols-[minmax(0,1fr)] gap-4 rounded-lg border border-border bg-surface p-4 md:p-6 @max-[18rem]:border-0 @max-[18rem]:bg-transparent @max-[18rem]:px-0">
          {children}
        </section>
      </main>
    </div>
  );
}

/**
 * Step 7: close setup and land on Home, where the assistant takes over (M15, phase 3).
 *
 * **The cached status is not trusted here.** Step 6 is the one step that can move back on its own:
 * any later runner check — the operator console, another tab — that fails puts it back to pending.
 * So the status is re-read when this screen is drawn, and a finish refused `setup.step_incomplete`
 * (or any refusal naming step 6) re-reads it again and hands the refusal up, so the wizard lands on
 * whichever step the server now says is unfinished — with the refusal shown there — rather than
 * leaving a Finish button the server will keep refusing.
 */
function FinishStep({ onRefused }: { onRefused: (refusal: ApiErrorBody | null) => void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const me = useMe();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  useEffect(() => {
    // Arriving here is a fresh start: a refusal from an earlier finish has been dealt with.
    onRefused(null);
    void queryClient.invalidateQueries({ queryKey: SETUP_KEY });
  }, [onRefused, queryClient]);

  const finish = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/setup/finish");
      if (!data) throw refused;
      // Home, not a page of its own: the install is set up and this person is simply signed in now.
      navigate("/");
    } catch (thrown) {
      const refusal = asErrorBody(thrown);
      // Shown here too: if the re-read still says every step is settled, this screen stays and the
      // refusal must not vanish with nothing said.
      setError(refusal);
      if (refusalNamesRunnerStep(refusal)) {
        onRefused(refusal);
        await queryClient.invalidateQueries({ queryKey: SETUP_KEY });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h2 className="text-lg font-semibold">{t("setup.finish.title")}</h2>
      <p className="text-sm text-fg-muted">{t("setup.finish.body", { name: me.name })}</p>
      <p className="text-sm text-fg-muted">{t("setup.finish.runner_ok")}</p>
      {error && <ApiErrorMessage error={error} nextStep="setup" />}
      <Button className="w-fit" busy={busy} busyLabel={t("ds.busy.working")} onClick={() => void finish()}>
        {t("setup.finish.submit")}
      </Button>
    </>
  );
}

/**
 * Setup is finished. A link opened now is a recovery link (`oaf-admin setup-link` prints one after
 * setup), and an operator signed in without two-factor is one who just used it: their session is
 * good for enrolment and nothing else, so enrolment is what they get.
 */
function Finished({ token }: { token: string | null }) {
  const state = useSessionState();
  if (state === "signed_in") return <FinishedSignedIn token={token} />;
  return token === null ? <SetupClosed /> : <RecoverAccess token={token} />;
}

function FinishedSignedIn({ token }: { token: string | null }) {
  const me = useMe();
  if (me.is_operator && !me.two_factor_enrolled) return <RecoveryTwoFactor />;
  return token === null ? <SetupClosed /> : <RecoverAccess token={token} />;
}

/**
 * Setup is already finished and there is no link. Somebody is holding a link that has done its job, so say that rather
 * than show a form whose every submit would be refused `setup.already_completed`.
 */
function SetupClosed() {
  const t = useT();
  usePageTitle(t("setup.closed.title"));
  // The spent link's token, if the address carried one, was already taken out of the bar by
  // `takeSetupToken` before this was drawn.
  return (
    <main className="oaf-plate mx-auto grid w-full max-w-md gap-4 p-6 md:p-8">
      <p className="text-sm font-medium text-fg-muted">{t("app.title")}</p>
      <h1 className="text-2xl font-semibold text-fg">{t("setup.closed.title")}</h1>
      <p className="text-sm text-fg-muted">{t("setup.closed.body")}</p>
      <Link href="/sign-in" className="w-fit text-sm text-accent underline underline-offset-4">
        {t("auth.sign_in.submit")}
      </Link>
    </main>
  );
}
