// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The outline behind a button (oaf-ui#169): on the workflow page it repeats what opening a step in the
 * diagram shows, so it starts closed. It stays the keyboard and screen-reader path (ADR 0008 point 5):
 * the button is the next stop after the diagram, and closed the outline is not drawn at all, so nothing
 * in it can take focus. The person's choice is kept in this browser.
 */
import { ChevronRight } from "lucide-react";
import { useId, useState } from "react";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import canvasScreenWords from "../../i18n/lazy/canvasScreen.json";
import { cn } from "../cn";
import { Button } from "../components/button";
import { CanvasOutline } from "./CanvasOutline";
import { ProblemList, generalProblems } from "./problems";
import type { CanvasProps } from "./types";

addCatalogue(canvasScreenWords);

const STORED = "oaf.workflow.steps_list";

/** The choice, when the browser would not keep it: it still holds while this page is open. */
let unstored: boolean | null = null;

function readChoice(): boolean {
  if (unstored !== null) return unstored;
  try {
    return localStorage.getItem(STORED) === "open";
  } catch {
    return false;
  }
}

function keepChoice(open: boolean): void {
  try {
    localStorage.setItem(STORED, open ? "open" : "closed");
    unstored = null;
  } catch {
    unstored = open;
  }
}

export function OutlineDisclosure(props: CanvasProps) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(readChoice);
  const toggle = () => {
    keepChoice(!open);
    setOpen(!open);
  };
  return (
    <div className="grid gap-4">
      {/* Open, the outline shows these itself. */}
      {!open && <ProblemList problems={generalProblems(props.problems, props.graph)} />}
      <Button type="button" variant="secondary" size="sm" className="w-fit" aria-expanded={open} aria-controls={id} onClick={toggle}>
        <ChevronRight aria-hidden className={cn("size-4 motion-safe:transition-transform", open && "rotate-90")} />
        {t(open ? "canvas.outline.hide_list" : "canvas.outline.show_list")}
      </Button>
      <div id={id} hidden={!open}>
        {open && <CanvasOutline {...props} />}
      </div>
    </div>
  );
}
