// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi, type FakeMe } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import Settings from "../settings/Settings";
import { formatUsd } from "./money";
import Usage, { periodStart, totalsOf } from "./Usage";

afterEach(async () => {
  vi.useRealTimers();
  await i18n.changeLanguage("en");
});

function fakeAs(role: FakeMe["role"]): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role };
  return fake;
}

/** A workspace with an agent's calls on two versions, a workflow's call, a key test and an old call. */
function seeded() {
  const fake = fakeAs("admin");
  const anthropic = fake.addProvider({ kind: "anthropic", name: "Anthropic prod", status: "ok" });
  const openai = fake.addProvider({ kind: "openai", name: "OpenAI spare", status: "ok" });
  const agent = fake.publishAgent({ name: "Report bot" });
  const now = new Date().toISOString();
  fake.plantUsage({ provider_id: anthropic.id, version_ref: `agent:${agent.id}:1`, at: now, input_tokens: 12_000, output_tokens: 3_400, cached_tokens: 2_000, estimated_cost: "0.1" });
  fake.plantUsage({ provider_id: anthropic.id, version_ref: `agent:${agent.id}:2`, at: now, input_tokens: 8_500, output_tokens: 1_250, estimated_cost: "0.2" });
  fake.plantUsage({ provider_id: openai.id, version_ref: `agent:${agent.id}:2`, at: now, input_tokens: 900, output_tokens: 300, estimated_cost: null });
  fake.plantUsage({ provider_id: openai.id, version_ref: `workflow:wf_${"b".repeat(32)}:1`, at: now, input_tokens: 2_000, output_tokens: 500, estimated_cost: "0.0042" });
  fake.plantUsage({ provider_id: anthropic.id, version_ref: null, at: now, input_tokens: 10, output_tokens: 1, estimated_cost: "0.000045" });
  fake.plantUsage({ provider_id: anthropic.id, version_ref: `agent:${agent.id}:1`, at: new Date(Date.now() - 40 * 86_400_000).toISOString(), input_tokens: 5_000, output_tokens: 1_000, estimated_cost: "1.5" });
  return { fake, agent, anthropic, openai };
}

const n = (v: number) => new Intl.NumberFormat("en").format(v);

/** The cells of a row as text, first cell aside. */
function figures(row: HTMLElement): string[] {
  return within(row)
    .getAllByRole("cell")
    .slice(1)
    .map((c) => c.textContent ?? "");
}

test("usage_by_agent_matches_api_totals", async () => {
  const { fake, agent } = seeded();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Usage />);

  await user.click(await screen.findByRole("tab", { name: "By agent" }));
  const table = await screen.findByRole("table", { name: "Usage by agent version" });
  const api = fake.usageRows("agent", periodStart("month"));
  // The API's rows: one per published version, this month only; no workflow, no key test.
  expect(api.map((r) => r.key)).toEqual([`agent:${agent.id}:1`, `agent:${agent.id}:2`]);

  const body = within(table).getAllByRole("rowgroup")[1];
  const rows = within(body).getAllByRole("row");
  expect(rows).toHaveLength(api.length);
  api.forEach((r, i) => {
    expect(rows[i]).toHaveAttribute("data-usage-key", r.key);
    expect(figures(rows[i]).slice(0, 4)).toEqual([n(r.calls), n(r.input_tokens), n(r.output_tokens), n(r.cached_tokens)]);
    expect(figures(rows[i])[4]).toContain(formatUsd(r.estimated_spend, "en"));
  });
  // Named through M6, with the version beside it.
  expect(within(rows[0]).getByRole("link", { name: "Report bot" })).toHaveAttribute("href", `/agents/${agent.id}`);
  expect(rows[0]).toHaveTextContent("Version 1");
  expect(rows[1]).toHaveTextContent("Version 2");
  // The unpriced call on version 2 is said, and adds nothing.
  expect(rows[1]).toHaveTextContent("Not priced: 1");

  // The totals row is the API rows' sum, worked out here on its own rather than by the screen's code.
  const sum = (f: (r: (typeof api)[number]) => number) => api.reduce((acc, r) => acc + f(r), 0);
  const foot = table.querySelector("[data-usage-total]") as HTMLElement;
  expect(figures(foot)).toEqual([n(sum((r) => r.calls)), n(sum((r) => r.input_tokens)), n(sum((r) => r.output_tokens)), n(sum((r) => r.cached_tokens)), formatUsd("0.3", "en")]);
  expect(totalsOf(api).estimated_spend).toBe("0.3");
  expect(screen.getByText(/Only agent runs are listed here/)).toBeVisible();
  expect(fake.requestsTo("/v1/usage").some((r) => r.query.get("group_by") === "agent" && r.query.get("from") === periodStart("month"))).toBe(true);
});

test("by provider accounts for every call, the key test and the workflow included", async () => {
  const { fake, anthropic, openai } = seeded();
  await renderSignedIn(fake, () => <Usage />);

  const table = await screen.findByRole("table", { name: "Usage by provider" });
  const rows = within(within(table).getAllByRole("rowgroup")[1]).getAllByRole("row");
  expect(rows.map((r) => r.getAttribute("data-usage-key"))).toEqual([anthropic.id, openai.id]);
  // Named from the providers list, which arrives on its own read.
  await waitFor(() => expect(rows[0]).toHaveTextContent("Anthropic prod"));
  expect(rows[1]).toHaveTextContent("OpenAI spare");
  const foot = table.querySelector("[data-usage-total]") as HTMLElement;
  // Five calls this month: the agent's three, the workflow's and the key test.
  expect(figures(foot)[0]).toBe("5");
  expect(figures(foot)[4]).toBe(formatUsd("0.304245", "en"));
  expect(screen.getByText(/Calls that could not be priced: 1\./)).toBeVisible();
});

test("all time reaches the old call, and by day names each UTC day", async () => {
  const { fake } = seeded();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Usage />);

  await screen.findByRole("table", { name: "Usage by provider" });
  await user.click(screen.getByRole("combobox", { name: "Time range" }));
  await user.click(await screen.findByRole("option", { name: "All time" }));
  await user.click(screen.getByRole("tab", { name: "By day" }));
  const table = await screen.findByRole("table", { name: "Usage by day (UTC)" });
  const rows = within(within(table).getAllByRole("rowgroup")[1]).getAllByRole("row");
  expect(rows).toHaveLength(2);
  const api = fake.usageRows("day");
  expect(rows.map((r) => r.getAttribute("data-usage-key"))).toEqual(api.map((r) => r.key));
  expect(rows[0].querySelector("time")).toHaveAttribute("dateTime", api[0].key);
  // No bound is sent for all time.
  expect(fake.requestsTo("/v1/usage").filter((r) => r.query.get("group_by") === "day").every((r) => r.query.get("from") === null)).toBe(true);
});

test("soft_limit_banner_after_passing", async () => {
  const { fake, anthropic } = seeded();
  // This month's spend is 0.304245: under the limit, nothing is said.
  fake.spendLimits = [{ period: "month", amount: "0.500000", currency: "USD" }];
  const first = await renderSignedIn(fake, () => <Usage />);
  await screen.findByRole("table", { name: "Usage by provider" });
  await waitFor(() => expect(fake.requestsTo("/v1/usage").some((r) => r.query.get("from") === periodStart("month"))).toBe(true));
  expect(screen.queryByTestId("soft-limit-banner-month")).toBeNull();
  first.unmount();

  // One more call takes the month to exactly the limit: reaching it is passing it, as M4 decides.
  fake.plantUsage({ provider_id: anthropic.id, estimated_cost: "0.195755" });
  await renderSignedIn(fake, () => <Usage />);
  const banner = await screen.findByTestId("soft-limit-banner-month");
  expect(banner).toHaveAttribute("role", "status");
  // A warning, in the warning tone (feedback states, F-046), not the running tone.
  expect(banner).toHaveAttribute("data-tone", "warning");
  expect(banner).toHaveTextContent("This month's soft spend limit was passed");
  expect(banner).toHaveTextContent(`Estimated spend this month (UTC) is ${formatUsd("0.5", "en")}, which reaches the soft limit of ${formatUsd("0.5", "en")}.`);
  expect(banner).toHaveTextContent("Nothing was stopped");
  expect(banner).toHaveTextContent("Calls that could not be priced: 1.");
  // An admin can go and choose who is emailed about it.
  expect(within(banner).getByRole("link", { name: "Choose who gets an email about this" })).toHaveAttribute("href", "/settings/alerts");
});

test("a daily limit is totalled from the start of the UTC day", async () => {
  const { fake } = seeded();
  fake.spendLimits = [{ period: "day", amount: "0.300000", currency: "USD" }];
  await renderSignedIn(fake, () => <Usage />);
  expect(await screen.findByTestId("soft-limit-banner-day")).toHaveTextContent("Today's soft spend limit was passed");
  expect(fake.requestsTo("/v1/usage").some((r) => r.query.get("from") === periodStart("day"))).toBe(true);
});

test("the banner speaks Spanish with Spanish money", async () => {
  const { fake } = seeded();
  fake.spendLimits = [{ period: "month", amount: "0.100000", currency: "USD" }];
  await i18n.changeLanguage("es");
  await renderSignedIn(fake, () => <Usage />);
  const banner = await screen.findByTestId("soft-limit-banner-month");
  expect(banner).toHaveTextContent("Superaste el límite de gasto suave de este mes");
  expect(banner.textContent).toContain(formatUsd("0.304245", "es"));
  expect(formatUsd("0.304245", "es")).toMatch(/^0,3042\sUS\$$/);
});

test("a refused usage read is shown, not an empty table", async () => {
  const fake = fakeAs("admin");
  fake.failNext("GET", "/v1/usage", 503, "platform.unavailable");
  await renderSignedIn(fake, () => <Usage />);
  expect(await screen.findByRole("alert")).toHaveTextContent("The service is not available right now.");
  expect(screen.queryByText("No usage in this period.")).toBeNull();
});

test("no usage says so", async () => {
  await renderSignedIn(fakeAs("owner"), () => <Usage />);
  expect(await screen.findByText("No usage in this period.", undefined, { timeout: 5_000 })).toBeVisible();
  // Two renders, a clock move and a re-read each: given room on a loaded shared runner.
}, 20_000);

test("workspace settings link to Usage for an admin and not for a builder, whose address opens General", async () => {
  const admin = await renderSignedIn(fakeAs("admin"), () => <Settings path="/settings" />);
  const sections = await screen.findByRole("navigation", { name: "Settings sections" });
  expect(within(sections).getByRole("link", { name: "Usage" })).toHaveAttribute("href", "/settings/usage");
  admin.unmount();

  const builder = fakeAs("builder");
  await renderSignedIn(builder, () => <Settings path="/settings/usage" />);
  expect(await screen.findByRole("heading", { name: "Workspace settings" })).toBeVisible();
  expect(screen.getByRole("link", { name: "General" })).toHaveAttribute("aria-current", "page");
  expect(screen.queryByRole("link", { name: "Usage" })).toBeNull();
  expect(builder.requestsTo("/v1/usage")).toEqual([]);
});

test("last 30 days is exactly thirty times twenty-four hours back, not since a midnight", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-18T15:42:07.123Z"));
  const { fake } = seeded();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Usage />);

  await screen.findByRole("table", { name: "Usage by provider" });
  await user.click(screen.getByRole("combobox", { name: "Time range" }));
  await user.click(await screen.findByRole("option", { name: "Last 30 days" }));
  await waitFor(() => expect(fake.requestsTo("/v1/usage").some((r) => r.query.get("from") === "2026-10-19T15:42:07.123Z")).toBe(true), { timeout: 5_000 });
}, 20_000);

test("a page left open over the month's end measures the new month, and the old banner goes", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-30T23:59:00Z"));
  const { fake } = seeded();
  fake.spendLimits = [{ period: "month", amount: "0.100000", currency: "USD" }];
  await renderSignedIn(fake, () => <Usage />);
  expect(await screen.findByTestId("soft-limit-banner-month", undefined, { timeout: 5_000 })).toBeVisible();

  // December: nothing spent yet. The tab comes back into view after midnight UTC.
  vi.setSystemTime(new Date("2026-12-01T00:00:30Z"));
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await waitFor(() => expect(screen.queryByTestId("soft-limit-banner-month")).toBeNull(), { timeout: 5_000 });
  const decemberReads = fake.requestsTo("/v1/usage").filter((r) => r.query.get("from") === "2026-12-01T00:00:00.000Z");
  // Both the banner's total and the table's "this month" now start on the 1st of December.
  expect(decemberReads.length).toBeGreaterThanOrEqual(2);
  expect(await screen.findByText("No usage in this period.", undefined, { timeout: 5_000 })).toBeVisible();
  // Two renders, a clock move and a re-read each: given room on a loaded shared runner.
}, 20_000);
