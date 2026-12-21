// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, describe, expect, test, vi } from "vitest";
import { isOnline, reportReadFailure, reportReadSuccess, resetNetworkStatus } from "../../api/networkStatus";
import { createI18n } from "../../i18n";
import { ToastProvider } from "../components/toast";
import { OfflineBanner } from "./OfflineBanner";
import { useResendsWhenBack } from "./offlineResend";
import { useNetworkStatus } from "./useNetworkStatus";

function setBrowserOnline(online: boolean) {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(online);
  act(() => {
    window.dispatchEvent(new Event(online ? "online" : "offline"));
  });
}

const wrap = (node: ReactNode, client = new QueryClient()) =>
  render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={createI18n("en")}>{node}</I18nextProvider>
    </QueryClientProvider>,
  );

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  act(() => resetNetworkStatus());
});

function Probe() {
  const { online } = useNetworkStatus();
  return <p data-testid="probe">{online ? "online" : "offline"}</p>;
}

describe("useNetworkStatus", () => {
  test("follows the browser's online and offline events", () => {
    wrap(<Probe />);
    expect(screen.getByTestId("probe")).toHaveTextContent("online");
    setBrowserOnline(false);
    expect(screen.getByTestId("probe")).toHaveTextContent("offline");
    setBrowserOnline(true);
    expect(screen.getByTestId("probe")).toHaveTextContent("online");
  });

  test("a read that could not reach the service counts as offline until a read gets an answer", () => {
    wrap(<Probe />);
    act(() => reportReadFailure());
    expect(isOnline()).toBe(false);
    expect(screen.getByTestId("probe")).toHaveTextContent("offline");
    act(() => reportReadSuccess());
    expect(screen.getByTestId("probe")).toHaveTextContent("online");
  });

  test("the browser coming back online clears a reported failure", () => {
    wrap(<Probe />);
    act(() => reportReadFailure());
    setBrowserOnline(true);
    expect(screen.getByTestId("probe")).toHaveTextContent("online");
  });
});

describe("OfflineBanner", () => {
  test("draws nothing while online, its polite live region mounted empty and no status of its own", () => {
    wrap(<OfflineBanner />);
    const wrapper = screen.getByTestId("offline-banner");
    expect(wrapper).toHaveAttribute("data-phase", "hidden");
    // Mounted always, it takes no room and never answers a page's own getByRole("status").
    expect(wrapper).toHaveClass("contents");
    expect(screen.queryByRole("status")).toBeNull();
    const live = screen.getByTestId("offline-live");
    expect(live).toHaveAttribute("aria-live", "polite");
    expect(live).toBeEmptyDOMElement();
    expect(screen.queryByText("You're offline")).toBeNull();
  });

  test("offline: the page banner in the offline tone, what happens to the work, a turning refresh icon and Try now; said once", () => {
    wrap(<OfflineBanner />);
    setBrowserOnline(false);
    const banner = document.querySelector('[data-tone="offline"]');
    expect(banner).toHaveTextContent("You're offline");
    expect(banner).toHaveTextContent("Changes you make while offline may need to be done again when the connection is back.");
    expect(banner).not.toHaveTextContent("sent when the connection is back");
    // A standing note, not a live region: the live region says it, once.
    expect(banner).toHaveAttribute("role", "note");
    expect(banner?.querySelector("[data-reconnecting]")).toHaveClass("fb-spin-slow");
    expect(screen.getByRole("button", { name: "Try now" })).toBeVisible();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByTestId("offline-live")).toHaveTextContent("You're offline.");
  });

  test("offline on a screen that sends its changes again by itself: they are saved when the connection is back", () => {
    function Resends({ active = true }: { active?: boolean }) {
      useResendsWhenBack(active);
      return null;
    }
    const { rerender } = wrap(
      <>
        <OfflineBanner />
        <Resends />
      </>,
    );
    setBrowserOnline(false);
    const banner = document.querySelector('[data-tone="offline"]');
    expect(banner).toHaveTextContent("Your changes are saved when the connection is back.");
    expect(banner).not.toHaveTextContent("done again");
    expect(screen.getByTestId("offline-live")).toHaveTextContent("You're offline. Your changes are saved when the connection is back.");
    // The screen leaves (or stops re-sending): the default, honest wording is back.
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <I18nextProvider i18n={createI18n("en")}>
          <OfflineBanner />
          <Resends active={false} />
        </I18nextProvider>
      </QueryClientProvider>,
    );
    expect(document.querySelector('[data-tone="offline"]')).toHaveTextContent("may need to be done again");
  });

  test("the Spanish wording says the same two things", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <I18nextProvider i18n={createI18n("es")}>
          <OfflineBanner />
        </I18nextProvider>
      </QueryClientProvider>,
    );
    setBrowserOnline(false);
    expect(document.querySelector('[data-tone="offline"]')).toHaveTextContent("Si haces cambios sin conexión, es posible que tengas que repetirlos cuando vuelva la conexión.");
  });

  test("Try now reads the page's data again, busy meanwhile", async () => {
    const client = new QueryClient();
    let finish: () => void = () => {};
    const refetch = vi.spyOn(client, "refetchQueries").mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
    wrap(<OfflineBanner />, client);
    setBrowserOnline(false);
    await userEvent.click(screen.getByRole("button", { name: "Try now" }));
    expect(refetch).toHaveBeenCalledWith({ type: "active" });
    expect(screen.getByRole("button", { name: "Checking" })).toHaveAttribute("aria-busy", "true");
    await act(async () => finish());
    expect(screen.getByRole("button", { name: "Try now" })).not.toHaveAttribute("aria-busy");
  });

  test("back online: a success toast with its check says it, the offline banner leaves", async () => {
    wrap(
      <ToastProvider>
        <OfflineBanner backOnline="toast" />
      </ToastProvider>,
    );
    setBrowserOnline(false);
    setBrowserOnline(true);
    const toast = await screen.findByText("Back online", { selector: "li *" });
    const root = toast.closest("li")!;
    expect(root).toHaveAttribute("data-tone", "success");
    expect(root.querySelector('[data-testid="toast-icon-tile"] [data-cue="draw"]')).not.toBeNull();
    // Said by the toast, not again by the banner's live region; no banner for it.
    expect(screen.getByTestId("offline-live")).toBeEmptyDOMElement();
    expect(document.querySelector('.oaf-notice[data-tone="online"]')).toBeNull();
    expect(screen.getByTestId("offline-banner")).toHaveAttribute("data-phase", "hidden");
  });

  test("back online without a toast provider: Back online in the success tone is said, then leaves by itself", () => {
    vi.useFakeTimers();
    wrap(<OfflineBanner />);
    setBrowserOnline(false);
    setBrowserOnline(true);
    expect(screen.getByTestId("offline-banner")).toHaveAttribute("data-phase", "back");
    const back = document.querySelector('[data-tone="online"]');
    expect(back).toHaveTextContent("Back online");
    expect(screen.getByTestId("offline-live")).toHaveTextContent("Back online");
    act(() => vi.advanceTimersByTime(5000));
    act(() => vi.advanceTimersByTime(200));
    expect(document.querySelector('[data-tone="online"]')).toBeNull();
    expect(document.querySelector('[data-tone="offline"]')).toBeNull();
  });

  test("an onTryNow of the caller's replaces the default", async () => {
    const onTryNow = vi.fn();
    wrap(<OfflineBanner onTryNow={onTryNow} />);
    setBrowserOnline(false);
    await userEvent.click(screen.getByRole("button", { name: "Try now" }));
    expect(onTryNow).toHaveBeenCalledOnce();
  });
});
