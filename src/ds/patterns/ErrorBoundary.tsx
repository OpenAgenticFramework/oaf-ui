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
 */
import { QueryErrorResetBoundary } from "@tanstack/react-query";
import { Component, type ReactNode } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useT } from "../../i18n";
import { Button } from "../components/button";
import { ApiErrorMessage } from "./ApiErrorMessage";

/** Catches a failed read below it, and resets the query cache when the person retries. */
export function ReadErrorBoundary({ children }: { children: ReactNode }) {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => <Catcher onRetry={reset}>{children}</Catcher>}
    </QueryErrorResetBoundary>
  );
}

class Catcher extends Component<{ onRetry(): void; children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  render() {
    if (this.state.error === null) return this.props.children;
    return (
      <ReadError
        error={asErrorBody(this.state.error)}
        onRetry={() => {
          this.props.onRetry();
          this.setState({ error: null });
        }}
      />
    );
  }
}

export function ReadError({ error, onRetry }: { error: ApiErrorBody; onRetry(): void }) {
  const t = useT();
  return (
    <main className="mx-auto grid max-w-md gap-4 p-8">
      <ApiErrorMessage error={error} />
      <Button variant="secondary" className="w-fit" onClick={onRetry}>
        {t("ds.retry")}
      </Button>
    </main>
  );
}
