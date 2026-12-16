// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** Test helpers for the Connections screens: the page at its address, as the app routes it. */
import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import type { FakeApi } from "../../api/fake";
import { usePath } from "../../shell/router";
import { renderSignedIn } from "../harness";
import Connections from "./Connections";

function Routed() {
  return <Connections path={usePath()} />;
}

/** Renders the Connections screens at `path`, following links and redirects as the app does. */
export async function renderConnections(fake: FakeApi, path = "/connections/services") {
  window.history.replaceState(null, "", path);
  return renderSignedIn(fake, () => <Routed />);
}

/** The page of the connection called `name`, once its heading is on screen. */
export async function connectionPage(name: string) {
  const heading = await screen.findByRole("heading", { level: 1, name });
  return within(heading.closest<HTMLElement>("[data-page]")!);
}

/**
 * Follows a row's name to the connection's page. Every row the person may change links its name there;
 * the row's Settings button is that link too, except on a row whose action is Reconnect (oaf-ui#132).
 */
export async function openSettings(user: UserEvent, name: string) {
  await user.click(await screen.findByRole("link", { name }));
  return connectionPage(name);
}

/** The services list's row for the connection whose name matches `name`, or `null`. */
export function queryRow(name: RegExp): HTMLElement | null {
  const list = screen.queryByRole("list", { name: "Services" });
  if (!list) return null;
  return within(list).queryAllByRole("listitem").find((li) => name.test(li.textContent ?? "")) ?? null;
}

export function getRow(name: RegExp): HTMLElement {
  const row = queryRow(name);
  if (!row) throw new Error(`no row for ${name}`);
  return row;
}

/** {@link getRow}, once the list has it. */
export async function findRow(name: RegExp): Promise<HTMLElement> {
  await screen.findByRole("list", { name: "Services" });
  return waitFor(() => getRow(name));
}
