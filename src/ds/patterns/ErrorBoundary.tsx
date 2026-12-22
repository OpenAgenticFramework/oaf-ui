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
 * page stay. Going to another page leaves the error behind, and the reads are tried again there.
 */
import { QueryErrorResetBoundary } from "@tanstack/react-query";
import { Component, type ReactNode } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useT } from "../../i18n";
import { Button } from "../components/button";
import { ApiErrorMessage } from "./ApiErrorMessage";

/**
 * Catches a failed read below it, and resets the query cache when the person retries. `resetKey`: when it
 * changes (the shell passes the address), a caught error is let go and the reads below are tried again.
 * `inPage`: drawn inside a page area that already is the `main` landmark, so the error is not one of its own.
 */
export function ReadErrorBoundary({ children, resetKey, inPage = false }: { children: ReactNode; resetKey?: string; inPage?: boolean }) {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => (
        <Catcher onRetry={reset} resetKey={resetKey} inPage={inPage}>
          {children}
        </Catcher>
      )}
    </QueryErrorResetBoundary>
  );
}

class Catcher extends Component<{ onRetry(): void; resetKey?: string; inPage: boolean; children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  componentDidUpdate(previous: { resetKey?: string }) {
    if (this.state.error !== null && previous.resetKey !== this.props.resetKey) this.retry();
  }
  retry() {
    this.props.onRetry();
    this.setState({ error: null });
  }
  render() {
    if (this.state.error === null) return this.props.children;
    return <ReadError error={asErrorBody(this.state.error)} onRetry={() => this.retry()} inPage={this.props.inPage} />;
  }
}

export function ReadError({ error, onRetry, inPage = false }: { error: ApiErrorBody; onRetry(): void; inPage?: boolean }) {
  const t = useT();
  const Box = inPage ? "div" : "main";
  return (
    <Box className="mx-auto grid max-w-md gap-4 p-8" data-testid={inPage ? "page-read-error" : undefined}>
      <ApiErrorMessage error={error} />
      <Button variant="secondary" className="w-fit" onClick={onRetry}>
        {t("ds.retry")}
      </Button>
    </Box>
  );
}
