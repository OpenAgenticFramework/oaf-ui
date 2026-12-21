// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Operator console → Maintenance in a real browser (P2-9e, oaf-ui#8): the last upgrade check, what
 * would break in plain words, and the commands — against `FakeApi` through the development harness.
 *
 * `?operator` makes the signed-in person the installation operator **without** a recent second
 * factor, so the first read is answered `auth.step_up_required` and the shell asks for a code, as
 * `require_operator(recent_second_factor=True)` does on the real service.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const CODE = "123456";

/**
 * Opens Maintenance as the operator and answers the step-up its first read asks for.
 *
 * The navigation is looked for **after** the code, not before: the step-up dialog is modal, so
 * whenever it wins the race to draw, the rest of the page is hidden from the accessibility tree and
 * "the navigation is visible" is not yet true.
 */
async function visit(page: Page, query: string) {
  await page.goto(`${HARNESS}?screens&operator&at=${encodeURIComponent("/operator/maintenance")}${query}`);
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Code").fill(CODE);
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
}

test("operator_sees_what_would_break_before_upgrade", async ({ page }) => {
  await visit(page, "&upgrade_check=failed&theme=light");

  await expect(page.getByRole("heading", { name: "Server", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Server sections" }).getByRole("link", { name: "Maintenance" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("Did not pass")).toBeVisible();
  const broken = page.getByRole("list", { name: "What would break" }).locator("li");
  await expect(broken).toHaveText([
    "Not enough free space on the database volume: 1,048,576 bytes free, 4,194,304 needed.",
    // The report lacked the module: the sentence closes the hole rather than show `({module})`.
    "Migrating the copy failed at step migrate.",
    "Safety check finding: m03_vault.keys has no pinned policy",
  ]);

  // The way on is a command to run on the host; the upgrade itself is refused until a check passes.
  await expect(page.getByText(/^oaf-admin upgrade-check --to 0\.3\.0 /)).toBeVisible();
  await expect(page.getByText(/^oaf-admin rollback --project /)).toBeVisible();
  await expect(page.getByText(/^oaf-admin upgrade --to /)).toHaveCount(0);
  // Nothing on this page starts, retries or rolls back anything — it is read-only. The isolation
  // check is run on Platform health, and only there (oaf-ui#109): this page links to it.
  await expect(page.locator("#main").getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Run it on Health" })).toHaveAttribute("href", "/operator/health");
});

test("a passing check shows the upgrade command, and the entry is in the navigation", async ({ page }) => {
  await visit(page, "&upgrade_check=passed&theme=light");

  await expect(page.getByText("Passed", { exact: true })).toBeVisible();
  await expect(page.getByText(/^oaf-admin upgrade --to 0\.3\.0 --out /)).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Server" })).toHaveAttribute("aria-current", "page");
});

test("Server is not in the navigation of somebody who is not the operator", async ({ page }) => {
  await page.goto(`${HARNESS}?screens&at=/`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Server" })).toHaveCount(0);
});

test("somebody who is not the operator who opens the maintenance address gets the not-found page, and nothing is read", async ({ page }) => {
  await page.goto(`${HARNESS}?screens&upgrade_check=failed&at=${encodeURIComponent("/operator/maintenance")}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  // What any path outside somebody's navigation gives: the not-found page, not a silent fall to Home.
  await expect(page.getByRole("heading", { name: "We can't find this page", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Server" })).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Confirm it's you" })).toHaveCount(0);
  await expect(page.getByText("Did not pass")).toHaveCount(0);
  // The session reads did happen (so the list is live), and the upgrade check was never asked for.
  const calls = await page.evaluate(() => (window as unknown as { __oafRequests(): string[] }).__oafRequests());
  expect(calls.length).toBeGreaterThan(0);
  expect(calls.filter((c) => c.includes("/v1/operator/upgrade-check"))).toEqual([]);
});

test("operator_runs_the_isolation_check_and_reads_each_problem", async ({ page }) => {
  // The same check setup step 6 runs, offered after the install on Platform health — for a host
  // whose Docker, network or box image changed since. Nothing runs until the operator asks: it
  // starts containers. Maintenance leads there.
  await visit(page, "&runner=box_reached_host&theme=light");
  await page.getByRole("link", { name: "Run it on Health" }).click();
  await expect(page.getByRole("navigation", { name: "Server sections" }).getByRole("link", { name: "Health" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("This check has not run since you opened this page.")).toBeVisible();
  const calls = await page.evaluate(() => (window as unknown as { __oafRequests(): string[] }).__oafRequests());
  expect(calls.filter((c) => c.includes("/v1/setup/runner-check"))).toEqual([]);

  await page.getByRole("button", { name: "Run the check", exact: true }).click();
  await expect(page.getByRole("list", { name: "What needs fixing" }).locator("li")).toHaveText(["A test box reached this host."]);

  // The host is fixed and the check run again: the pass replaces the list rather than joining it.
  await page.evaluate(() => (window as unknown as { __oafSetRunnerProblems(codes: string[]): void }).__oafSetRunnerProblems([]));
  await page.getByRole("button", { name: "Run the check again" }).click();
  await expect(page.getByText("Isolation works.")).toBeVisible();
  await expect(page.getByRole("list", { name: "What needs fixing" })).toHaveCount(0);
});

test("test_every_screen_passes_axe (maintenance: failed, passed, none yet)", async ({ page }) => {
  test.setTimeout(120_000);
  for (const theme of ["light", "dark"] as const) {
    for (const [query, ready] of [
      ["&upgrade_check=failed", "Did not pass"],
      ["&upgrade_check=passed", "Passed"],
      ["", "No upgrade check yet"],
    ] as const) {
      await visit(page, `${query}&theme=${theme}`);
      await expect(page.getByText(ready, { exact: true })).toBeVisible();
      await inTheme(page, theme);
      await settled(page);
      expect(await axe(page), `${theme} /operator/maintenance${query}`).toEqual([]);
    }
  }
});

// ---- P2-10c: platform health, telemetry, and Settings → Alerts --------------------------------

/** Opens an operator page and answers the step-up its first read asks for (as `visit` above). */
async function visitOperator(page: Page, path: string, query: string) {
  await page.goto(`${HARNESS}?screens&operator&at=${encodeURIComponent(path)}${query}`);
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Code").fill(CODE);
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
}

/** The value beside `label` inside the section headed `card`. */
function fact(page: Page, card: string, label: string) {
  return page.getByRole("region", { name: card }).locator("dt", { hasText: label }).locator("xpath=following-sibling::dd[1]");
}

test("operator_health_shows_runner_capacity_queue_and_failing_boxes", async ({ page }) => {
  await visitOperator(page, "/operator/health", "&theme=light");

  await expect(page.getByRole("navigation", { name: "Server sections" }).getByRole("link", { name: "Health" })).toHaveAttribute("aria-current", "page");
  await expect(fact(page, "Runners", "Box capacity")).toHaveText("8");
  await expect(fact(page, "Runners", "Boxes running")).toHaveText("3");
  await expect(fact(page, "Runners", "Failing boxes")).toHaveText("1");
  await expect(fact(page, "Run queue", "Runs waiting")).toHaveText("4");
  await expect(fact(page, "Run queue", "Oldest wait")).toHaveText("95 seconds");
  await expect(page.getByRole("list", { name: "Needs attention" })).toContainText("Some egress allowlist entries are reachable from every workspace.");
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Server" })).toHaveAttribute("aria-current", "page");
});

test("a health report nobody could fill reads Not reported, never zero", async ({ page }) => {
  await visitOperator(page, "/operator/health", "&health=unreported&theme=light");

  await expect(fact(page, "Runners", "Box capacity")).toHaveText("Not reported");
  await expect(fact(page, "Runners", "Failing boxes")).toHaveText("Not reported");
  await expect(fact(page, "Run queue", "Runs waiting")).toHaveText("Not reported");
  await expect(fact(page, "Run queue", "Oldest wait")).toHaveText("Not reported");
  await expect(fact(page, "Housekeeping", "Overdue file purges")).toHaveText("Not reported");
});

test("operator_sets_telemetry_endpoint_without_any_secret_field", async ({ page }) => {
  await visitOperator(page, "/operator/telemetry", "&theme=light");

  const main = page.locator("#main");
  await expect(page.getByLabel("Endpoint")).toBeVisible();
  // Three controls, and no header, token, password or secret field anywhere on the page.
  await expect(main.locator('input:visible, textarea:visible, [role="combobox"]')).toHaveCount(3);
  await expect(main.locator('input[type="password"]')).toHaveCount(0);
  await expect(main.getByLabel(/header|token|secret|password/i)).toHaveCount(0);
  await expect(page.getByText(/Do not put a username, password, token or query string in it/)).toBeVisible();

  await page.getByRole("checkbox", { name: "Export telemetry" }).check();
  await page.getByLabel("Endpoint").fill("https://user:pw@collector:4318");
  await expect(page.getByText(/This address carries a username, password, query or fragment/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();

  await page.getByLabel("Endpoint").fill("http://otel-collector:4318");
  await page.getByRole("combobox", { name: "Protocol" }).click();
  await page.getByRole("option", { name: "HTTP (protobuf)" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved. Each service picks this up when it next starts.")).toBeVisible();
  const calls = await page.evaluate(() => (window as unknown as { __oafRequests(): string[] }).__oafRequests());
  expect(calls.filter((c) => c === "PUT /v1/operator/telemetry")).toHaveLength(1);
});

test("admin_creates_watcher_stopped_email_rule", async ({ page }) => {
  // The owner reaches Alerts from workspace settings; an admin and up holds `alert_rule.manage`.
  await page.goto(`${HARNESS}?screens&at=/settings&theme=light`);
  await page.getByRole("link", { name: "Alerts" }).click();
  await expect(page.getByRole("link", { name: "Alerts" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Rules", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Add a rule" }).click();
  await page.getByRole("combobox", { name: "When" }).click();
  await page.getByRole("option", { name: "A watcher stopped" }).click();
  await page.getByLabel("Only for (optional)").fill(`trg_${"ab".repeat(16)}`);
  await expect(page.getByText(/^Sent by email\./)).toBeVisible();
  await page.getByRole("checkbox", { name: "Owner" }).uncheck();
  await page.getByRole("button", { name: "Create rule" }).click();

  const row = page.getByRole("table", { name: "Alert rules in this workspace" }).getByRole("row").nth(1);
  await expect(row).toContainText("A watcher stopped");
  await expect(row).toContainText("Email: Admin");
  await expect(row).toContainText(`trg_${"ab".repeat(16)}`);
});

test("a builder has no Alerts in settings, and its address reads nothing", async ({ page }) => {
  await page.goto(`${HARNESS}?screens&role=builder&at=/settings/alerts`);
  await expect(page.getByRole("heading", { name: "Workspace settings", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Alerts" })).toHaveCount(0);
  const calls = await page.evaluate(() => (window as unknown as { __oafRequests(): string[] }).__oafRequests());
  expect(calls.filter((c) => c.includes("/v1/alert"))).toEqual([]);
});

test("test_every_screen_passes_axe (health, telemetry, alerts)", async ({ page }) => {
  test.setTimeout(240_000);
  for (const theme of ["light", "dark"] as const) {
    for (const [path, query, ready] of [
      ["/operator/health", "", "Needs attention"],
      ["/operator/health", "&health=unreported", "Box capacity"],
      ["/operator/telemetry", "&telemetry=on", "OpenTelemetry export"],
    ] as const) {
      await visitOperator(page, path, `${query}&theme=${theme}`);
      await expect(page.getByText(ready, { exact: true })).toBeVisible();
      await inTheme(page, theme);
      await settled(page);
      expect(await axe(page), `${theme} ${path}${query}`).toEqual([]);
    }
    await page.goto(`${HARNESS}?screens&alert_rules&at=/settings/alerts&theme=${theme}`);
    await expect(page.getByRole("table", { name: "Alerts raised in this workspace, newest first" })).toBeVisible();
    await page.getByRole("button", { name: "Add a rule" }).click();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /settings/alerts`).toEqual([]);
  }
});
