// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import NotificationChannels, { CHANNELS_PAGE } from "./NotificationChannels";

test("channels past the first page are reached with Load more, through next_cursor", async () => {
  const fake = new FakeApi();
  fake.notifications.configureMattermost("https://chat.example.com");
  const total = CHANNELS_PAGE + 3;
  for (let i = 1; i <= total; i++) fake.notifications.plantChannel("mattermost", `person.${i}`);
  await renderSignedIn(fake, () => <NotificationChannels />);
  expect(await screen.findByText("person.1")).toBeVisible();
  expect(screen.queryByText(`person.${total}`)).toBeNull();
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Load more" }));
  expect(await screen.findByText(`person.${total}`)).toBeVisible();
  await waitFor(() => expect(screen.queryByRole("button", { name: "Load more" })).toBeNull());
  const reads = fake.requestsTo("/v1/me/notification-channels", "GET");
  expect(reads.map((r) => r.query.get("cursor"))).toEqual([null, `nchcur_${CHANNELS_PAGE}`]);
  expect(reads.every((r) => r.query.get("limit") === String(CHANNELS_PAGE))).toBe(true);
});
