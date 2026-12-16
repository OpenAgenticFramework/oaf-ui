// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `?layout` in the gallery (`ds-gallery.html?layout`): the layout primitives (src/ds/LAYOUT.md) composed
 * as the agent page will use them, in a host box that stands in for the immersive canvas. Resize the
 * window to see the widths (440 / 640 / 336 between 960 and 1279 px) and the phone sheet below 600 px.
 * `?layout=closed` starts with the panel closed (its ribbon and flags). Sample text, not translated.
 */
import { Hand, MessageSquare, MoreHorizontal, Pencil, PlayCircle, History } from "lucide-react";
import { useState } from "react";
import { Button, NavDrawer, PanelHeader, RightPanel, type PanelTab } from "../ds/components";
import { Badge } from "../ds/patterns";

function Lines({ n, text }: { n: number; text: string }) {
  return (
    <div className="grid gap-stack-sm p-inset-md">
      {Array.from({ length: n }, (_, i) => (
        <p key={i} className="text-ui text-fg-muted">
          {text} {i + 1}
        </p>
      ))}
    </div>
  );
}

export function LayoutDemo({ variant }: { variant: string }) {
  const [tab, setTab] = useState("chat");
  const tabs: PanelTab[] = [
    { value: "chat", label: "Chat", icon: MessageSquare, shortcut: "C", content: <Lines n={40} text="Message" /> },
    { value: "edit", label: "Edit", icon: Pencil, shortcut: "E", content: <Lines n={20} text="Field" /> },
    { value: "runs", label: "Runs", icon: PlayCircle, shortcut: "R", content: <Lines n={10} text="Run" /> },
    { value: "versions", label: "Versions", icon: History, shortcut: "V", content: <Lines n={3} text="Version" /> },
  ];
  const label = tabs.find((t) => t.value === tab)?.label ?? "";
  return (
    <div className="relative h-[80vh] overflow-hidden rounded-lg border border-border bg-canvas">
      <NavDrawer immersive label="Main navigation" labels={{ close: "Close navigation" }} ribbon={{ label: "Menu" }} header={<span className="font-semibold">OAF</span>}>
        <nav aria-label="Main" className="grid gap-stack-xs">
          {["Home", "Needs you", "Agents", "Runs", "Connections"].map((item) => (
            <a key={item} href="#layout" className="rounded-md px-inline-sm py-stack-xs text-ui hover:bg-surface-hover">
              {item}
            </a>
          ))}
        </nav>
      </NavDrawer>
      <p className="absolute inset-0 grid place-items-center text-ui text-fg-muted">The diagram goes here</p>
      <RightPanel
        label="Agent panel"
        defaultOpen={variant !== "closed"}
        value={tab}
        onValueChange={setTab}
        tabs={tabs}
        labels={{ close: "Close panel", wide: "Wide panel", tabList: "Agent views", expand: `Open ${label}` }}
        ribbon={{
          flags: [
            { id: "unpublished", icon: Pencil, label: "Unpublished", description: "Unpublished changes", tone: "warning" },
            { id: "needs-you", icon: Hand, label: "Needs you", tone: "info" },
          ],
        }}
        header={
          <PanelHeader
            title="Customer support triage agent for the Acme help desk"
            badges={
              <>
                <Badge>Published v3</Badge>
                <Badge>Unpublished</Badge>
              </>
            }
            actions={
              <Button variant="ghost" size="icon" aria-label="More actions">
                <MoreHorizontal aria-hidden />
              </Button>
            }
            below={
              <>
                <span className="text-caption text-fg-muted">Saved</span>
                <Button className="ms-auto">Publish</Button>
              </>
            }
          />
        }
      />
    </div>
  );
}
