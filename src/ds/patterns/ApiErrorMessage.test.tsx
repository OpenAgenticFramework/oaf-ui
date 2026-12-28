// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, describe, expect, test, vi } from "vitest";
import { uiError } from "../../api/errors";
import { createI18n } from "../../i18n";
import { ApiErrorBanner, ApiErrorMessage } from "./ApiErrorMessage";
import { ReadError } from "./ErrorBoundary";
import { SecretOnce } from "./SecretOnce";

const wrap = (node: ReactNode, lang: "en" | "es" = "en") => render(<I18nextProvider i18n={createI18n(lang)}>{node}</I18nextProvider>);

const refusal = { error: { code: "agent.not_found", message: "x", message_key: "ui.unknown_error_title", details: {}, request_id: "req_1" } };

afterEach(() => vi.restoreAllMocks());

describe("ApiErrorMessage feedback", () => {
  test("a refusal arrives once and its icon pops, still an alert in the danger tone", () => {
    wrap(<ApiErrorMessage error={refusal} />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveClass("fb-enter");
    expect(alert).toHaveAttribute("data-tone", "danger");
    expect(alert.querySelector("svg")).toHaveClass("fb-pop");
  });

  test("a network failure is the offline variant: amber, WifiOff, and what happens to the person's work", () => {
    wrap(<ApiErrorMessage error={uiError("ui.network_unreachable")} />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveAttribute("data-tone", "offline");
    expect(alert.querySelector("svg")).toHaveClass("lucide-wifi-off", "text-offline");
    expect(alert).toHaveTextContent("The service cannot be reached.");
    expect(alert).toHaveTextContent("What you entered is still here.");
  });

  test("when the browser knows it is offline, it says so plainly", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    wrap(<ApiErrorMessage error={uiError("ui.network_unreachable")} />, "es");
    expect(screen.getByRole("alert")).toHaveTextContent("Estás sin conexión");
  });

  test.each([
    ["agent.setting_unsupported", { setting: "tools[0]", tool_id: "agents.list", tool_name: "List agents" }, "en", "“List agents” works only inside the OAF assistant. Take it out, then try again."],
    ["tool.version_not_found", { node_id: "fetch", tool_id: "agents.list" }, "es", "“agents.list” solo funciona dentro del asistente de OAF."],
  ] as const)("the assistant's own tool is named, whatever code refuses it (%s)", (code, details, lang, words) => {
    wrap(<ApiErrorMessage error={{ error: { code, message: "x", message_key: `errors.${code}`, details: { ...details, reason: "assistant_only" }, request_id: "req_1" } }} />, lang);
    expect(screen.getByRole("alert")).toHaveTextContent(words);
  });

  test("the same code without that reason keeps its own text", () => {
    wrap(<ApiErrorMessage error={{ error: { code: "agent.setting_unsupported", message: "x", message_key: "errors.agent.setting_unsupported", details: { setting: "tools[0]" }, request_id: "req_1" } }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("The chosen engine does not support one of these settings.");
  });

  test("ReadError keeps its alert and Try again", () => {
    wrap(<ReadError error={refusal} onRetry={() => {}} />);
    expect(screen.getByRole("alert")).toHaveClass("fb-enter");
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });
});

describe("ApiErrorBanner feedback", () => {
  test("a page that cannot reach the service: the offline tone and WifiOff, with the usual next step (the service may be down)", () => {
    wrap(<ApiErrorBanner error={uiError("ui.network_unreachable")} />);
    const banner = screen.getByRole("alert");
    expect(banner).toHaveAttribute("data-tone", "offline");
    expect(banner.querySelector("svg")).toHaveClass("lucide-wifi-off");
    expect(banner).toHaveTextContent("If it keeps failing, tell whoever runs OAF");
  });

  test("a refusal: the danger tone, an alert, and the mockup's CircleAlert popping once (not the failure's CircleX)", () => {
    wrap(<ApiErrorBanner error={refusal} />);
    const banner = screen.getByRole("alert");
    expect(banner).toHaveAttribute("data-tone", "danger");
    const icon = banner.querySelector("svg")!;
    expect(icon).toHaveClass("lucide-circle-alert", "text-danger");
    expect(icon).not.toHaveClass("lucide-circle-x");
  });

  test("Copied draws its check", async () => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true });
    wrap(<ApiErrorBanner error={refusal} />);
    await userEvent.click(screen.getByRole("button", { name: "Copy report" }));
    const copied = await screen.findByRole("button", { name: "Copied" });
    const check = copied.querySelector("[data-copied]");
    expect(check).toHaveClass("fb-draw", "text-success");
    expect(check?.querySelector("path")).toHaveAttribute("pathLength", "1");
  });
});

describe("SecretOnce", () => {
  test("in the warning tone (losing it means making a new one), not info nor Needs you's", () => {
    wrap(<SecretOnce secret="whsec_1" onClose={() => {}} />);
    const box = screen.getByRole("alert");
    expect(box).toHaveAttribute("data-tone", "warning");
    expect(box.className).toContain("bg-warning-bg");
    expect(box.className).toContain("border-warning-border");
    expect(box.querySelector("svg")).toHaveClass("text-warning");
    expect(box.className).not.toContain("info");
    expect(box.className).not.toContain("waiting_for_person");
  });
});

describe("ApiErrorMessage next step for an unknown error", () => {
  const unknown = (requestId: string) => ({ error: { code: "x.y", message: "x", message_key: "x.no_words_here", details: {}, request_id: requestId } });

  test("by default: try again, then tell whoever runs OAF; the reference in the ui role, muted, not the caption", () => {
    wrap(<ApiErrorMessage error={unknown("req_9")} />);
    expect(screen.getByTestId("unknown-error-next")).toHaveTextContent(/^Try again\./);
    const reference = screen.getByTestId("unknown-error-reference");
    expect(reference).toHaveClass("text-ui", "text-fg-muted", "font-mono");
    expect(reference).not.toHaveClass("text-xs");
  });

  test("restart: where Start again is the only way on, it never says Try again", () => {
    wrap(<ApiErrorMessage error={unknown("req_9")} nextStep="restart" />);
    expect(screen.getByTestId("unknown-error-next")).toHaveTextContent(/^Choose Start again\./);
    expect(screen.getByRole("alert")).not.toHaveTextContent(/Try again/);
  });

  test("setup: the person installing OAF looks in the service's logs, in both languages and without a reference", () => {
    wrap(<ApiErrorMessage error={unknown("req_9")} nextStep="setup" />);
    expect(screen.getByTestId("unknown-error-next")).toHaveTextContent("Look for this reference in the OAF service's logs, then try again.");
    expect(screen.getByRole("alert")).not.toHaveTextContent(/whoever runs OAF/);
    wrap(<ApiErrorMessage error={unknown("")} nextStep="setup" />, "es");
    expect(screen.getAllByTestId("unknown-error-next")[1]).toHaveTextContent("Revisa en los registros del servicio de OAF qué falló y vuelve a intentarlo.");
  });

  test("a refused download link has its own words: retrying cannot help, so it never says Try again", () => {
    wrap(<ApiErrorMessage error={{ error: { code: "ui.download_link_refused", message: "x", message_key: "ui.download_link_refused", details: {}, request_id: "fil_1" } }} />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Trying again will not help");
    expect(screen.queryByTestId("unknown-error-next")).toBeNull();
  });
});
