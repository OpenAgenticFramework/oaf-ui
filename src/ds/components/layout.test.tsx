// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { Hand, MessageSquare, Pencil, PlayCircle } from "lucide-react";
import { DropdownMenu as MenuPrimitive } from "radix-ui";
import { useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { BottomSheet, NavDrawer, PanelHeader, Ribbon, RightPanel, type PanelTab, type RightPanelProps } from ".";
import { DOCK_QUERY, MOBILE_QUERY } from "./layoutShared";

function mockMedia(matches: Record<string, boolean>) {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: matches[query] ?? false,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

afterEach(() => vi.restoreAllMocks());

const LABELS = { close: "Close panel", wide: "Wide panel", tabList: "Agent views", expand: "Open Chat" };

const TABS: PanelTab[] = [
  { value: "chat", label: "Chat", icon: MessageSquare, shortcut: "C", content: <textarea aria-label="Message" /> },
  { value: "edit", label: "Edit", icon: Pencil, shortcut: "E", content: <input aria-label="Agent name" data-testid="name-field" /> },
  { value: "runs", label: "Runs", icon: PlayCircle, shortcut: "R", content: <p>No runs yet</p> },
];

function Panel(props: Partial<RightPanelProps>) {
  return (
    <div>
      <button type="button">Diagram node</button>
      <RightPanel
        id="panel"
        label="Agent panel"
        labels={LABELS}
        tabs={TABS}
        header={<PanelHeader title="Customer support triage agent with a long name" badges={<span>Published v3</span>} actions={<button type="button">More actions</button>} />}
        ribbon={{ flags: [{ id: "unpublished", icon: Pencil, label: "Unpublished", description: "Unpublished changes", tone: "warning" }] }}
        {...props}
      />
    </div>
  );
}

describe("RightPanel", () => {
  test("test_starts_open_with_the_page_heading_and_tabs", () => {
    render(<Panel />);
    const region = screen.getByRole("region", { name: "Agent panel" });
    expect(region).toHaveAttribute("data-state", "open");
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent("Customer support triage agent with a long name");
    expect(h1).toHaveAttribute("title", "Customer support triage agent with a long name");
    const tablist = screen.getByRole("tablist", { name: "Agent views" });
    expect(within(tablist).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Chat", "Edit", "Runs"]);
    expect(screen.getByRole("tab", { name: "Edit" })).toHaveAttribute("aria-keyshortcuts", "Alt+Shift+E");
    // every tab is mounted (keeps its state); only the selected one shows
    expect(screen.getByTestId("name-field").closest("[role=tabpanel]")).toHaveAttribute("hidden");
  });

  test("test_close_button_closes_and_focus_goes_to_the_ribbon_named_with_its_flags", async () => {
    const user = userEvent.setup();
    render(<Panel />);
    await user.click(screen.getByRole("button", { name: "Close panel" }));
    expect(screen.getByRole("region", { name: "Agent panel" })).toHaveAttribute("data-state", "closed");
    const ribbon = screen.getByRole("button", { name: "Chat (Unpublished changes)" });
    expect(ribbon).toHaveFocus();
    expect(ribbon).toHaveAttribute("aria-expanded", "false");
    expect(ribbon).toHaveAttribute("aria-controls", "panel");
    expect(ribbon).not.toHaveAttribute("inert");
    // closed: the heading stays for AT, the controls leave the tab order
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("tablist").closest("[inert]")).not.toBeNull();
  });

  test("test_ribbon_reopens_and_focus_goes_to_the_selected_tab", async () => {
    const user = userEvent.setup();
    render(<Panel defaultOpen={false} defaultValue="runs" />);
    const ribbon = screen.getByRole("button", { name: /^Runs/ });
    await user.click(ribbon);
    expect(screen.getByRole("region", { name: "Agent panel" })).toHaveAttribute("data-state", "open");
    expect(screen.getByRole("tab", { name: "Runs" })).toHaveFocus();
    expect(ribbon).toHaveAttribute("inert");
    expect(ribbon).toHaveAttribute("aria-expanded", "true");
  });

  test("test_escape_closes_only_when_no_inner_layer_or_text_field_took_it", async () => {
    const user = userEvent.setup();
    render(<Panel />);
    const region = screen.getByRole("region", { name: "Agent panel" });
    // from a text field: no
    await user.click(screen.getByRole("textbox", { name: "Message" }));
    await user.keyboard("{Escape}");
    expect(region).toHaveAttribute("data-state", "open");
    // an inner layer that handled it (Radix marks it with preventDefault): no
    const field = screen.getByRole("textbox", { name: "Message" });
    field.blur();
    const tab = screen.getByRole("tab", { name: "Chat" });
    tab.focus();
    tab.addEventListener("keydown", (e) => e.preventDefault(), { once: true });
    await user.keyboard("{Escape}");
    expect(region).toHaveAttribute("data-state", "open");
    // otherwise: yes, and focus returns to the opener when one is given
    await user.keyboard("{Escape}");
    expect(region).toHaveAttribute("data-state", "closed");
  });

  test("test_escape_in_an_open_menu_closes_the_menu_not_the_panel", async () => {
    const user = userEvent.setup();
    const actions = (
      <MenuPrimitive.Root>
        <MenuPrimitive.Trigger>More actions</MenuPrimitive.Trigger>
        <MenuPrimitive.Portal>
          <MenuPrimitive.Content>
            <MenuPrimitive.Item>Delete</MenuPrimitive.Item>
          </MenuPrimitive.Content>
        </MenuPrimitive.Portal>
      </MenuPrimitive.Root>
    );
    render(<Panel header={<PanelHeader title="Agent" actions={actions} />} />);
    await user.click(screen.getByRole("button", { name: "More actions" }));
    expect(await screen.findByRole("menuitem", { name: "Delete" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menuitem")).toBeNull();
    expect(screen.getByRole("region", { name: "Agent panel" })).toHaveAttribute("data-state", "open");
  });

  test("test_return_focus_goes_to_the_opener", async () => {
    const user = userEvent.setup();
    render(<Panel returnFocus={() => screen.getByRole("button", { name: "Diagram node" })} />);
    await user.click(screen.getByRole("button", { name: "Close panel" }));
    expect(screen.getByRole("button", { name: "Diagram node" })).toHaveFocus();
  });

  test("test_arrow_keys_home_end_move_between_tabs_and_wrap", async () => {
    const user = userEvent.setup();
    render(<Panel />);
    screen.getByRole("tab", { name: "Chat" }).focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Edit" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Edit" })).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{End}");
    expect(screen.getByRole("tab", { name: "Runs" })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Chat" })).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "Runs" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("No runs yet").closest("[role=tabpanel]")).not.toHaveAttribute("hidden");
  });

  test("test_alt_shift_letter_opens_the_panel_on_that_tab_but_not_from_a_text_field", async () => {
    const user = userEvent.setup();
    render(
      <>
        <input aria-label="Search" />
        <Panel defaultOpen={false} />
      </>,
    );
    await user.click(screen.getByRole("textbox", { name: "Search" }));
    await user.keyboard("{Alt>}{Shift>}E{/Shift}{/Alt}");
    expect(screen.getByRole("region", { name: "Agent panel" })).toHaveAttribute("data-state", "closed");
    screen.getByRole("textbox", { name: "Search" }).blur();
    await user.keyboard("{Alt>}{Shift>}E{/Shift}{/Alt}");
    expect(screen.getByRole("region", { name: "Agent panel" })).toHaveAttribute("data-state", "open");
    expect(screen.getByRole("tab", { name: "Edit" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Edit" })).toHaveFocus();
  });

  test("test_wide_toggle_is_pressed_and_keeps_its_name", async () => {
    const user = userEvent.setup();
    const onWideChange = vi.fn();
    render(<Panel onWideChange={onWideChange} />);
    const toggle = screen.getByRole("button", { name: "Wide panel" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("region", { name: "Agent panel" })).toHaveAttribute("data-wide");
    expect(onWideChange).toHaveBeenCalledWith(true);
  });

  test("test_controlled_open_reports_and_follows_the_parent", async () => {
    const user = userEvent.setup();
    const seen: boolean[] = [];
    function Host() {
      const [open, setOpen] = useState(true);
      return (
        <Panel
          open={open}
          onOpenChange={(next) => {
            seen.push(next);
            setOpen(next);
          }}
        />
      );
    }
    render(<Host />);
    await user.click(screen.getByRole("button", { name: "Close panel" }));
    expect(seen).toEqual([false]);
    expect(screen.getByRole("region", { name: "Agent panel" })).toHaveAttribute("data-state", "closed");
  });

  test("test_below_600_it_is_a_sheet_that_starts_as_the_peek", async () => {
    mockMedia({ [MOBILE_QUERY]: true });
    const user = userEvent.setup();
    render(<Panel />);
    const region = screen.getByRole("region", { name: "Agent panel" });
    expect(region).toHaveAttribute("data-state", "peek");
    expect(screen.queryByRole("button", { name: /Chat \(/ })).toBeNull(); // no ribbon on a phone
    expect(screen.queryByRole("button", { name: "Wide panel" })).toBeNull();
    const expand = screen.getByRole("button", { name: "Open Chat" });
    expect(expand).toHaveAttribute("aria-expanded", "false");
    await user.click(expand);
    expect(region).toHaveAttribute("data-state", "expanded");
    expect(screen.getByRole("tab", { name: "Chat" })).toHaveFocus();
  });

  test("test_layout_passes_axe", async () => {
    const { container } = render(<Panel />);
    const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
  });
});

describe("Ribbon", () => {
  test("test_name_includes_each_flag_phrase_and_the_short_word_is_hidden", () => {
    render(
      <Ribbon
        side="right"
        label="Chat"
        expanded={false}
        controls="panel"
        flags={[
          { id: "u", icon: Pencil, label: "Unpublished", description: "Unpublished changes", tone: "warning" },
          { id: "n", icon: Hand, label: "Needs you", tone: "info" },
        ]}
      />,
    );
    const ribbon = screen.getByRole("button", { name: "Chat (Unpublished changes) (Needs you)" });
    expect(ribbon).toHaveAttribute("data-side", "right");
    // each flag: an icon and a word, never colour alone
    for (const flag of ribbon.querySelectorAll("[data-flag]")) {
      expect(flag.querySelector("svg")).not.toBeNull();
      expect(flag.querySelector("[aria-hidden=true]:not(svg)")?.textContent).toBeTruthy();
    }
  });
});

describe("BottomSheet", () => {
  test("test_peek_expand_and_escape_folds_back_with_focus_on_expand", async () => {
    const user = userEvent.setup();
    render(
      <BottomSheet label="Agent panel" peek={<h2>Agent</h2>} labels={{ expand: "Open Chat", collapse: "Close panel" }}>
        <button type="button">Inside</button>
      </BottomSheet>,
    );
    const region = screen.getByRole("region", { name: "Agent panel" });
    expect(region).toHaveAttribute("data-state", "peek");
    expect(screen.getByRole("button", { name: "Inside", hidden: true }).closest("[inert]")).not.toBeNull();
    await user.click(screen.getByRole("button", { name: "Open Chat" }));
    expect(region).toHaveAttribute("data-state", "expanded");
    expect(screen.getByRole("button", { name: "Inside" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(region).toHaveAttribute("data-state", "peek");
    expect(screen.getByRole("button", { name: "Open Chat" })).toHaveFocus();
    // the × folds it too
    await user.click(screen.getByRole("button", { name: "Open Chat" }));
    await user.click(screen.getByRole("button", { name: "Close panel" }));
    expect(region).toHaveAttribute("data-state", "peek");
    expect(screen.getByRole("button", { name: "Open Chat" })).toHaveFocus();
  });

  test("test_the_grabber_raises_on_a_drag_up_folds_on_a_drag_down_and_switches_on_a_tap", () => {
    render(
      <BottomSheet label="Agent panel" peek={<h2>Agent</h2>} labels={{ expand: "Open Chat", collapse: "Close panel" }}>
        <p>Body</p>
      </BottomSheet>,
    );
    const region = screen.getByRole("region", { name: "Agent panel" });
    const grabber = screen.getByTestId("sheet-grabber");
    // A pointer shortcut only: hidden from assistive technology, the buttons stay the controls.
    expect(grabber).toHaveAttribute("aria-hidden", "true");
    const drag = (from: number, to: number) => {
      fireEvent.pointerDown(grabber, { clientY: from, pointerId: 1 });
      fireEvent.pointerUp(grabber, { clientY: to, pointerId: 1 });
    };
    drag(700, 690); // 10 px: neither a tap nor a drag
    expect(region).toHaveAttribute("data-state", "peek");
    drag(700, 640);
    expect(region).toHaveAttribute("data-state", "expanded");
    drag(100, 80); // up while raised: stays
    expect(region).toHaveAttribute("data-state", "expanded");
    drag(100, 200);
    expect(region).toHaveAttribute("data-state", "peek");
    drag(700, 702); // a tap switches
    expect(region).toHaveAttribute("data-state", "expanded");
    drag(100, 101);
    expect(region).toHaveAttribute("data-state", "peek");
  });

  test("a drag that folds the sheet while focus is in its body moves focus to the expand button, never to the page", () => {
    render(
      <BottomSheet label="Agent panel" peek={<h2>Agent</h2>} labels={{ expand: "Open Chat", collapse: "Close panel" }} defaultExpanded>
        <textarea aria-label="Message" />
      </BottomSheet>,
    );
    const grabber = screen.getByTestId("sheet-grabber");
    screen.getByRole("textbox", { name: "Message" }).focus();
    fireEvent.pointerDown(grabber, { clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(grabber, { clientY: 200, pointerId: 1 });
    expect(screen.getByRole("region", { name: "Agent panel" })).toHaveAttribute("data-state", "peek");
    expect(screen.getByRole("button", { name: "Open Chat" })).toHaveFocus();
  });

  test("test_peek_height_is_measured_with_a_resize_observer", () => {
    let report: (() => void) | undefined;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: () => void) {
          report = cb;
        }
        observe() {}
        disconnect() {}
      },
    );
    let height = 72;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => ({ height }) as DOMRect);
    const onPeek = vi.fn();
    render(
      <BottomSheet label="Agent panel" peek={<h2>Agent</h2>} labels={{ expand: "Open Chat", collapse: "Close panel" }} onPeekHeightChange={onPeek}>
        <p>Body</p>
      </BottomSheet>,
    );
    const region = screen.getByRole("region", { name: "Agent panel" });
    expect(region.style.getPropertyValue("--oaf-sheet-peek")).toBe("72px");
    height = 120;
    act(() => report?.());
    expect(region.style.getPropertyValue("--oaf-sheet-peek")).toBe("120px");
    expect(onPeek).toHaveBeenLastCalledWith(120);
    vi.unstubAllGlobals();
  });
});

describe("NavDrawer", () => {
  function Drawer(props: { immersive?: boolean }) {
    return (
      <NavDrawer label="Main navigation" labels={{ close: "Close navigation" }} ribbon={{ label: "Menu" }} header={<span>OAF</span>} {...props}>
        <nav aria-label="Main">
          <a href="#home">Home</a>
          <a href="#agents">Agents</a>
        </nav>
      </NavDrawer>
    );
  }

  test("test_menu_ribbon_opens_a_modal_drawer_that_traps_focus_and_returns_it", async () => {
    const user = userEvent.setup();
    render(<Drawer immersive />);
    const ribbon = screen.getByRole("button", { name: "Menu" });
    expect(ribbon).toHaveAttribute("aria-expanded", "false");
    expect(ribbon).toHaveAttribute("data-side", "left");
    await user.click(ribbon);
    const dialog = await screen.findByRole("dialog", { name: "Main navigation" });
    const close = within(dialog).getByRole("button", { name: "Close navigation" });
    expect(close).toHaveFocus();
    // Tab stays inside
    await user.tab();
    await user.tab();
    await user.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Menu" })).toHaveFocus();
  });

  test("test_close_button_closes_and_returns_focus", async () => {
    const user = userEvent.setup();
    render(<Drawer immersive />);
    await user.click(screen.getByRole("button", { name: "Menu" }));
    await user.click(await screen.findByRole("button", { name: "Close navigation" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Menu" })).toHaveFocus();
  });

  test("test_docked_from_1024_unless_immersive", () => {
    mockMedia({ [DOCK_QUERY]: true });
    const { unmount } = render(<Drawer />);
    expect(screen.getByRole("complementary", { name: "Main navigation" })).toHaveAttribute("data-mode", "docked");
    expect(screen.queryByRole("button", { name: "Menu" })).toBeNull();
    unmount();
    render(<Drawer immersive />);
    expect(screen.getByRole("button", { name: "Menu" })).toBeInTheDocument();
  });

  test("test_overlay_drawer_passes_axe", async () => {
    const user = userEvent.setup();
    render(<Drawer immersive />);
    await user.click(screen.getByRole("button", { name: "Menu" }));
    await screen.findByRole("dialog");
    const result = await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
  });
});

