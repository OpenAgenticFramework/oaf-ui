// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * M16: a read that failed — a network failure, or a refusal — said by `message_key`, with the offer
 * to try again (ADR 0007 point 5).
 *
 * Every screen that suspends on a read needs one, and the reason is not tidiness: a suspense query
 * that throws unwinds to the nearest boundary, and with none above it that is the root — a blank
 * page, with the person holding no information at all. The app shell has had one since P1-28; this
 * is that boundary, lifted out so the screens drawn **outside** the shell (first run, M17) are not
 * the ones left with nothing.
 *
 * The shell also puts one round its page area (`inPage`, keyed by the address in `resetKey`): a page whose
 * first read fails says so in the page area, and the drawer, the offline notice and the way to another
 * page stay. Going to another page leaves the error behind, and the reads are tried again there. So
 * does the network coming back (offline to online), for an error that was a network failure only (a
 * refusal, 403 or 500, is not read again by itself), and the offline notice's Try now, for any error:
 * the page reads again by itself. Only on those, never on a timer, so nothing is read over and over
 * while offline.
 *
 * Try again takes away the button that has the focus; in the page area the focus goes to the area
 * itself (`#main`, focusable), not to the body, whether the page is then drawn or fails again.
 */
import { QueryErrorResetBoundary } from "@tanstack/react-query";
import { Component, createRef, type ReactNode, type Ref } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { isOnline, subscribeNetworkStatus, subscribeReadAgain } from "../../api/networkStatus";
import { retryFailedRoutes } from "../../lazyRoute";
import { useT } from "../../i18n";
import { Button } from "../components/button";
import { ApiErrorMessage, isNetworkError } from "./ApiErrorMessage";

/**
 * Catches a failed read below it, and resets the query cache when the person retries. `resetKey`: when it
 * changes (the shell passes the address), a caught error is let go and the reads below are tried again.
 * `inPage`: drawn inside a page area that already is the `main` landmark, so the error is not one of its own;
 * it also lets the error go when the network comes back (a network failure only) or the offline notice's
 * Try now is pressed. `frame`: what the error is drawn in, when the screen's own frame (its page and title) is
 * below the boundary and would go with the error (Home, whose title is part of its view).
 */
export function ReadErrorBoundary({ children, resetKey, inPage = false, frame }: { children: ReactNode; resetKey?: string; inPage?: boolean; frame?: (error: ReactNode) => ReactNode }) {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => (
        <Catcher onRetry={reset} resetKey={resetKey} inPage={inPage} frame={frame}>
          {children}
        </Catcher>
      )}
    </QueryErrorResetBoundary>
  );
}

/**
 * Whether a caught error is a failure to reach the service, told when it is caught: a read that got no
 * answer, or a bare `TypeError` (a screen's code that did not load) while the status is offline. Told
 * then, because once the browser is back online the same `TypeError` no longer reads as offline.
 */
function networkFailure(error: unknown): boolean {
  return isNetworkError(asErrorBody(error)) || (error instanceof TypeError && !isOnline());
}

class Catcher extends Component<{ onRetry(): void; resetKey?: string; inPage: boolean; frame?: (error: ReactNode) => ReactNode; children: ReactNode }, { error: unknown; network: boolean }> {
  state = { error: null as unknown, network: false };
  private readonly box = createRef<HTMLDivElement>();
  private stopListening?: () => void;
  static getDerivedStateFromError(error: unknown) {
    return { error, network: networkFailure(error) };
  }
  componentDidMount() {
    if (!this.props.inPage) return;
    let online = isOnline();
    const stopStatus = subscribeNetworkStatus(() => {
      const now = isOnline();
      // Back online: from offline to online only, so a read that fails again (offline) is not retried;
      // and only for a network failure, so a refusal (403, 500) is not read again by itself.
      if (now && !online && this.state.error !== null && this.state.network) this.retry();
      online = now;
    });
    const stopReadAgain = subscribeReadAgain(() => {
      if (this.state.error !== null) this.retry();
    });
    this.stopListening = () => {
      stopStatus();
      stopReadAgain();
    };
  }
  componentWillUnmount() {
    this.stopListening?.();
  }
  componentDidUpdate(previous: { resetKey?: string }) {
    if (this.state.error !== null && previous.resetKey !== this.props.resetKey) this.retry();
  }
  retry() {
    // The error (with the button that may have the focus) is about to go: the page area keeps the focus.
    const box = this.box.current;
    if (box?.contains(document.activeElement)) box.closest<HTMLElement>("main")?.focus({ preventScroll: true });
    retryFailedRoutes();
    this.props.onRetry();
    this.setState({ error: null, network: false });
  }
  render() {
    if (this.state.error === null) return this.props.children;
    const error = <ReadError ref={this.box} error={asErrorBody(this.state.error)} onRetry={() => this.retry()} inPage={this.props.inPage} />;
    return this.props.frame ? this.props.frame(error) : error;
  }
}

export function ReadError({ error, onRetry, inPage = false, ref }: { error: ApiErrorBody; onRetry(): void; inPage?: boolean; ref?: Ref<HTMLDivElement> }) {
  const t = useT();
  const className = "mx-auto grid max-w-md gap-4 p-8";
  const body = (
    <>
      <ApiErrorMessage error={error} />
      <Button variant="secondary" className="w-fit" onClick={onRetry}>
        {t("ds.retry")}
      </Button>
    </>
  );
  return inPage ? (
    <div ref={ref} className={className} data-testid="page-read-error">
      {body}
    </div>
  ) : (
    <main className={className}>{body}</main>
  );
}
