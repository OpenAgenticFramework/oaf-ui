// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** Test helpers for the Connections screens: the page at its address, as the app routes it. */
import { screen, within } from "@testing-library/react";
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

/** Follows a row's Settings link to the connection's page. */
export async function openSettings(user: UserEvent, name: string) {
  await user.click(await screen.findByRole("link", { name: `Settings for ${name}` }));
  return connectionPage(name);
}
