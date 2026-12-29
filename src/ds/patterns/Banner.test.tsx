// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { describe, expect, test, vi } from "vitest";
import { createI18n } from "../../i18n";
import { TechnicalLevelContext, type TechnicalLevel } from "../technicalLevel";
import { ApiErrorBanner } from "./ApiErrorMessage";
import { Banner } from "./Banner";

const i18n = createI18n("en");

function wrap(node: ReactNode, level: TechnicalLevel = "non-technical") {
  return (
    <I18nextProvider i18n={i18n}>
      <TechnicalLevelContext.Provider value={level}>{node}</TechnicalLevelContext.Provider>
    </I18nextProvider>
  );
}

const failed = (
  <Banner tone="danger" urgent title="The model provider could not be reached." actions={<button type="button">Try again</button>} technical={<pre>code provider.unreachable</pre>}>
    <p>Try again with the same input.</p>
  </Banner>
);

test("test_banner_has_title_next_step_actions_and_folded_technical_details", () => {
  render(wrap(failed));
  const banner = screen.getByRole("alert");
  expect(banner).toHaveAttribute("data-tone", "danger");
  expect(banner).toHaveTextContent("The model provider could not be reached.");
  expect(banner).toHaveTextContent("Try again with the same input.");
  expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  const details = screen.getByTestId("banner-technical");
  expect(details).not.toHaveAttribute("open");
  expect(details.querySelector("summary")).toHaveTextContent("Show technical details");
});

test("test_banner_technical_details_open_by_default_at_the_technical_level", () => {
  const { rerender } = render(wrap(failed, "non-technical"));
  expect(screen.getByTestId("banner-technical")).not.toHaveAttribute("open");
  // The profile's level arrives after the page mounted.
  rerender(wrap(failed, "technical"));
  const details = screen.getByTestId("banner-technical");
  expect(details).toHaveAttribute("open");
  expect(details.querySelector("summary")).toHaveTextContent("Technical details");
});

test("test_banner_is_a_status_unless_work_is_blocked_and_never_colour_alone", () => {
  render(wrap(<Banner title="You are offline.">Changes are kept here and saved when you are back.</Banner>));
  const banner = screen.getByRole("status");
  expect(banner).toHaveAttribute("data-tone", "info");
  expect(banner.querySelector("svg")).not.toBeNull();
  expect(screen.queryByTestId("banner-technical")).toBeNull();
});

test("a standing note is a note, not a live region; urgent still wins", () => {
  const { rerender } = render(wrap(<Banner note tone="warning" title="Keep the passphrase safe." />));
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.getByRole("note")).toHaveTextContent("Keep the passphrase safe.");
  rerender(wrap(<Banner note urgent tone="danger" title="Lost." />));
  expect(screen.getByRole("alert")).toHaveTextContent("Lost.");
});

test("test_api_error_banner_shows_the_message_the_next_step_and_the_reference_as_technical_detail", async () => {
  const user = userEvent.setup();
  render(wrap(<ApiErrorBanner error={{ error: { code: "auth.forbidden", message: "x", message_key: "errors.auth.forbidden", details: {}, request_id: "req_42" } }} />));
  const banner = screen.getByRole("alert");
  expect(banner.querySelector("p.font-semibold")?.textContent).toBe(i18n.t("errors.auth.forbidden"));
  expect(banner).toHaveTextContent(i18n.t("ds.banner.next_step"));
  expect(screen.getByRole("button", { name: "Copy report" })).toBeVisible();
  const details = screen.getByTestId("banner-technical");
  expect(details).not.toHaveAttribute("open");
  await user.click(screen.getByText("Show technical details"));
  expect(details).toHaveAttribute("open");
  expect(details).toHaveTextContent(/code\s+auth\.forbidden/);
  expect(details).toHaveTextContent(/reference\s+req_42/);
});

// oaf-ui#140: a run id is one long word; it ran past the banner's right edge, in the title.
const LONG_REFERENCE = `run_${"01a27b880c457a408c988246caa36843".repeat(3)}`;

test("test_api_error_banner_keeps_an_unknown_errors_reference_out_of_the_title_and_in_the_technical_layer", async () => {
  const user = userEvent.setup();
  render(wrap(<ApiErrorBanner error={{ error: { code: "run.something_new", message: "x", message_key: "errors.run.something_new", details: {}, request_id: LONG_REFERENCE } }} />));
  const banner = screen.getByRole("alert");
  expect(banner.querySelector("p.font-semibold")?.textContent).toBe("This could not be completed.");
  expect(banner.querySelector("p.font-semibold")?.textContent).not.toContain(LONG_REFERENCE);
  await user.click(screen.getByText("Show technical details"));
  expect(screen.getByTestId("banner-technical")).toHaveTextContent(new RegExp(`reference\\s+${LONG_REFERENCE}`));
});

test("test_banner_wraps_long_unbroken_words_in_its_title_body_and_technical_layer", () => {
  render(
    wrap(
      <Banner tone="danger" urgent title={`Failed at ${LONG_REFERENCE}`} technical={<p>{LONG_REFERENCE}</p>}>
        <p>{LONG_REFERENCE}</p>
      </Banner>,
    ),
  );
  const banner = screen.getByRole("alert");
  // jsdom lays nothing out: the wrap is the content column's class (overflow-wrap: anywhere, min-width: 0), which
  // title, body and technical layer inherit; e2e/banner-overflow.spec.ts measures it in a browser.
  const column = banner.querySelector("p.font-semibold")!.parentElement!;
  expect(column).toHaveClass("min-w-0", "wrap-anywhere");
  expect(column).toContainElement(screen.getByTestId("banner-technical"));
});

describe("feedback states: tones, stripe, gestures and exit", () => {
  const tones = [
    ["info", "text-info", "ring"],
    ["success", "text-success", "draw"],
    ["warning", "text-warning", "tilt"],
    ["danger", "text-danger", "pop"],
    ["activity", "text-activity", "spin"],
    ["offline", "text-offline", "tilt"],
    ["online", "text-success", "draw"],
    ["blocked", "text-blocked", "settle"],
    ["empty", "text-info", "draw"],
  ] as const;

  test.each(tones)("%s: the stripe class, the tone's icon colour and its one gesture", (tone, colour, cue) => {
    render(wrap(<Banner tone={tone} title="Title" />));
    const banner = screen.getByRole("status");
    expect(banner).toHaveAttribute("data-tone", tone);
    expect(banner).toHaveClass("oaf-notice");
    const marked = banner.querySelector(`[data-cue="${cue}"]`);
    expect(marked).not.toBeNull();
    expect(marked?.getAttribute("class")).toContain(colour);
  });

  test("success draws its check: every shape of the icon has pathLength 1 and the svg has fb-draw", () => {
    render(wrap(<Banner tone="success" title="Published v4." />));
    const svg = screen.getByRole("status").querySelector("svg");
    expect(svg).toHaveClass("fb-draw");
    const shapes = svg?.querySelectorAll("path, circle") ?? [];
    expect(shapes.length).toBeGreaterThan(0);
    for (const shape of shapes) expect(shape).toHaveAttribute("pathLength", "1");
  });

  test("activity's turning icon has a static twin of another shape for reduced motion", () => {
    render(wrap(<Banner tone="activity" title="Importing" />));
    const banner = screen.getByRole("status");
    expect(banner.querySelector(".fb-spin")).toHaveClass("motion-reduce:hidden");
    expect(banner.querySelector("[data-static-twin]")).toHaveClass("hidden", "motion-reduce:inline");
  });

  test("info's ring is dropped after 4 s (under reduced motion it is a static ring while on)", () => {
    vi.useFakeTimers();
    try {
      render(wrap(<Banner tone="info" title="Heads up" />));
      const ring = screen.getByRole("status").querySelector('[data-cue="ring"]');
      expect(ring).toHaveClass("fb-ring-once");
      act(() => vi.advanceTimersByTime(4000));
      expect(ring).not.toHaveClass("fb-ring-once");
    } finally {
      vi.useRealTimers();
    }
  });

  test("open=false fades it out (data-state closed), then it is gone", () => {
    vi.useFakeTimers();
    try {
      const view = render(wrap(<Banner open title="Back online" tone="online" />));
      expect(screen.getByRole("status")).toHaveAttribute("data-state", "open");
      view.rerender(wrap(<Banner open={false} title="Back online" tone="online" />));
      expect(screen.getByRole("status")).toHaveAttribute("data-state", "closed");
      act(() => vi.advanceTimersByTime(200));
      expect(screen.queryByRole("status")).toBeNull();
      view.rerender(wrap(<Banner open title="Back online" tone="online" />));
      expect(screen.getByRole("status")).toHaveAttribute("data-state", "open");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("compact: one line in a page's head (the run page's failure, run-1)", () => {
  const compact = (
    <Banner compact tone="danger" urgent title="Failed at published:" actions={<button type="button">Explain</button>} technical={<pre>code provider.unreachable</pre>}>
      <p>the model provider could not be reached.</p>
    </Banner>
  );

  test("the title and the body read as one sentence, the actions and Details at the end of the line", () => {
    render(wrap(compact));
    const banner = screen.getByRole("alert");
    expect(banner).toHaveAttribute("data-compact");
    expect(banner).toHaveTextContent("Failed at published: the model provider could not be reached.");
    expect(banner.querySelector("p.font-semibold")).toHaveTextContent("Failed at published:");
    const details = screen.getByRole("button", { name: "Details" });
    expect(details).toHaveAttribute("aria-expanded", "false");
    // The technical layer is out of the line until it is asked for.
    expect(screen.getByTestId("banner-technical")).not.toBeVisible();
  });

  test("Details opens the technical layer under the line, and closes it", async () => {
    const user = userEvent.setup();
    render(wrap(compact));
    const details = screen.getByRole("button", { name: "Details" });
    await user.click(details);
    expect(details).toHaveAttribute("aria-expanded", "true");
    const layer = screen.getByTestId("banner-technical");
    expect(details).toHaveAttribute("aria-controls", layer.id);
    expect(layer).toBeVisible();
    expect(layer).toHaveTextContent("code provider.unreachable");
    await user.click(details);
    expect(layer).not.toBeVisible();
  });

  test("open by default at the technical level", () => {
    render(wrap(compact, "technical"));
    expect(screen.getByRole("button", { name: "Details" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("banner-technical")).toBeVisible();
  });

  test("Spanish: Detalles", async () => {
    const es = createI18n("es");
    render(
      <I18nextProvider i18n={es}>
        <TechnicalLevelContext.Provider value="non-technical">{compact}</TechnicalLevelContext.Provider>
      </I18nextProvider>,
    );
    expect(screen.getByRole("button", { name: "Detalles" })).toBeInTheDocument();
  });

  test("ApiErrorBanner compact: its actions are quiet", () => {
    render(wrap(<ApiErrorBanner compact error={{ error: { code: "provider.unreachable", message_key: "errors.provider.unreachable" } } as never} />));
    expect(screen.getByRole("button", { name: "Copy report" })).not.toHaveClass("border");
    expect(screen.getByRole("button", { name: "Details" })).toBeInTheDocument();
  });
});
