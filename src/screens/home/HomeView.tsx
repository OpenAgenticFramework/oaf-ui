// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Home's own view** (Home v2, approved by the user 2026-12-26; `mockups/screens/home-since.html`): the
 * start first (`HomeStart`), then "Since your last visit" (`SinceLastVisit`), beside it from 1200 px and
 * under it below that and on a phone.
 *
 * **Home's width is Home's alone** (`list`: 1040, 1280 from 1920 px; LAYOUT.md "Page widths", Home row).
 * The space around it grows with the window between existing steps (`home.css`), so on a large screen
 * Home uses the room and stays airy rather than a narrow column in empty space.
 *
 * A role that may build neither agents nor workflows reads "Welcome back" with the lock line, and the list
 * takes the page (`data-build="none"`).
 */
import { useMyActions } from "../../api/react";
import { Page } from "../../ds/patterns/Page";
import { ActWithoutAskingBanner } from "../m15/actWithoutAsking";
import { ASSISTANT_READ } from "../m15/assistant";
import { HomeStart, useMayBuild } from "../m15/HomeStart";
import { SinceLastVisit } from "./SinceLastVisit";
import "./home.css";

export default function HomeView() {
  const mayRead = useMyActions().has(ASSISTANT_READ);
  const may = useMayBuild();
  const mayBuild = may.agent || may.workflow;
  return (
    <Page width="list">
      <div className="home-view" data-home="">
        {mayRead && <ActWithoutAskingBanner />}
        <div className="home-layout" data-build={mayBuild ? undefined : "none"}>
          <HomeStart />
          <SinceLastVisit mayBuild={mayBuild} />
        </div>
      </div>
    </Page>
  );
}
