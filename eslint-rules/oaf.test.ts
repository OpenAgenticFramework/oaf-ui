// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { describe, it } from "vitest";
import oaf from "./oaf.js";

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({
  languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
});

describe("test_no_literal_strings_in_jsx", () => {
    tester.run("no-literal-strings", oaf.rules["no-literal-strings"], {
      valid: [
        "const a = <p>{t('pages.home.title')}</p>;",
        "const a = <p> {count} · </p>;",
        "const a = <Icon aria-hidden className='size-4' />;",
        "const a = <input type='email' id='x' />;",
        "const a = <button aria-label={t('ds.close')} />;",
      ],
      invalid: [
        { code: "const a = <p>Hello there</p>;", errors: [{ messageId: "literal" }] },
        { code: "const a = <p>{'Hola'}</p>;", errors: [{ messageId: "literal" }] },
        { code: "const a = <button aria-label='Close' />;", errors: [{ messageId: "literal" }] },
        { code: "const a = <input placeholder={`Search`} />;", errors: [{ messageId: "literal" }] },
        { code: "const a = <img alt='Logo' />;", errors: [{ messageId: "literal" }] },
        { code: "const a = <p>Ñandú</p>;", errors: [{ messageId: "literal" }] },
      ],
    });
  });

describe("test_no_raw_fetch_outside_api_module", () => {
    tester.run("no-raw-fetch", oaf.rules["no-raw-fetch"], {
      valid: [
        { code: "fetch('/v1/me');", filename: "/repo/src/api/session.ts" },
        { code: "client.GET('/v1/me');", filename: "/repo/src/screens/x/Page.tsx" },
      ],
      invalid: [
        { code: "fetch('/v1/me');", filename: "/repo/src/screens/x/Page.tsx", errors: [{ messageId: "fetch" }] },
        { code: "window.fetch('/v1/me');", filename: "/repo/src/shell/AppShell.tsx", errors: [{ messageId: "fetch" }] },
        { code: "globalThis.fetch(u);", filename: "/repo/src/ds/x.ts", errors: [{ messageId: "fetch" }] },
        { code: "new EventSource(u);", filename: "/repo/src/screens/runs/Run.tsx", errors: [{ messageId: "fetch" }] },
        { code: "new XMLHttpRequest();", filename: "/repo/src/App.tsx", errors: [{ messageId: "fetch" }] },
      ],
    });
  });

describe("no raw colours", () => {
    tester.run("no-raw-colours", oaf.rules["no-raw-colours"], {
      valid: [
        "const c = 'bg-surface text-fg border-border';",
        "const c = 'text-sm bg-accent hover:bg-accent-hover';",
      ],
      invalid: [
        { code: "const c = 'text-red-700';", errors: [{ messageId: "colour" }] },
        { code: "const c = 'hover:bg-white';", errors: [{ messageId: "colour" }] },
        { code: "const c = { color: '#ff0000' };", errors: [{ messageId: "colour" }] },
        { code: "const c = `bg-[#123456] p-2`;", errors: [{ messageId: "colour" }] },
        { code: "const c = 'rgb(0 0 0)';", errors: [{ messageId: "colour" }] },
      ],
    });
  });

describe("control target", () => {
    tester.run("control-target", oaf.rules["control-target"], {
      valid: [
        "const a = <button className='h-control-sm px-2 hit-target' />;",
        "const a = <button className={cn('size-control-md', 'hit-target', open && 'bg-accent')} />;",
        "const a = <button className='h-control-lg px-2' />;",
        "const a = <button className='size-target' />;",
        "const a = <Link href='/x' className='inline-flex min-h-target items-center' />;",
        "const a = <a href='/x' className={`text-accent hit-target ${extra}`} />;",
        "const a = <button className='desktop:h-control-lg' />;",
        "const ITEM = 'flex min-h-target'; const a = <button className={ITEM} />;",
        "const a = <button className={cn(open ? 'h-control-md' : 'h-control-sm', 'hit-target', className)} />;",
        // Its classes come from the caller or a variants call: checked where they are written.
        "const a = <button {...props} />;",
        "const a = <button className={className} />;",
        "const a = <Link href='/x' className={buttonVariants({ variant: 'link' })} />;",
        "const a = <Link href='/x' className={cn(buttonVariants({ size: 'sm' }), 'w-full')} />;",
        "import { ACTION_LINK } from './ActionLink'; const a = <a href='/x' className={cn(ACTION_LINK, 'text-xs')} />;",
        // An anchor with no href is not an action; other elements are not checked.
        "const a = <a id='top' />;",
        "const a = <span className='text-sm' />;",
        // A Radix Close draws a button: it needs a target too, unless asChild hands it to a checked child.
        "const a = <DialogPrimitive.Close className='absolute top-3 right-3 size-control-sm hit-target' />;",
        "const a = <DialogPrimitive.Close asChild><Button>Cancel</Button></DialogPrimitive.Close>;",
        "const a = <DialogPrimitive.Title className='text-lg' />;",
        // A Radix Trigger draws a button too.
        "const a = <TabsPrimitive.Trigger className='min-h-target px-3' />;",
        "const a = <PopoverPrimitive.Trigger asChild><button className='h-control-sm hit-target' /></PopoverPrimitive.Trigger>;",
        // Under `<Button asChild>` the child is drawn with the button's classes and target.
        "const a = <Button asChild variant='secondary'><Link href='/x'>Open</Link></Button>;",
      ],
      invalid: [
        { code: "const a = <button className='px-2 py-1 text-sm' />;", errors: [{ messageId: "target" }] },
        { code: "const a = <button type='button' onClick={go} />;", errors: [{ messageId: "target" }] },
        { code: "const a = <Link href='/x' className='text-accent underline' />;", errors: [{ messageId: "target" }] },
        { code: "const a = <a href='/x' className={cn('text-accent', className)} />;", errors: [{ messageId: "target" }] },
        { code: "const a = <button className='h-target-ish' />;", errors: [{ messageId: "target" }] },
        { code: "import { OTHER } from './x'; const a = <a href='/x' className={cn(OTHER, 'text-xs')} />;", errors: [{ messageId: "target" }] },
        { code: "let c = 'h-control-md'; const a = <button className={c + ' px-2'} />;", errors: [{ messageId: "target" }] },
        // The -sm and -md control sizes are 28 and 36 px with a fine pointer: on their own they are not a target.
        { code: "const a = <button className='h-control-sm px-2' />;", errors: [{ messageId: "target" }] },
        { code: "const a = <button className={cn('size-control-md', open && 'bg-accent')} />;", errors: [{ messageId: "target" }] },
        { code: "const a = <a href='/x' className='min-h-control-md' />;", errors: [{ messageId: "target" }] },
        { code: "const a = <button className={cn(open ? 'h-control-md' : 'h-control-sm', className)} />;", errors: [{ messageId: "target" }] },
        { code: "const a = <ToastPrimitive.Close className='absolute top-3 right-3 rounded-sm' />;", errors: [{ messageId: "target" }] },
        { code: "const a = <SelectPrimitive.Trigger className='flex h-control-md items-center' />;", errors: [{ messageId: "target" }] },
        { code: "const a = <AccordionPrimitive.Trigger />;", errors: [{ messageId: "target" }] },
        // Only `<Button asChild>` passes its target on: another parent with asChild does not, nor Button without it.
        { code: "const a = <MenuTrigger asChild><button className='px-2 py-1' /></MenuTrigger>;", errors: [{ messageId: "target" }] },
        { code: "const a = <Button><Link href='/x' className='text-accent'>Open</Link></Button>;", errors: [{ messageId: "target" }] },
      ],
    });
  });

describe("no raw font family", () => {
    tester.run("no-raw-font-family", oaf.rules["no-raw-font-family"], {
      valid: [
        "const c = 'font-sans text-body';",
        "const c = <h2 className='font-display text-title font-semibold' />;",
        "const s = { fontFamily: 'var(--oaf-font-family-mono)' };",
        "const s = { fontFamily: 'inherit' };",
        "const a = <p style={{ fontFamily: 'var(--oaf-font-family-sans)' }} />;",
        "const css = 'font-family: var(--oaf-font-family-display); color: inherit';",
        "const c = 'font-semibold font-mono';",
        "el.style.fontFamily = 'var(--oaf-font-family-sans)';",
        "el.style.setProperty('font-family', 'inherit');",
        "el.style.setProperty('color', 'inherit');",
      ],
      invalid: [
        { code: "const s = { fontFamily: 'Inter, sans-serif' };", errors: [{ messageId: "family" }] },
        { code: "const a = <p style={{ fontFamily: \"'IBM Plex Sans'\" }} />;", errors: [{ messageId: "family" }] },
        { code: "const s = { 'font-family': 'Arial' };", errors: [{ messageId: "family" }] },
        { code: "const s = { fontFamily: family };", errors: [{ messageId: "family" }] },
        { code: "const s = { fontFamily: `${a}, serif` };", errors: [{ messageId: "family" }] },
        { code: "el.style.fontFamily = 'Arial';", errors: [{ messageId: "family" }] },
        { code: "el.style.setProperty('font-family', 'Arial');", errors: [{ messageId: "family" }] },
        { code: "const css = 'h1 { font-family: \"IBM Plex Sans\"; }';", errors: [{ messageId: "family" }] },
        { code: "const css = `font-family: Georgia`;", errors: [{ messageId: "family" }] },
        { code: "const c = 'font-[Inter] text-sm';", errors: [{ messageId: "arbitrary" }] },
        { code: "const c = `md:font-['IBM_Plex_Sans'] p-2`;", errors: [{ messageId: "arbitrary" }] },
        { code: "const c = 'p-2 !font-[var(--x)]';", errors: [{ messageId: "arbitrary" }] },
      ],
    });
  });

describe("no coloured borders", () => {
    tester.run("no-colour-borders", oaf.rules["no-colour-borders"], {
      valid: [
        "const c = 'rounded-md border border-border bg-surface';",
        "const c = 'border-b-2 border-transparent data-[state=active]:border-fg';",
        "const c = 'border border-border-strong bg-selected border-dashed border-s-2 divide-y divide-border';",
        "const c = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';",
        "const c = 'has-focus-visible:outline-accent group-focus-visible:ring-focus';",
        "const c = 'border-s-(length:--oaf-border-width-strong) border-(--oaf-color-border) shadow-[inset_0_0_0_1px_var(--oaf-color-fg)]';",
        "const a = <div style={{ borderInlineStart: '1px solid var(--oaf-color-border)', outline: 'none', boxShadow: 'var(--oaf-shadow-popover)' }} />;",
        "el.style.borderColor = 'transparent';",
        "const c = `gap-${n} p-2`;",
        "const c = 'border-[var(--oaf-field-error-border)]';",
        "const c = 'forced-colors:aria-[current=true]:border-[Highlight] forced-colors:border-[LinkText]';",
        "const c = 'border-[var(--oaf-color-border-strong)] border-[3px] shadow-[var(--oaf-shadow-popover)]';",
        // A test id or a class of another kind that only looks like a line utility.
        "const a = <div data-testid='outline-meta' className='oaf-ad__outline-stage fb-ring-once' />;",
        "const c = 'bg-danger-bg text-danger';",
        "const c = 'after:h-0.5 after:bg-transparent aria-[current=page]:after:bg-fg';",
      ],
      invalid: [
        // The banner of a failed run: a tone edge on its tint.
        { code: "const c = 'border border-danger-border bg-danger-bg';", errors: [{ messageId: "line" }] },
        // The marked step's bar at its start edge.
        { code: "const c = cn(marked && 'border-s-2 border-s-accent bg-accent-subtle');", errors: [{ messageId: "line" }] },
        { code: "const c = 'hover:border-accent aria-[current=true]:border-accent';", errors: [{ messageId: "line" }, { messageId: "line" }] },
        { code: "const c = 'border-2 border-status-waiting_for_person';", errors: [{ messageId: "line" }] },
        { code: "const c = 'rounded-full border border-run-timed-out bg-run-timed-out-bg';", errors: [{ messageId: "line" }] },
        { code: "const c = 'border-needs-you/40';", errors: [{ messageId: "line" }] },
        { code: "const c = 'ring-2 ring-danger outline-activity divide-warning';", errors: [{ messageId: "line" }, { messageId: "line" }, { messageId: "line" }] },
        // Outside a focus variant the accent is not a focus ring.
        { code: "const c = 'outline-accent';", errors: [{ messageId: "line" }] },
        { code: "const c = 'border-[var(--oaf-color-danger)]';", errors: [{ messageId: "line" }] },
        { code: "const c = 'aria-[current=true]:shadow-[inset_3px_0_0_var(--oaf-color-accent)]';", errors: [{ messageId: "shadow" }] },
        { code: "const c = `p-2 ${x} border-l-4 border-l-info`;", errors: [{ messageId: "line" }] },
        // The open section link's accent bar at its start edge.
        { code: "const c = cn(open && 'text-fg after:bg-accent', 'desktop:after:w-0.5');", errors: [{ messageId: "bar" }] },
        // A ring on a mouse click is not a keyboard focus ring.
        { code: "const c = 'focus:ring-focus';", errors: [{ messageId: "line" }] },
        // Tailwind 4 syntax: a variable in parentheses, a typed value, an arbitrary property, a fallback colour.
        { code: "const c = 'border-(--oaf-color-danger) border-l-(color:--oaf-color-info)';", errors: [{ messageId: "line" }, { messageId: "line" }] },
        { code: "const c = '[border-color:var(--oaf-color-accent)] [border-left:3px_solid_red]';", errors: [{ messageId: "line" }, { messageId: "line" }] },
        { code: "const c = 'border-[red] border-[var(--x,red)] outline-[--oaf-color-activity] border-[#d00]';", errors: [{ messageId: "line" }, { messageId: "line" }, { messageId: "line" }, { messageId: "line" }] },
        { code: "const c = 'ring-offset-danger inset-ring-accent border-bs-warning border-ie-success';", errors: [{ messageId: "line" }, { messageId: "line" }, { messageId: "line" }, { messageId: "line" }] },
        { code: "const c = 'shadow-accent inset-shadow-[0_1px_var(--oaf-color-danger)] drop-shadow-[0_0_2px_red]';", errors: [{ messageId: "shadow" }, { messageId: "shadow" }, { messageId: "shadow" }] },
        // A pseudo-element's own line, and a bar read from a variable.
        { code: "const c = 'before:border-l-danger after:ring-accent after:bg-(--oaf-color-accent)';", errors: [{ messageId: "line" }, { messageId: "line" }, { messageId: "bar" }] },
        // A line class whose colour comes from an expression cannot be checked.
        { code: "const c = `rounded border-${tone}`;", errors: [{ messageId: "dynamic" }] },
        { code: "const c = `hover:ring-${look}/40`;", errors: [{ messageId: "dynamic" }] },
        // Style objects, style properties and setProperty.
        { code: "const a = <div style={{ borderLeft: '3px solid var(--oaf-color-danger)' }} />;", errors: [{ messageId: "style" }] },
        { code: "const s = { borderColor: 'red', boxShadow: 'inset 3px 0 0 var(--oaf-color-accent)', outline: `2px solid ${c} #00f` };", errors: [{ messageId: "style" }, { messageId: "style" }, { messageId: "style" }] },
        { code: "el.style.borderLeftColor = 'var(--oaf-color-warning)';", errors: [{ messageId: "style" }] },
        { code: "el.style.setProperty('border-color', 'rgb(200 0 0)');", errors: [{ messageId: "style" }] },
      ],
    });
  });

describe("test_no_raw_switch", () => {
  tester.run("no-raw-switch", oaf.rules["no-raw-switch"], {
    valid: [
      "const a = <SwitchRow label={t('x')} checked={on} onChange={f} />;",
      "const a = <Switch aria-label={t('x')} checked={on} />;",
      "const a = <input type='checkbox' checked={on} />;",
      "const a = <div role='radiogroup' />;",
      "screen.getByRole('switch', { name: 'Only send email' });",
      "const r = on ? 'radio' : 'checkbox'; const a = <input role={r} />;",
      "const a = <input role={role} />;",
      // The shared Switch itself.
      { code: "const a = <input type='checkbox' role='switch' />;", filename: "src/ds/components/switch.tsx" },
    ],
    invalid: [
      { code: "const a = <input type='checkbox' role='switch' />;", filename: "src/screens/m05/ConnectionSetup.tsx", errors: [{ messageId: "raw" }] },
      { code: "const a = <input role={'switch'} />;", errors: [{ messageId: "raw" }] },
      { code: "const a = <button role=\"switch\" aria-checked={on} />;", errors: [{ messageId: "raw" }] },
      { code: "const p = { role: 'switch' }; const a = <input {...p} />;", errors: [{ messageId: "raw" }] },
      // A value that can be "switch" (review 472 P3-4).
      { code: "const a = <input role={on ? 'switch' : undefined} />;", errors: [{ messageId: "raw" }] },
      { code: "const a = <input role={on && 'switch'} />;", errors: [{ messageId: "raw" }] },
      { code: "const r = 'switch'; const a = <input role={r} />;", errors: [{ messageId: "raw" }] },
      { code: "const r = on ? 'switch' : 'checkbox'; const p = { role: r };", errors: [{ messageId: "raw" }] },
    ],
  });
});
