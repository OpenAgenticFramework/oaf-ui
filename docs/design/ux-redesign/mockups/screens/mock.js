/*
 * mock.js — the only script of the mockups. Screens must render meaningfully without it (the default
 * state is written in the HTML), so this only switches and enhances. No network, no dependencies.
 *
 * URL parameters
 *   ?theme=light|dark          <html data-theme>; dark is the default (v1.5): screens are written dark, ?theme=light
 *                              is the variant
 *   ?state=<name>              <html data-state>; shows elements whose data-states lists <name>, hides the rest
 *   ?role=<name>               <html data-role>; same with data-roles (e.g. ?role=viewer)
 *   ?accent=%23rrggbb          overrides --oaf-brand-accent (branding preview; dark derives nothing: set accent-dark too)
 *   ?level=technical           <html data-level>; same with data-levels (technical detail level, proposal §7)
 *   ?play=1                    runs <meta name="oaf-sequence" content="state:seconds ..."> through its states
 *   ?demo=<name>               alias of ?play=1 (e.g. ?demo=timeline); starts on the sequence's first state.
 *                              If the page has <meta name="oaf-sequence-<name>">, that sequence plays instead of
 *                              the default one (several demos per page, e.g. builder ?demo=diagram)
 *   ?freeze=1                  stops elapsed counters (stable screenshots)
 *   ?chrome=0                  hides the mockup bar
 *   ?shell=expanded|rail|immersive  forces the shell mode (preview); otherwise the screen's data-shell, and for
 *                              expanded|rail the user's last choice (localStorage "oaf.shell")
 *   ?nav=open                  opens the overlay drawer (< 1024 px or immersive), for screenshots
 *   ?drawer=closed|wide        (v1.5) the right panel starts closed (its ribbon shows) or wide, for screenshots
 *   ?variant=<name>            (v1.11) one of the screen's design options (<meta name="oaf-variants">)
 *
 * Markup hooks
 *   <meta name="oaf-states" content="a b c">     states offered in the mockup bar (first = default)
 *   <meta name="oaf-roles" content="viewer">     roles offered in the bar
 *   data-states="a b" / data-roles="viewer"      shown only in those states / roles (write `hidden` on the
 *                                                non-default ones so the page is right without JS)
 *   data-roles="-viewer"                         shown in every role except viewer
 *   data-levels="technical" / "-technical"       shown only at (or except at) that detail level
 *   data-open-levels="technical"                 a <details> that starts open at that level, closed otherwise
 *   data-status-by-state="queued:queued working:running done:succeeded"
 *                                                sets data-status on the element per state (shared run card);
 *                                                states not listed keep the attribute written in the HTML
 *   <meta name="oaf-levels" content="technical"> levels offered in the bar
 *   data-elapsed="4"                             counts up from 4 s ("4 s", "1 min 05 s")
 *   data-announce="Answer ready"                 when this element becomes visible, the text is written into
 *                                                the nearest [data-live] region (role=status, mounted empty)
 *   .oaf-app[data-shell]                         expanded | rail | immersive (shell round, PATTERNS.md "Shell")
 *   data-nav-toggle / data-nav-close             opens/closes the overlay drawer: focus moves in and is trapped,
 *                                                Esc closes, focus returns to the opener, the rest is inert
 *                                                (v1.13: in immersive views the opener is the Menu ribbon,
 *                                                .oaf-shell-ribbon, on the left edge)
 *   data-title-from-text                         (v1.13) title = the element's shown text, per state (a clamped name)
 *   data-shell-toggle                            expanded <-> rail (>= 1024 px), persisted
 *   data-theme-toggle / data-level-toggle        menuitemcheckbox: dark theme / technical detail level (in-page)
 *   aria-haspopup="menu" aria-controls="id"      menu button; Esc/outside click closes, focus returns
 *   data-mock-static                             on a menu button: leave its open state alone (catalogue)
 *   role="tablist" > role="tab"[aria-controls]   in-page tabs with arrow keys
 *   data-dismiss                                 removes the closest [data-dismissible]
 *   data-dialog-open="id"                        (builder-steps round) opens the modal #id ([role=dialog][aria-modal],
 *                                                usually an .oaf-sheet; the .oaf-scrim right before it shows too): focus
 *                                                to [autofocus] or the sheet, Tab trapped, the rest of <body> inert,
 *                                                aria-expanded on the opener; Esc, the scrim or [data-dialog-close] close
 *                                                it and focus returns to the opener. A [data-dialog-close] link to "#id"
 *                                                focuses that element instead (e.g. a diagram node; switches tabs if the
 *                                                node is in a hidden tab, or its [data-alt-for="id"] twin when the node is
 *                                                not rendered, e.g. the outline row on mobile). A modal written open (no hidden) is live on load;
 *                                                its data-close-href is followed when it closes (modal-state URLs).
 *   ?dialog=<id>                                 opens that modal on load (screenshots)
 *   input[data-checked-states="a b"]             a radio/checkbox checked in those states (the option a state starts on)
 *   iframe[data-mock-backdrop]                   the page drawn behind a modal-state URL (new-agent.html over
 *                                                agents.html): gets ?chrome=0 plus the current theme and freeze
 *   .oaf-dock--drawer                            the ONE right panel over the canvas, right edge, full height (v1.5
 *                                                drawer; v1.8 views; v1.11 tabs). Non-modal. Its head holds a
 *                                                tablist (Chat · Edit · Runs · Versions; builder: Assistant · Edit):
 *                                                [role=tab][aria-controls=<panel>] with a roving tabindex (arrows,
 *                                                Home/End; hidden tabs, e.g. Edit and Versions for viewers, are
 *                                                skipped, and a hidden selected tab hands over to the first shown)
 *     .oaf-dock__panel[role=tabpanel]            one per tab, all mounted (each keeps its state); holds .oaf-dock__view
 *                                                × n: its own view first, then its drill-ins (a run, a node's details)
 *     [data-drawer-open="<id>"]                  the ribbon (and, v1.12, the peek's expand button below 600 px): opens it
 *                                                on the selected tab (focus to that tab); aria-expanded on every opener
 *                                                and the ribbon. [data-drawer-tab="<tab id>"] on an opener opens it on
 *                                                that tab
 *     .oaf-dock__identity                        (v1.12) the page header inside the panel head (h1, status, save state,
 *                                                Publish, ⋯). The panel is OPEN on entry; [data-peek-on-entry]: below
 *                                                600 px it starts closed, i.e. the bottom sheet's peek, whose height
 *                                                (--_peek on the canvas) is measured from the identity (ResizeObserver)
 *     [role=tab][data-shortcut="KeyC"]           (v1.11) Alt+Shift+<key> (Option+Shift on a Mac) opens the panel on that
 *                                                tab (C Chat, E Edit, R Runs, V Versions; builder A Assistant); never
 *                                                inside a text field, a modal or the open nav. aria-keyshortcuts says it
 *     [data-drawer-close]                        closes it; Esc inside it does too, from any tab (not in a text field,
 *                                                no menu open); focus returns to the node that opened it, else the ribbon
 *     [data-drawer-show="<view id>"]             switches to that view (a drill-in, or back to its tab's own view)
 *     a[href="#<id inside the panel>"]           a diagram node: opens the panel on the tab and view that hold the
 *                                                target, focuses its field (opens a <details>), marks it
 *                                                [data-node-target] and remembers the node: × / Esc return focus to it,
 *                                                and Esc works from that field too (not from a composer)
 *     [data-open-states="a b"] on the panel      open in those states, on the .oaf-dock__view whose
 *     [data-view-states="a"] on a view           data-view-states matches ([data-state-target="id"]: marked and scrolled
 *                                                into view); leaving them goes back to the tab's own view (v1.12: the
 *                                                panel stays open)
 *     [data-drawer-size]                         wide <-> narrow (data-size="wide", aria-pressed), remembered ("oaf.drawer")
 *     [data-remember="<key>"] > input[data-show]  (v1.11) the Chat target (Published vN | Draft): the checked radio's pane
 *                                                (#id in data-show) shows, the others hide; remembered in localStorage
 *                                                (not when a ?state= picks the target: data-checked-states). [data-target-pick="draft"] checks
 *                                                it. [data-suggest="<tab id>"] shows when Chat is entered from that tab
 *                                                (Edit) with Published chosen; it never switches by itself
 *   .oaf-diagram                                 (v1.9) gets an SVG edge layer (.oaf-diagram__edges, aria-hidden) drawn from its
 *                                                nodes' boxes, redrawn on resize: one path per edge, an arrowhead into
 *                                                the node: inputs -> agent -> capabilities, and (v1.10) agent -> output
 *                                                routed around the capabilities column (over its title); the CSS
 *                                                connectors stay without JS and when stacked (< 960 px). Pointing at /
 *                                                focusing / a node the user chose (aria-current) flows its edges
 *                                                (data-edge="active"), the others step back ("dim"); a state's own
 *                                                data-status="selected" mark never moves an edge (v1.10)
 *     .oaf-diagram__slot[data-node="key"]        (v1.9) the node's key in the edge specs below
 *     data-graph="a>b,b>c,c>d"                   (v1.15, workflow canvas) on .oaf-diagram: the edges ARE this list, each
 *                                                from a node to a node in the next column, through the bus in the
 *                                                middle of the gap before the target's column (no agent routing)
 *     data-flow-by-state="s1|s2:a>b,b>c* s3:…"   (v1.9) on .oaf-diagram: the run path in that state, in step order
 *     data-flow="a>b,b>c!"                       (every state): "a>b" taken (static accent), "*" the run is on it now
 *                                                (moving flow), "!" failed at its end (danger, never moves). Edges a
 *                                                state adds draw themselves in order (not on page load, not under
 *                                                reduced motion); the flow pauses while the tab is hidden
 *     aria-current="true" on a node link         (v1.9) the node whose field (Edit) or details show in the right
 *                                                container (v1.10: its edges flow only when a person chose it, not
 *                                                when a state opened on it): set on open, cleared when the container closes, shows
 *                                                another view or another node is chosen; graph and outline twins
 *   data-set-state="name"                        switches the mock state in place (a diagram node opens its settings);
 *                                                data-set-state-focus="id" moves focus there afterwards (href = no-JS)
 *   <meta name="oaf-redirect" content="page.html" data-state-map="a:b">
 *                                                retired URL: replaces itself with page.html, keeping the query and
 *                                                renaming ?state= by the map (meta refresh covers no-JS)
 *   .cat-pair                                    (catalogue) shows the block in light and dark side by side
 *   [role=tab][data-tab-states="a b"]            (v1.7) the tab selected in those states (agent-edit: Try draft in
 *                                                ?state=try); otherwise tabs keep what the user picked
 *   [data-drawer-open] [data-handle-label]       the ribbon's label (and [data-handle-icon]) follow the selected tab
 *                                                (v1.11: named after the last tab; it reopens it); it shows whenever the
 *                                                panel is closed (>= 600 px) and leaves moving left as the panel opens
 *                                                ([data-leaving]). v1.12: .oaf-dock__flags inside it keep the essential
 *                                                state in view (data-states like any block)
 *   ?variant=<name> + <meta name="oaf-variants">  (v1.11) design options of one screen, first = the default:
 *   data-variants="a -b"                         shown only in (or except in) those variants, like data-states;
 *   data-look-by-variant="b:hidden-visually"     sets data-look per variant. v1.12: no screen has variants any more
 *                                                (the panel variant was adopted); an old ?variant= URL does nothing
 *
 * Motion (v1.7; TOKENS.md "motion", PATTERNS.md "Motion"). Nothing waits for an animation: state, focus and ARIA change
 * at once, then:
 *   leave(el)     a menu, sheet, dialog or scrim gets [data-leaving] (inert, CSS exit animation) and `hidden` after it
 *   ribbon        (v1.11) the panel's ribbon leaves with the arriving panel ([data-leaving], moving left; none below 600 px)
 *   ghost(el)     a tab panel or last-step line is hidden at once and a visual copy (.oaf-motion-ghost,
 *                 aria-hidden, inert) animates out where it was
 *   glide(fn)     FLIP: the diagram (and the tools island) glide from where they were to where a layout change put
 *                 them (container opened or closed, wide/narrow, rail/expanded nav), with a transform only
 *   indicator     the selected tab's underline / the segmented fill slides from the previous item (WAAPI, transform)
 * Under prefers-reduced-motion none of this runs: everything is instant. Nothing animates on page load.
 */
(() => {
  const q = new URLSearchParams(location.search);
  const html = document.documentElement;
  // retired URL (builder-steps round: new-agent-blank.html -> new-agent.html?state=blank)
  const redirect = document.querySelector('meta[name="oaf-redirect"]');
  if (redirect) {
    const u = new URL(redirect.content, location.href);
    const map = Object.fromEntries((redirect.dataset.stateMap ?? "").split(/\s+/).filter(Boolean).map((p) => p.split(":")));
    q.forEach((v, k) => u.searchParams.set(k, v));
    const s = map[q.get("state") ?? "default"];
    if (s) u.searchParams.set("state", s);
    location.replace(u.href);
    return;
  }
  const meta = (n) => document.querySelector(`meta[name="${n}"]`)?.content.trim().split(/\s+/).filter(Boolean) ?? [];

  // ---- motion helpers (v1.7)
  let ready = false; // nothing animates while the page sets itself up
  const motionOK = () => ready && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cssVar = (n) => getComputedStyle(html).getPropertyValue(n).trim();
  const msOf = (v) => (v.endsWith("ms") ? parseFloat(v) : parseFloat(v) * 1000) || 0;
  const animMs = (el) => Math.max(...getComputedStyle(el).animationDuration.split(",").map((v) => msOf(v.trim())), 0) + Math.max(...getComputedStyle(el).animationDelay.split(",").map((v) => msOf(v.trim())), 0);
  function leave(el) {
    if (!el || el.hidden) return;
    if (!motionOK() || !el.getClientRects().length) { el.hidden = true; return; }
    const token = (el._leave = (el._leave ?? 0) + 1);
    el.setAttribute("data-leaving", "");
    el.inert = true;
    setTimeout(() => {
      if (el._leave !== token) return;
      el.removeAttribute("data-leaving");
      el.inert = false;
      el.hidden = true;
    }, animMs(el) + 20);
  }
  function arrive(el) {
    if (!el) return;
    if (el.hasAttribute("data-leaving")) { el._leave = (el._leave ?? 0) + 1; el.removeAttribute("data-leaving"); el.inert = false; }
    el.hidden = false;
  }
  function ghost(el, cls) {
    if (!motionOK() || !el.getClientRects().length) return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const wrap = document.createElement("div");
    wrap.className = "oaf-motion-ghost";
    wrap.setAttribute("aria-hidden", "true");
    wrap.inert = true;
    Object.assign(wrap.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    const c = el.cloneNode(true);
    for (const n of [c, ...c.querySelectorAll("[id]")]) n.removeAttribute("id");
    for (const n of c.querySelectorAll("[role=status], [aria-live]")) { n.removeAttribute("role"); n.removeAttribute("aria-live"); }
    c.removeAttribute("data-states");
    // v1.11: a cloned radio keeps its name and would take "checked" from the real group (the Chat target)
    for (const n of c.querySelectorAll("input[name]")) n.removeAttribute("name");
    c.hidden = false;
    if (cls) c.classList.add(cls);
    wrap.append(c);
    el.parentElement.insertBefore(wrap, el);
    setTimeout(() => wrap.remove(), animMs(c) + 40);
  }
  const GLIDE = ".oaf-canvas__stage .oaf-diagram-view__content, .oaf-canvas__tools";
  function glide(fn) {
    if (!motionOK()) return fn();
    const els = [...document.querySelectorAll(GLIDE)].filter((e) => e.getClientRects().length);
    const before = els.map((e) => e.getBoundingClientRect());
    const out = fn();
    els.forEach((e, i) => {
      for (const an of e.getAnimations()) if (an.id === "oaf-glide") an.cancel();
      if (!e.getClientRects().length) return;
      const a = before[i], b = e.getBoundingClientRect();
      const dx = a.left + a.width / 2 - (b.left + b.width / 2), dy = a.top + a.height / 2 - (b.top + b.height / 2);
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      const an = e.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: msOf(cssVar("--oaf-motion-duration-enter")), easing: cssVar("--oaf-motion-ease-in-out") });
      an.id = "oaf-glide";
    });
    return out;
  }
  function slideIndicator(prev, next) {
    if (!motionOK() || !prev || !next || prev === next) return;
    const pseudo = next.matches(".oaf-segmented__item") ? "::before" : next.matches(".oaf-tab") ? "::after" : null;
    if (!pseudo) return;
    const a = prev.getBoundingClientRect(), b = next.getBoundingClientRect();
    if (!b.width) return;
    next.animate([{ transform: `translateX(${a.left - b.left}px) scaleX(${a.width / b.width})` }, { transform: "none" }], { duration: msOf(cssVar("--oaf-motion-duration-normal")), easing: cssVar("--oaf-motion-ease-in-out"), pseudoElement: pseudo });
  }

  // ---- theme, brand
  if (q.get("theme")) html.dataset.theme = q.get("theme");
  if (!html.dataset.theme) html.dataset.theme = "dark";
  for (const f of document.querySelectorAll("iframe[data-mock-backdrop]")) {
    const u = new URL(f.getAttribute("src"), location.href);
    u.searchParams.set("chrome", "0");
    for (const k of ["theme", "freeze", "accent"]) if (q.get(k)) u.searchParams.set(k, q.get(k));
    if (u.href !== f.src) f.src = u.href;
  }
  if (q.get("accent")) html.style.setProperty("--oaf-brand-accent", q.get("accent"));
  if (q.get("accent-dark")) html.style.setProperty("--oaf-brand-accent-dark", q.get("accent-dark"));

  // ---- shell (shell round): fixtures, legacy upgrade, mode
  // Shared fixtures (mirror of CONTRIBUTING-SCREENS.md §5): one place for the shell and list data the mockups repeat.
  const FIXTURES = {
    user: { name: "Ana Pérez", initials: "AP", role: "Admin" },
    instance: "Acme",
    needsYou: 2,
    // agent authors (agents.html; CONTRIBUTING-SCREENS.md §5): "You" when the author is the current user
    authors: { "Daily news": "Ana Pérez", "Email replies": "Ana Pérez", "Research a topic": "Marta Gil", "Meeting notes": "Marta Gil", "Ticket triage": "Luis Romero" },
  };
  window.OAF_FIXTURES = FIXTURES;
  const app = document.querySelector(".oaf-app");
  // Screens still carrying the old top bar (copied before the shell round): drop it and add the floating button.
  if (app) {
    document.querySelectorAll(".oaf-topbar").forEach((el) => el.remove());
    const side = app.querySelector(".oaf-sidebar");
    if (side && !side.id) side.id = "oaf-drawer";
    if (side && !app.querySelector(".oaf-shell-float, .oaf-shell-ribbon")) {
      app.insertAdjacentHTML("afterbegin", `<div class="oaf-shell-float"><button class="oaf-btn oaf-btn--secondary oaf-btn--icon" type="button" data-nav-toggle aria-expanded="false" aria-controls="${side.id}" aria-label="Open navigation"><span class="oaf-icon oaf-icon--md" data-icon="menu" aria-hidden="true"></span></button></div>`);
    }
  }
  const SHELL_KEY = "oaf.shell";
  const stored = (() => { try { return localStorage.getItem(SHELL_KEY); } catch { return null; } })();
  if (app) {
    const declared = app.dataset.shell || "expanded";
    let mode = declared;
    if (declared !== "immersive" && (stored === "expanded" || stored === "rail")) mode = stored;
    if (["expanded", "rail", "immersive"].includes(q.get("shell"))) mode = q.get("shell");
    app.dataset.shell = mode;
    syncShellToggle();
  }
  function syncShellToggle() {
    const rail = app.dataset.shell === "rail";
    for (const b of app.querySelectorAll("[data-shell-toggle]")) {
      b.setAttribute("aria-expanded", String(!rail));
      b.setAttribute("aria-label", rail ? "Expand navigation" : "Collapse navigation");
    }
  }
  const overlayMQ = matchMedia("(max-width: 1023px)");
  const isOverlay = () => app && (app.dataset.shell === "immersive" || overlayMQ.matches);
  let navOpener = null;
  function openNav(opener) {
    if (!app || !isOverlay()) return;
    navOpener = opener ?? app.querySelector("[data-nav-toggle]");
    app.dataset.nav = "open";
    document.querySelectorAll("[data-nav-toggle]").forEach((b) => b.setAttribute("aria-expanded", "true"));
    for (const el of app.children) if (!el.matches(".oaf-sidebar")) el.inert = true;
    document.querySelector(".oaf-toast-region")?.setAttribute("inert", "");
    (app.querySelector(".oaf-sidebar [data-nav-close]") ?? app.querySelector(".oaf-sidebar a, .oaf-sidebar button"))?.focus();
  }
  function closeNav(returnFocus = true) {
    if (!app || app.dataset.nav !== "open") return;
    app.dataset.nav = "";
    document.querySelectorAll("[data-nav-toggle]").forEach((b) => b.setAttribute("aria-expanded", "false"));
    for (const el of app.children) el.inert = false;
    document.querySelector(".oaf-toast-region")?.removeAttribute("inert");
    if (returnFocus) (navOpener ?? app.querySelector("[data-nav-toggle]"))?.focus();
  }
  overlayMQ.addEventListener?.("change", () => { if (!isOverlay()) closeNav(false); });
  const visibleFocusables = (root) =>
    [...root.querySelectorAll('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((el) => el.offsetParent !== null && !el.closest("[hidden]"));
  // theme / detail level toggles (account menu)
  function syncToggles() {
    for (const b of document.querySelectorAll("[data-theme-toggle]")) setCheck(b, html.dataset.theme === "dark");
    for (const b of document.querySelectorAll("[data-level-toggle]")) setCheck(b, html.dataset.level === "technical");
  }
  function setCheck(b, on) {
    b.setAttribute("aria-checked", String(on));
    const hint = b.querySelector(".oaf-menu__hint");
    if (hint) hint.textContent = on ? "Yes" : "No";
  }

  // ---- catalogue: light | dark twins (ids are suffixed so references stay unique)
  const REFS = ["aria-describedby", "aria-labelledby", "aria-controls", "for", "list"];
  for (const block of document.querySelectorAll(".cat-pair")) {
    const light = document.createElement("div");
    light.dataset.theme = "light";
    light.className = "cat-pane";
    light.append(...block.childNodes);
    const dark = light.cloneNode(true);
    dark.dataset.theme = "dark";
    for (const el of dark.querySelectorAll("[id]")) el.id += "--dark";
    for (const attr of REFS)
      for (const el of dark.querySelectorAll(`[${attr}]`))
        el.setAttribute(attr, el.getAttribute(attr).split(/\s+/).map((id) => id + "--dark").join(" "));
    for (const el of dark.querySelectorAll('a[href^="#"]:not([href="#"])')) el.setAttribute("href", el.getAttribute("href") + "--dark");
    for (const el of dark.querySelectorAll("[name]")) if (el.type === "radio") el.name += "--dark";
    block.append(light, dark);
  }

  // ---- states and roles
  const states = meta("oaf-states");
  const roles = meta("oaf-roles");
  const levels = meta("oaf-levels");
  const variants = meta("oaf-variants"); // v1.11: design options of one screen (first = the recommended default)
  if (q.get("demo")) {
    q.set("play", "1");
    q.delete("state");
  }
  const match = (list, value) => {
    const items = list.split(/\s+/);
    const neg = items.filter((i) => i.startsWith("-")).map((i) => i.slice(1));
    return neg.length ? !neg.includes(value) : items.includes(value);
  };
  let tabState = null;
  let drawerStates = () => {}; // v1.8: set by the right panel section below
  let syncTargets = () => {}; // v1.11: set by the right panel section below (Chat target)
  let onStateEdges = () => {}; // v1.9: set by the diagram edges section below
  const edgeRuns = new Map(); // v1.9 diagram edges: diagram -> Map(edge key -> "run" | "live" | "failed")
  const hotNode = new Map(); // v1.9: diagram -> { hover, focus } slot keys
  const picked = new Map(); // v1.9: container id -> { href, view, user } of the node it shows (v1.10 user: a person chose it, not the state)
  function apply() { return glide(applyNow); }
  function applyNow() {
    const s = html.dataset.state ?? "";
    const r = html.dataset.role ?? "";
    const l = html.dataset.level ?? "";
    const vr = html.dataset.variant ?? "";
    for (const el of document.querySelectorAll("[data-states],[data-roles],[data-levels],[data-variants]")) {
      const okS = !el.dataset.states || match(el.dataset.states, s);
      const okR = !el.dataset.roles || match(el.dataset.roles, r);
      const okL = !el.dataset.levels || match(el.dataset.levels, l);
      const okV = !el.dataset.variants || match(el.dataset.variants, vr);
      const show = okS && okR && okL && okV;
      const was = !el.hidden;
      if (!show && was && el.matches(".oaf-last-step__text > *")) ghost(el, "oaf-last-step__ghost");
      el.hidden = !show;
      if (show && !was) announce(el);
    }
    if (s !== tabState) {
      tabState = s;
      for (const t of document.querySelectorAll('[role="tab"][data-tab-states]')) if (match(t.dataset.tabStates, s)) selectTab(t, { focus: false });
      drawerStates(s);
    }
    for (const el of document.querySelectorAll("[data-status-by-state]")) {
      el.dataset.statusDefault ??= el.dataset.status ?? "";
      const hit = el.dataset.statusByState.split(/\s+/).map((p) => p.split(":")).find(([k]) => k === s);
      el.dataset.status = hit ? hit[1] : el.dataset.statusDefault;
    }
    for (const el of document.querySelectorAll("details[data-open-levels]")) el.open = match(el.dataset.openLevels, l);
    for (const el of document.querySelectorAll("input[data-checked-states]")) el.checked = match(el.dataset.checkedStates, s);
    // v1.13: a clamped name (the panel head's h1) keeps its full words in its title: the text of its shown parts
    for (const el of document.querySelectorAll("[data-title-from-text]")) {
      const t = [...el.childNodes].filter((n) => n.nodeType === 3 || !n.hidden).map((n) => n.textContent).join("").replace(/\s+/g, " ").trim();
      if (t) el.title = t;
    }
    // v1.11: data-look-by-variant="none:hidden-visually" sets data-look in that variant (the chip in ?variant=none)
    for (const el of document.querySelectorAll("[data-look-by-variant]")) {
      const hit = el.dataset.lookByVariant.split(/\s+/).map((x) => x.split(":")).find(([k]) => k === vr);
      if (hit) el.dataset.look = hit[1];
      else delete el.dataset.look;
    }
    // a tab hidden by the role or state (Edit and Versions for viewers) never stays selected: the first shown tab is
    for (const list of document.querySelectorAll('[role="tablist"]')) {
      const sel = list.querySelector('[role="tab"][aria-selected="true"]');
      if (sel && sel.hidden) { const first = [...list.querySelectorAll('[role="tab"]')].find((t) => !t.hidden); if (first) selectTab(first, { focus: false }); }
    }
    syncTargets();
    onStateEdges();
  }
  function announce(el) {
    const src = el.matches("[data-announce]") ? el : el.querySelector("[data-announce]");
    if (!src) return;
    const region = src.closest("[data-live-scope]")?.querySelector("[data-live]") ?? document.querySelector("[data-live]");
    if (!region) return;
    region.textContent = "";
    setTimeout(() => (region.textContent = src.dataset.announce), 50); // update after mount, so it is announced
  }
  if (q.get("state")) html.dataset.state = q.get("state");
  if (!html.dataset.state && states.length) html.dataset.state = states[0];
  if (q.get("role")) html.dataset.role = q.get("role");
  if (q.get("level")) html.dataset.level = q.get("level");
  if (q.get("variant")) html.dataset.variant = q.get("variant");
  if (!html.dataset.variant && variants.length) html.dataset.variant = variants[0];
  const named = q.get("demo") && document.querySelector(`meta[name="oaf-sequence-${CSS.escape(q.get("demo"))}"]`);
  const sequence = meta(named ? named.name : "oaf-sequence").map((p) => p.split(":")).map(([s, t]) => [s, Number(t)]);
  if (q.get("play") && sequence.length) html.dataset.state = sequence[0][0];
  apply();
  syncToggles();
  if (q.get("nav") === "open") openNav();

  // ---- modals (builder-steps round): create agent, step history
  let dialog = null;
  let dialogOpener = null;
  const scrimOf = (d) => (d.previousElementSibling?.matches(".oaf-scrim") ? d.previousElementSibling : null);
  function openDialog(d, opener) {
    if (dialog && dialog !== d) closeDialog({ focus: false });
    closeNav(false);
    dialog = d;
    dialogOpener = opener ?? null;
    arrive(d);
    const scrim = scrimOf(d);
    if (scrim) arrive(scrim);
    for (const el of document.body.children) if (el !== d && el !== scrim && !el.matches(".mock-bar, script")) el.inert = true;
    document.querySelectorAll(`[aria-controls="${d.id}"][aria-haspopup="dialog"]`).forEach((b) => b.setAttribute("aria-expanded", "true"));
    ([...d.querySelectorAll("[autofocus]")].find((el) => el.getClientRects().length) ?? d).focus();
  }
  function closeDialog({ focus = true, target = null } = {}) {
    const d = dialog;
    if (!d) return;
    if (d.dataset.closeHref) {
      const u = new URL(d.dataset.closeHref, location.href);
      for (const k of ["theme", "chrome", "role", "level", "accent"]) if (q.get(k)) u.searchParams.set(k, q.get(k));
      location.href = u.href;
      return;
    }
    dialog = null;
    for (const el of document.body.children) el.inert = false;
    leave(d); // v1.7: animates out (inert meanwhile), hidden at the end; focus moves now
    const scrim = scrimOf(d);
    if (scrim) leave(scrim);
    document.querySelectorAll(`[aria-controls="${d.id}"][aria-haspopup="dialog"]`).forEach((b) => b.setAttribute("aria-expanded", "false"));
    if (target) {
      // reveal a target sitting in a hidden tab (builder below 960 px), then focus it
      if (!target.getClientRects().length)
        for (const t of document.querySelectorAll('[role="tab"][aria-controls]'))
          if (document.getElementById(t.getAttribute("aria-controls"))?.contains(target)) selectTab(t);
      // the same element in another presentation (diagram outline on mobile): [data-alt-for="<id>"]
      if (!target.getClientRects().length) target = [...document.querySelectorAll(`[data-alt-for~="${target.id}"]`)].find((el) => el.getClientRects().length) ?? target;
      // the chat drawer lies over the diagram below 960 px: slide it out (its handle stays) so the node is visible
      if (matchMedia("(max-width: 959px)").matches && !target.closest(".oaf-dock--drawer"))
        for (const dr of document.querySelectorAll(".oaf-dock--drawer:not([data-closed]):not([hidden])")) setDrawer(dr, false, { focus: false });
      target.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      target.focus({ preventScroll: true });
    } else if (focus) dialogOpener?.focus();
  }
  const startDialog = (q.get("dialog") && document.getElementById(q.get("dialog"))) || document.querySelector('[role="dialog"][aria-modal="true"]:not([hidden])');
  if (startDialog) openDialog(startDialog);

  // ---- in-place state switches (a run in the Runs view draws itself on the diagram)
  document.addEventListener("click", (e) => {
    const ss = e.target.closest("[data-set-state]");
    if (ss && !e.defaultPrevented) {
      e.preventDefault();
      html.dataset.state = ss.dataset.setState;
      apply();
      bar?.querySelectorAll("[data-mock-state]").forEach((a) => a.setAttribute("aria-current", String(a.dataset.mockState === html.dataset.state)));
      document.getElementById(ss.dataset.setStateFocus ?? "")?.focus();
    }
  });

  // ---- the right panel (v1.5 drawer, v1.8 views, v1.11 ONE panel with tabs): .oaf-dock--drawer over the canvas;
  // non-modal. head > [role=tablist] > [role=tab][aria-controls] (Chat · Edit · Runs · Versions; the builder:
  // Assistant · Edit); content > .oaf-dock__panel[role=tabpanel] (all mounted: each tab keeps its state) >
  // .oaf-dock__view × n (the tab's own view first, then the drill-ins it opened: a run, a node's details)
  const DRAWER_KEY = "oaf.drawer";
  const drawerOpener = new Map();
  const nodeReturn = new Map(); // panel id -> { node, view }: opened from a diagram node; × / Esc go back to it
  // function declarations: tab selection (selectTab → syncHandle) can run before this section, on the first apply()
  function shown(el) { return el.getClientRects().length > 0; }
  function tabsOf(d) { return [...d.querySelectorAll('[role="tablist"] [role="tab"]')]; }
  function selectedTab(d) { return tabsOf(d).find((t) => t.getAttribute("aria-selected") === "true") ?? null; }
  function tabOfPanel(p) { return document.querySelector(`[role="tab"][aria-controls="${p.id}"]`); }
  function viewsIn(p) { return p ? [...p.querySelectorAll(":scope > .oaf-dock__view")] : []; }
  function currentView(d) {
    const t = selectedTab(d);
    const p = t ? document.getElementById(t.getAttribute("aria-controls")) : d.querySelector(":scope > .oaf-dock__content");
    return viewsIn(p).find((v) => !v.hidden) ?? null;
  }
  function handleOf(d) { return document.querySelector(`.oaf-dock__handle[aria-controls="${d.id}"]`); }
  function returnNode(d) { const r = nodeReturn.get(d.id); return r && r.view === currentView(d) && r.node.isConnected && shown(r.node) ? r.node : null; }
  function syncDrawer(d) {
    const open = !d.hasAttribute("data-closed");
    for (const b of document.querySelectorAll(`[data-drawer-open="${d.id}"]`)) b.setAttribute("aria-expanded", String(open));
    const wide = d.dataset.size === "wide";
    for (const b of d.querySelectorAll("[data-drawer-size]")) {
      b.setAttribute("aria-pressed", String(wide));
      const ic = b.querySelector(".oaf-icon");
      if (ic) ic.dataset.icon = wide ? "minimize" : "maximize";
    }
    syncHandle(d);
    syncPicked(d);
  }
  // the ribbon's label and icon follow the selected tab (v1.11: named after the last tab, and it reopens it)
  function syncHandle(el) {
    const d = el?.closest?.(".oaf-dock--drawer");
    const h = d && handleOf(d);
    const tab = d && selectedTab(d);
    if (!tab) return;
    // the ribbon and (v1.12) the peek's expand button
    for (const label of document.querySelectorAll(`[data-drawer-open="${d.id}"] [data-handle-label]`)) label.textContent = tab.dataset.label ?? tab.textContent.trim();
    if (!h) return;
    const icon = h.querySelector("[data-handle-icon]");
    const iconName = tab.querySelector(".oaf-icon")?.dataset.icon;
    if (icon && iconName) icon.dataset.icon = iconName;
    if (tab.getAttribute("aria-keyshortcuts")) h.setAttribute("aria-keyshortcuts", tab.getAttribute("aria-keyshortcuts"));
  }
  // show a view: select the tab that holds it, then show it among its panel's views (a drill-in or back)
  function showView(d, v) {
    if (!v) return;
    const p = v.closest(".oaf-dock__panel");
    const t = p && tabOfPanel(p);
    if (t && t.getAttribute("aria-selected") !== "true") selectTab(t, { focus: false });
    if (v.hidden) for (const x of viewsIn(p ?? v.parentElement)) x.hidden = x !== v;
    syncDrawer(d);
  }
  // focus on open: the selected tab; inside a drill-in (a run, a node's details), its title
  const focusInto = (d, { title = false } = {}) => {
    const v = currentView(d);
    const drill = v && v.previousElementSibling?.matches(".oaf-dock__view");
    const tab = selectedTab(d);
    if (!title && !drill && tab) return tab.focus();
    ([...(v?.querySelectorAll("[data-drawer-focus]") ?? [])].find(shown) ?? v?.querySelector(".oaf-dock__title") ?? tab)?.focus();
  };
  // v1.11: the ribbon travels with its panel: it leaves moving left as the panel arrives ([data-leaving], CSS)
  function ribbonLeave(h) {
    const token = (h._leave = (h._leave ?? 0) + 1);
    h.setAttribute("data-leaving", "");
    h.inert = true;
    setTimeout(() => { if (h._leave !== token) return; h.removeAttribute("data-leaving"); h.inert = false; }, animMs(h) + 20);
  }
  // Open: focus to the selected tab (the last one used). Closed by × or Esc: focus to the node that opened it (when it
  // still shows that view), else the ribbon. Closed by an opener that toggles: focus stays on that opener.
  function setDrawer(d, open, { focus = true, opener = null } = {}) {
    if (open && opener) drawerOpener.set(d.id, opener);
    const back = open ? null : returnNode(d);
    if (!open) nodeReturn.delete(d.id);
    const h = handleOf(d);
    const ribbonWasShown = !!h && shown(h);
    if (h) { h.hidden = false; if (!open) { h._leave = (h._leave ?? 0) + 1; h.removeAttribute("data-leaving"); h.inert = false; } }
    glide(() => {
      d.toggleAttribute("data-closed", !open);
      syncDrawer(d);
    });
    if (open && h && ribbonWasShown && motionOK()) ribbonLeave(h);
    if (!focus) return;
    if (open) focusInto(d);
    else (back ?? (h && shown(h) ? h : d.querySelector(".oaf-dock__expand")))?.focus(); // v1.12: below 600 px, the peek's expand
  }
  // open the panel on a tab (a shortcut, an opener with data-drawer-tab); already open: select it and focus it
  function openTab(d, tab, { opener = null } = {}) {
    const closed = d.hasAttribute("data-closed") || d.hidden;
    if (tab.getAttribute("aria-selected") !== "true") selectTab(tab, { focus: false });
    if (closed) setDrawer(d, true, { opener });
    else tab.focus();
  }
  // a field a node opened: its block is marked, scrolled into view, and its first control focused
  const FIELD = 'input:not([type="hidden"]), select, textarea, button, a[href], [tabindex]:not([tabindex="-1"])';
  function markTarget(t, { focus = true, scroll = true } = {}) {
    if (t.matches("details")) t.open = true;
    const f = t.matches(`${FIELD}, [tabindex="-1"]`) ? t : [...t.querySelectorAll(FIELD)].find((x) => shown(x) && !x.matches("summary")) ?? t.querySelector("summary");
    for (const m of document.querySelectorAll("[data-node-target]")) m.removeAttribute("data-node-target");
    const block = t.closest("[data-node-block]") ?? (f ?? t).closest(".oaf-field, .oaf-check, .oaf-switch-row, .oaf-fieldset, details") ?? t;
    if (!block.matches(".oaf-dock__title")) block.setAttribute("data-node-target", "");
    if (scroll) block.scrollIntoView({ block: "center", behavior: motionOK() ? "smooth" : "auto" });
    if (focus) f?.focus({ preventScroll: true });
  }
  const savedDrawer = (() => { try { return localStorage.getItem(DRAWER_KEY); } catch { return null; } })();
  for (const d of document.querySelectorAll(".oaf-dock--drawer")) {
    const size = q.get("drawer") === "wide" ? "wide" : q.get("drawer") ? null : savedDrawer;
    if (size === "wide") d.dataset.size = "wide";
    if (q.get("drawer") === "closed") d.setAttribute("data-closed", "");
    // v1.12: entering an agent on a phone, the sheet starts as its peek (identity + Publish), expandable
    if (!q.get("drawer") && d.hasAttribute("data-peek-on-entry") && matchMedia("(max-width: 599px)").matches) d.setAttribute("data-closed", "");
    syncDrawer(d);
    const id = d.querySelector(".oaf-dock__identity");
    if (id && "ResizeObserver" in window) new ResizeObserver(() => syncPeek(d)).observe(id);
    syncPeek(d);
  }
  // v1.12: the peek of the closed bottom sheet (< 600 px) is as tall as the head's identity (name, status, Publish)
  function syncPeek(d) {
    const id = d.querySelector(".oaf-dock__identity");
    if (!id || !d.parentElement) return;
    const h = Math.ceil(id.getBoundingClientRect().bottom - d.getBoundingClientRect().top);
    if (h > 0) d.parentElement.style.setProperty("--_peek", `${h}px`);
  }
  // v1.8: states open the panel on a view (agent-diagram node-selected, run-trace, viewer-node; agent-anatomy runs)
  let drawerState = null;
  drawerStates = (s) => {
    if (s === drawerState) return;
    drawerState = s;
    for (const d of document.querySelectorAll(".oaf-dock--drawer[data-open-states]")) {
      const v = [...d.querySelectorAll(".oaf-dock__view[data-view-states]")].find((x) => match(x.dataset.viewStates, s));
      if (v && match(d.dataset.openStates, s)) {
        showView(d, v);
        if (d.hasAttribute("data-closed")) setDrawer(d, true, { focus: false });
        const t = document.getElementById(v.dataset.stateTarget ?? "");
        if (t) requestAnimationFrame(() => markTarget(t, { focus: false }));
        if (t) pickNode(d, `#${t.id}`, { user: false }); // v1.10: marked by the state: selected look, static edges
      } else if (!d.hasAttribute("data-closed") && currentView(d)?.dataset.viewStates) {
        // leaving a state-driven view: back to its tab's own view (v1.12: the panel stays open, as on entry)
        const root = viewsIn(currentView(d).parentElement)[0];
        if (root && root !== currentView(d)) showView(d, root);
      }
    }
  };
  drawerStates(html.dataset.state ?? "");
  // a link to something inside the panel (a diagram node → its field or its details) opens it there first
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]:not([href="#"])');
    const t = a && document.getElementById(decodeURIComponent(a.getAttribute("href").slice(1)));
    const d = t?.closest(".oaf-dock--drawer");
    if (!d || a.closest("[data-dialog-close]")) return;
    e.preventDefault();
    const v = t.closest(".oaf-dock__view");
    if (v && currentView(d) !== v) { nodeReturn.delete(d.id); showView(d, v); }
    const panel = t.closest('[role="tabpanel"]');
    const tab = panel && tabOfPanel(panel);
    if (tab && tab.getAttribute("aria-selected") !== "true") selectTab(tab, { focus: false });
    if (d.hasAttribute("data-closed")) setDrawer(d, true, { focus: false });
    if (a.closest(".oaf-diagram, .oaf-diagram-outline")) {
      nodeReturn.set(d.id, { node: a, view: currentView(d) });
      pickNode(d, a.getAttribute("href")); // v1.9: the node stays selected while its field or details show
    }
    history.replaceState(null, "", a.getAttribute("href"));
    markTarget(t);
  }, true);
  document.addEventListener("click", (e) => {
    const o = e.target.closest("[data-drawer-open]");
    const d = o && document.getElementById(o.dataset.drawerOpen);
    if (d) {
      e.preventDefault();
      const tab = o.dataset.drawerTab && document.getElementById(o.dataset.drawerTab);
      if (tab) { nodeReturn.delete(d.id); openTab(d, tab, { opener: o }); return; }
      if (d.hasAttribute("data-closed") || d.hidden) setDrawer(d, true, { opener: o });
      else setDrawer(d, false, { focus: o.matches(".oaf-dock__handle") });
      return;
    }
    const sh = e.target.closest("[data-drawer-show]");
    const sv = sh && document.getElementById(sh.dataset.drawerShow);
    const sd = sv?.closest(".oaf-dock--drawer");
    if (sd) {
      e.preventDefault();
      nodeReturn.delete(sd.id);
      showView(sd, sv);
      if (sd.hasAttribute("data-closed")) setDrawer(sd, true);
      else focusInto(sd, { title: true });
      return;
    }
    const c = e.target.closest("[data-drawer-close]");
    if (c?.closest(".oaf-dock--drawer")) {
      e.preventDefault();
      setDrawer(c.closest(".oaf-dock--drawer"), false);
      return;
    }
    const z = e.target.closest("[data-drawer-size]");
    const zd = z?.closest(".oaf-dock--drawer");
    if (zd) {
      if (zd.dataset.size === "wide") delete zd.dataset.size;
      else zd.dataset.size = "wide";
      try { localStorage.setItem(DRAWER_KEY, zd.dataset.size ?? "narrow"); } catch {}
      glide(() => syncDrawer(zd));
    }
  });
  // Esc closes the whole panel from any tab (never switches tabs or views), not from a text field or with a menu open;
  // when a node opened it, Esc also works from the node's field (not from a composer) and focus goes back to the node
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || dialog || app?.dataset.nav === "open") return;
    const d = e.target.closest?.(".oaf-dock--drawer:not([data-closed])");
    if (!d || document.querySelector('[aria-haspopup="menu"][aria-expanded="true"]:not([data-mock-static])')) return;
    if (e.target.matches("input:not([type=radio]):not([type=checkbox]), textarea, select") && !(returnNode(d) && !e.target.closest(".oaf-composer"))) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    setDrawer(d, false);
  }, true);
  // v1.11 shortcuts: Alt+Shift+<letter> (Option+Shift on a Mac) opens the panel on that tab: C Chat, E Edit, R Runs,
  // V Versions; the builder A Assistant. [role=tab][data-shortcut="KeyC"] + aria-keyshortcuts. Matched on the physical
  // key (e.code), never inside a text field (so Option+Shift still types there), not with a modal or the nav open.
  // Alt+Shift+letter is free in Chrome, Firefox, Safari and Edge on every OS and in NVDA, JAWS and VoiceOver (unlike
  // Alt+digit, which switches browser tabs in Firefox on Linux, or Ctrl/Cmd+letter).
  document.addEventListener("keydown", (e) => {
    if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || !/^Key[A-Z]$/.test(e.code) || dialog || app?.dataset.nav === "open") return;
    if (e.target.matches?.('input:not([type=radio]):not([type=checkbox]), textarea, select, [contenteditable=""], [contenteditable="true"]')) return;
    const tab = [...document.querySelectorAll(`.oaf-dock--drawer [role="tab"][data-shortcut="${e.code}"]`)].find((t) => !t.hidden && !t.closest("[hidden]"));
    if (!tab) return;
    e.preventDefault();
    const d = tab.closest(".oaf-dock--drawer");
    nodeReturn.delete(d.id);
    openTab(d, tab, { opener: document.activeElement });
  });
  // v1.11 Chat target: "Published vN | Draft" radios [data-show="<pane id>"] in a [data-remember="<key>"] group: the
  // pane of the checked one shows (each target keeps its own conversation), the choice is remembered. A
  // [data-suggest="<tab id>"] line appears when Chat is entered from that tab (Edit) while Published is chosen: it
  // suggests Draft and never switches by itself
  function syncTarget(g) {
    for (const r of g.querySelectorAll("input[data-show]")) { const p = document.getElementById(r.dataset.show); if (p) p.hidden = !r.checked; }
    const sug = g.closest(".oaf-dock__view")?.querySelector("[data-suggest]");
    if (sug && g.querySelector('input[value="draft"]:checked')) sug.hidden = true;
  }
  syncTargets = () => { for (const g of document.querySelectorAll("[data-remember]")) syncTarget(g); };
  for (const g of document.querySelectorAll("[data-remember]")) {
    let saved = null;
    try { saved = localStorage.getItem(g.dataset.remember); } catch {}
    const r = saved && !(q.get("state") && g.querySelector("[data-checked-states]")) && g.querySelector(`input[data-show][value="${CSS.escape(saved)}"]`);
    if (r) r.checked = true;
    syncTarget(g);
  }
  document.addEventListener("change", (e) => {
    const g = e.target.closest?.("[data-remember]");
    if (!g || !e.target.matches("input[data-show]")) return;
    try { localStorage.setItem(g.dataset.remember, e.target.value); } catch {}
    syncTarget(g);
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-target-pick]");
    const r = b && document.querySelector(`input[data-show][value="${CSS.escape(b.dataset.targetPick)}"]`);
    if (!r) return;
    r.checked = true;
    r.dispatchEvent(new Event("change", { bubbles: true }));
    r.focus();
  });

  // ---- diagram edges (v1.9): one SVG path per edge, left to right, an arrowhead into every node. Inputs -> agent and
  // agent -> capabilities join adjacent stages through a bus in the middle of the gap; v1.10: the agent -> output edges
  // leave the agent's right border level with its name, climb a lane of their own between the agent and the capability
  // bus, cross above the capabilities column (over its title) and come down the gap before the output (capabilities
  // only talk to the agent). Around the hovered / focused / chosen node its edges carry a moving flow and the others
  // step back; a state's own selected mark changes no edge (only a person or a run moves a line); a run
  // (data-flow-by-state="state:a>b,b>c*,c>d! …": done, * on it now, ! failed there) draws its path in step order.
  // The CSS connectors stay without JS and when the diagram is stacked (< 960 px). Reduced motion: static strokes.
  function pxVar(el, n) { return parseFloat(getComputedStyle(el).getPropertyValue(n)) || 0; }
  function diagramsNow() { return [...document.querySelectorAll(".oaf-diagram")]; }
  function nodeOf(slot) { return slot.querySelector(":scope > .oaf-diagram__node"); }
  function slotsOf(dg) {
    const stages = [...dg.querySelectorAll(":scope > .oaf-diagram__stages > .oaf-diagram__stage")];
    return stages.map((st, si) =>
      [...st.querySelectorAll(":scope > .oaf-diagram__nodes > .oaf-diagram__slot")]
        .map((s, i) => { s.dataset.node ??= `s${si}n${i}`; return s; })
        .filter((s) => !s.matches(".oaf-diagram__slot--ghost") && nodeOf(s) && s.getClientRects().length));
  }
  function edgePath(x1, y1, bx, x2, y2, r) {
    const dy = y2 - y1;
    if (Math.abs(dy) < 1) return `M${x1} ${y1}H${x2}`;
    const s = Math.sign(dy);
    r = Math.max(0, Math.min(r, Math.abs(dy) / 2, bx - x1, x2 - bx));
    return `M${x1} ${y1}H${bx - r}Q${bx} ${y1} ${bx} ${y1 + s * r}V${y2 - s * r}Q${bx} ${y2} ${bx + r} ${y2}H${x2}`;
  }
  // a polyline with rounded corners (radius r, smaller where a segment is short); points are [x, y]
  function roundedPath(pts, r) {
    const P = pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) >= 0.5);
    let d = `M${P[0][0]} ${P[0][1]}`;
    for (let i = 1; i < P.length - 1; i++) {
      const [a, b, c] = [P[i - 1], P[i], P[i + 1]];
      const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
      const k = Math.max(0, Math.min(r, (i === 1 ? l1 : l1 / 2), (i === P.length - 2 ? l2 : l2 / 2)));
      const p1 = [b[0] + ((a[0] - b[0]) / l1) * k, b[1] + ((a[1] - b[1]) / l1) * k];
      const p2 = [b[0] + ((c[0] - b[0]) / l2) * k, b[1] + ((c[1] - b[1]) / l2) * k];
      d += `L${p1[0]} ${p1[1]}Q${b[0]} ${b[1]} ${p2[0]} ${p2[1]}`;
    }
    const z = P[P.length - 1];
    return `${d}L${z[0]} ${z[1]}`;
  }
  function drawEdges(dg) {
    const stagesEl = dg.querySelector(":scope > .oaf-diagram__stages");
    let svg = dg.querySelector(":scope > .oaf-diagram__edges");
    const flat = !stagesEl || !dg.getClientRects().length || getComputedStyle(stagesEl).gridTemplateColumns.trim().split(/\s+/).length < 2;
    if (flat) { svg?.remove(); dg.removeAttribute("data-edges"); return null; }
    if (!svg) {
      dg.insertAdjacentHTML("afterbegin", '<svg class="oaf-diagram__edges" aria-hidden="true" focusable="false"></svg>'); // parsed: SVG namespace
      svg = dg.firstElementChild;
    }
    dg.setAttribute("data-edges", "");
    const box = dg.getBoundingClientRect();
    const head = pxVar(dg, "--oaf-diagram-edge-head"), rad = pxVar(dg, "--oaf-diagram-edge-radius");
    const cols = slotsOf(dg);
    const stageEls = [...dg.querySelectorAll(":scope > .oaf-diagram__stages > .oaf-diagram__stage")];
    const seen = new Set();
    const rel = (r) => ({ left: r.left - box.left, right: r.right - box.left, top: r.top - box.top, bottom: r.bottom - box.top, cy: r.top + r.height / 2 - box.top });
    const rects = cols.map((c) => c.map((s) => rel(nodeOf(s).getBoundingClientRect())));
    const put = (a, b, d, tx, y2) => {
      const key = `${a.dataset.node}>${b.dataset.node}`;
      seen.add(key);
      let g = [...svg.children].find((x) => x.dataset.key === key);
      if (!g) {
        g = document.createElementNS(svg.namespaceURI, "g");
        g.setAttribute("class", "oaf-diagram__edge");
        Object.assign(g.dataset, { key, from: a.dataset.node, to: b.dataset.node });
        for (const c of ["line", "flow", "head"]) {
          const p = document.createElementNS(svg.namespaceURI, "path");
          p.setAttribute("class", `oaf-diagram__edge-${c}`);
          g.append(p);
        }
        g.addEventListener("animationend", (e) => { if (e.animationName === "oaf-edge-draw") g.removeAttribute("data-draw"); });
        svg.append(g);
      }
      const [line, flow, tip] = g.children;
      if (line.getAttribute("d") !== d) {
        line.setAttribute("d", d);
        flow.setAttribute("d", d);
        tip.setAttribute("d", `M${tx - head} ${y2 - head * 0.75}L${tx} ${y2}L${tx - head} ${y2 + head * 0.75}Z`);
        g.style.setProperty("--_len", `${Math.ceil(line.getTotalLength())}px`);
      }
      g.toggleAttribute("data-gone", [a, b].some((s) => nodeOf(s).dataset.status === "removed"));
    };
    // adjacent stages through the bus in the middle of the gap: inputs -> agent, agent -> capabilities (and, in a
    // diagram with fewer than four stages, every pair of neighbours)
    // v1.15 a workflow canvas names its edges (data-graph="a>b,…"): a step's output to the next step's input
    const graph = (dg.dataset.graph ?? "").split(",").map((e) => e.trim().split(">")).filter((e) => e.length === 2);
    if (graph.length) {
      const at = new Map();
      cols.forEach((c, ci) => c.forEach((s, si) => at.set(s.dataset.node, [ci, si])));
      for (const [fk, tk] of graph) {
        const f = at.get(fk), t = at.get(tk);
        if (!f || !t || t[0] === 0) continue; // a node hidden in this state draws no edge
        const ra = rects[f[0]][f[1]], rb = rects[t[0]][t[1]];
        const bx = (Math.max(...rects[t[0] - 1].map((r) => r.right), ra.right) + Math.min(...rects[t[0]].map((r) => r.left))) / 2;
        put(cols[f[0]][f[1]], cols[t[0]][t[1]], edgePath(ra.right, ra.cy, bx, rb.left - head, rb.cy, rad), rb.left, rb.cy);
      }
      for (const g of [...svg.children]) if (!seen.has(g.dataset.key)) g.remove();
      return svg;
    }
    const pairs = cols.length >= 4 ? [0, 1] : cols.map((_, i) => i).slice(0, -1);
    for (const i of pairs) {
      const A = cols[i], B = cols[i + 1];
      if (!A.length || !B.length) continue;
      const ra = rects[i], rb = rects[i + 1];
      const bx = (Math.max(...ra.map((r) => r.right)) + Math.min(...rb.map((r) => r.left))) / 2;
      A.forEach((a, ai) => B.forEach((b, bi) => {
        const x1 = ra[ai].right, y1 = ra[ai].cy, tx = rb[bi].left, y2 = rb[bi].cy;
        put(a, b, edgePath(x1, y1, bx, tx - head, y2, rad), tx, y2);
      }));
    }
    // v1.10: agent -> output. Straight across the capabilities column when nothing of it (title, nodes, "Add" slots,
    // the capability bus) is in the way at the height it leaves the agent; otherwise around the column, over its title
    if (cols.length >= 4 && cols[1].length && cols[3].length && stageEls[2]) {
      const cap = rel(stageEls[2].getBoundingClientRect());
      const capL = Math.min(cap.left, ...rects[2].map((r) => r.left)), capR = Math.max(cap.right, ...rects[2].map((r) => r.right));
      const agR = Math.max(...rects[1].map((r) => r.right));
      const capBus = (agR + Math.min(capL, ...rects[2].map((r) => r.left))) / 2;
      const lane1 = (agR + capBus) / 2; // between the agent and the capability bus: never on a capability line
      const outL = Math.min(...rects[3].map((r) => r.left));
      const lane2 = (capR + outL) / 2;
      const top = Math.min(cap.top, ...rects[2].map((r) => r.top)) - head - rad; // clear of the column's title
      cols[1].forEach((a, ai) => {
        const ra = rects[1][ai];
        // level with the agent's name (its head row), well above the centre where the capability edges leave
        const headEl = nodeOf(a).querySelector(":scope > .oaf-diagram__head") ?? nodeOf(a);
        const hr = rel(headEl.getBoundingClientRect());
        const y1 = Math.min(hr.cy, ra.cy - 2 * rad - head);
        // what a straight run at y1 would meet: every box of the column, and the capability bus (agent centre <-> caps)
        const clr = head + rad;
        const inCol = [...stageEls[2].querySelectorAll(".oaf-diagram__stage-title, .oaf-diagram__node, .oaf-diagram__ghost")]
          .filter((e) => e.getClientRects().length).map((e) => rel(e.getBoundingClientRect()));
        const busYs = rects[2].length ? [ra.cy, ...rects[2].map((r) => r.cy)] : [];
        const clear = inCol.every((r) => y1 < r.top - clr || y1 > r.bottom + clr)
          && (!busYs.length || y1 < Math.min(...busYs) - clr || y1 > Math.max(...busYs) + clr);
        a.dataset.outRoute = clear ? "straight" : "around";
        cols[3].forEach((b, bi) => {
          const tx = rects[3][bi].left, y2 = rects[3][bi].cy;
          const pts = clear
            ? [[ra.right, y1], [lane2, y1], [lane2, y2], [tx - head, y2]]
            : [[ra.right, y1], [lane1, y1], [lane1, top], [lane2, top], [lane2, y2], [tx - head, y2]];
          put(a, b, roundedPath(pts, rad), tx, y2);
        });
      });
    }
    for (const g of [...svg.children]) if (!seen.has(g.dataset.key)) g.remove();
    return svg;
  }
  // the node whose field or details the right container shows (v1.9): aria-current="true" on its link(s), graph and outline
  function pickNode(d, href, { user = true } = {}) {
    if (href) picked.set(d.id, { href, view: currentView(d), user });
    else picked.delete(d.id);
    markPicked();
  }
  function syncPicked(d) {
    const p = picked.get(d.id);
    if (p && (d.hasAttribute("data-closed") || d.hidden || currentView(d) !== p.view)) picked.delete(d.id);
    markPicked();
  }
  function markPicked() {
    const hrefs = new Set([...picked.values()].map((p) => p.href));
    for (const a of document.querySelectorAll(".oaf-diagram a[href].oaf-diagram__open, .oaf-diagram a[href].oaf-diagram__facet, .oaf-diagram-outline a[href].oaf-list__title")) {
      if (hrefs.has(a.getAttribute("href"))) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    }
    for (const dg of diagramsNow()) paintEdges(dg);
  }
  function keyOfEl(el) { return el?.closest?.(".oaf-diagram__slot")?.dataset.node ?? null; }
  function paintEdges(dg) {
    const svg = dg.querySelector(":scope > .oaf-diagram__edges");
    if (!svg) return;
    const run = edgeRuns.get(dg) ?? new Map();
    const h = hotNode.get(dg) ?? {};
    // v1.10: only a person (hover, focus, the node they chose: aria-current) or a run moves a line; a state's own
    // data-status="selected" mark keeps the selected look on its node and leaves the edges as they are
    const mine = new Set([...picked.values()].filter((p) => p.user).map((p) => p.href));
    const sel = [...dg.querySelectorAll('[aria-current="true"]')].find((a) => mine.has(a.getAttribute("href")));
    const focus = h.hover ?? h.focus ?? keyOfEl(sel);
    for (const g of [...svg.children]) {
      const { from, to, key } = g.dataset;
      let st = run.get(key) ?? (run.size ? "dim" : "");
      if (focus && st !== "failed") st = from === focus || to === focus ? "active" : "dim";
      if (st) g.dataset.edge = st;
      else delete g.dataset.edge;
      if (st === "active" && svg.lastElementChild !== g) svg.append(g); // drawn over the dimmed edges it shares the bus with
    }
  }
  function flowSpec(dg, s) {
    let spec = dg.dataset.flow ?? "";
    for (const part of (dg.dataset.flowByState ?? "").trim().split(/\s+/).filter(Boolean)) {
      const i = part.indexOf(":");
      if (part.slice(0, i).split("|").includes(s)) spec = part.slice(i + 1);
    }
    return spec.split(",").filter(Boolean).map((e) => {
      const kind = e.endsWith("!") ? "failed" : e.endsWith("*") ? "live" : "run";
      return { key: e.replace(/[!*]$/, ""), kind };
    });
  }
  function syncEdges() {
    const s = html.dataset.state ?? "";
    const stagger = msOf(cssVar("--oaf-diagram-edge-draw-stagger"));
    for (const dg of diagramsNow()) {
      const svg = drawEdges(dg);
      const list = flowSpec(dg, s);
      const prev = edgeRuns.get(dg) ?? new Map();
      edgeRuns.set(dg, new Map(list.map((e) => [e.key, e.kind])));
      if (!svg) continue;
      let i = 0;
      // failed edges first: the trunk they share with the taken path keeps the path's colour; only their branch is red
      for (const e of [...list.filter((x) => x.kind === "failed"), ...list.filter((x) => x.kind !== "failed")]) {
        const g = [...svg.children].find((x) => x.dataset.key === e.key);
        if (!g) continue;
        if (prev.has(e.key)) continue;
        svg.append(g); // the path in step order, over the edges it shares the bus with
        if (motionOK() && e.kind !== "failed") {
          g.style.setProperty("--_delay", `${i++ * stagger}ms`);
          g.setAttribute("data-draw", "");
        }
      }
      for (const g of svg.querySelectorAll("[data-draw]")) if (!edgeRuns.get(dg).has(g.dataset.key)) g.removeAttribute("data-draw");
      paintEdges(dg);
    }
  }
  onStateEdges = syncEdges;
  let edgeFrame = 0;
  const redrawEdges = () => {
    cancelAnimationFrame(edgeFrame);
    edgeFrame = requestAnimationFrame(() => { for (const dg of diagramsNow()) { drawEdges(dg); paintEdges(dg); } });
  };
  if ("ResizeObserver" in window) {
    const ro = new ResizeObserver(redrawEdges);
    for (const dg of diagramsNow()) { ro.observe(dg); for (const n of dg.querySelectorAll(".oaf-diagram__node")) ro.observe(n); }
  }
  addEventListener("resize", redrawEdges);
  document.fonts?.ready.then(redrawEdges);
  const setHot = (el, kind, on) => {
    const dg = el?.closest?.(".oaf-diagram");
    if (!dg) return;
    const h = hotNode.get(dg) ?? {};
    h[kind] = on ? keyOfEl(el) : null;
    hotNode.set(dg, h);
    paintEdges(dg);
  };
  document.addEventListener("pointerover", (e) => { const n = e.target.closest?.(".oaf-diagram__node"); if (n) setHot(n, "hover", true); });
  document.addEventListener("pointerout", (e) => {
    const n = e.target.closest?.(".oaf-diagram__node");
    if (n && !n.contains(e.relatedTarget)) setHot(n, "hover", false);
  });
  document.addEventListener("focusin", (e) => { const n = e.target.closest?.(".oaf-diagram__node"); if (n) setHot(n, "focus", true); });
  document.addEventListener("focusout", (e) => {
    const n = e.target.closest?.(".oaf-diagram__node");
    if (n && !n.contains(e.relatedTarget)) setHot(n, "focus", false);
  });
  // the flow is a loop: it rests while nobody can see it
  document.addEventListener("visibilitychange", () => html.toggleAttribute("data-flow-paused", document.hidden));
  // v1.10: the page's first paint of the edges (its state, its run, a state's mark) is not motion: no colour fade until
  // the page has settled; after that only a person or a run changes a line
  html.setAttribute("data-edges-settling", "");
  const settled = () => requestAnimationFrame(() => requestAnimationFrame(() => html.removeAttribute("data-edges-settling")));
  if (document.readyState === "complete") settled();
  else addEventListener("load", settled, { once: true });
  syncEdges();

  // ---- simulated timing
  const fmt = (t) => (t < 60 ? `${t} s` : `${Math.floor(t / 60)} min ${String(t % 60).padStart(2, "0")} s`);
  const clocks = [...document.querySelectorAll("[data-elapsed]")].map((el) => ({ el, t: Number(el.dataset.elapsed) || 0 }));
  for (const c of clocks) c.el.textContent = fmt(c.t);
  if (!q.get("freeze") && clocks.length)
    setInterval(() => {
      for (const c of clocks) if (!c.el.closest("[hidden]")) c.el.textContent = fmt(++c.t);
    }, 1000);

  function play() {
    for (const [s, t] of sequence)
      setTimeout(() => {
        html.dataset.state = s;
        apply();
        bar?.querySelectorAll("[data-mock-state]").forEach((a) => a.setAttribute("aria-current", String(a.dataset.mockState === s)));
      }, t * 1000);
  }
  if (q.get("play") && sequence.length) play();

  // ---- behaviour: nav drawer, menus, tabs, dismiss
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-nav-toggle]");
    if (t) {
      app?.dataset.nav === "open" ? closeNav() : openNav(t);
      return;
    }
    if (e.target.closest("[data-nav-close]")) {
      closeNav();
      return;
    }
    if (app?.dataset.nav === "open" && !e.target.closest(".oaf-sidebar")) closeNav();
    const st = e.target.closest("[data-shell-toggle]");
    if (st && app) {
      // v1.7: the column changes at once; the page glides from where it was and the labels fade in
      const mainEl = app.querySelector(".oaf-main");
      const a = mainEl?.getBoundingClientRect();
      app.dataset.shell = app.dataset.shell === "rail" ? "expanded" : "rail";
      if (motionOK() && mainEl) {
        const b = mainEl.getBoundingClientRect();
        mainEl.animate([{ transform: `translateX(${a.left - b.left}px)` }, { transform: "none" }], { duration: msOf(cssVar("--oaf-motion-duration-enter")), easing: cssVar("--oaf-motion-ease-in-out") });
        app.dataset.shellAnim = "";
        setTimeout(() => delete app.dataset.shellAnim, msOf(cssVar("--oaf-motion-duration-enter")) + 40);
      }
      try { localStorage.setItem(SHELL_KEY, app.dataset.shell); } catch {}
      syncShellToggle();
    }
    if (e.target.closest("[data-theme-toggle]")) {
      html.dataset.theme = html.dataset.theme === "dark" ? "light" : "dark";
      syncToggles();
    }
    if (e.target.closest("[data-level-toggle]")) {
      if (html.dataset.level === "technical") delete html.dataset.level;
      else html.dataset.level = "technical";
      apply();
      syncToggles();
    }

    const mb = e.target.closest('[aria-haspopup="menu"][aria-controls]:not([data-mock-static])');
    for (const open of document.querySelectorAll('[aria-haspopup="menu"][aria-expanded="true"]:not([data-mock-static])'))
      if (open !== mb && !e.target.closest(`#${open.getAttribute("aria-controls")}`)) setMenu(open, false);
    if (mb) setMenu(mb, mb.getAttribute("aria-expanded") !== "true");
    const mi = e.target.closest('[role^="menuitem"]:not([aria-disabled="true"])');
    // v1.15: the controlled element may hold a search field and a nested [role=menu] (the Add step menu)
    const owner = mi && document.querySelector(`[aria-controls="${mi.closest(".oaf-menu")?.id}"][aria-expanded="true"]:not([data-mock-static])`);
    if (owner) {
      setMenu(owner, false);
      owner.focus();
    }

    const dOpen = e.target.closest("[data-dialog-open]");
    if (dOpen) {
      const target = document.getElementById(dOpen.dataset.dialogOpen);
      if (target) { e.preventDefault(); openDialog(target, dOpen); return; }
    }
    if (dialog) {
      const dClose = e.target.closest("[data-dialog-close]");
      if (dClose && !dialog.dataset.closeHref) {
        const hash = dClose.getAttribute("href")?.startsWith("#") ? document.getElementById(dClose.getAttribute("href").slice(1)) : null;
        e.preventDefault();
        closeDialog({ target: hash });
        return;
      }
      if (dClose) { closeDialog(); e.preventDefault(); return; }
      if (e.target.matches(".oaf-scrim")) { closeDialog(); return; }
    }
    const d = e.target.closest("[data-dismiss]");
    if (d) d.closest("[data-dismissible]")?.remove();

    const tab = e.target.closest('[role="tab"][aria-controls]');
    if (tab) selectTab(tab);
  });
  function setMenu(btn, open) {
    const menu = document.getElementById(btn.getAttribute("aria-controls"));
    if (!menu) return;
    btn.setAttribute("aria-expanded", String(open));
    if (open) arrive(menu);
    else leave(menu); // v1.7: scales back to its trigger, faster than it came
    if (open) (menu.querySelector('input[type="search"]') ?? menu.querySelector('[role^="menuitem"]:not([aria-disabled="true"])'))?.focus(); // v1.15: a searchable menu starts in its search
  }
  function selectTab(tab, { focus = true } = {}) {
    const list = tab.closest('[role="tablist"]');
    const prev = list.querySelector('[role="tab"][aria-selected="true"]');
    for (const t of list.querySelectorAll('[role="tab"]')) {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute("aria-controls"));
      if (!panel) continue;
      if (!on && !panel.hidden && prev !== tab) ghost(panel); // v1.7 crossfade: the old panel fades out over the new
      panel.hidden = !on;
    }
    slideIndicator(prev, tab);
    const d = list.closest(".oaf-dock--drawer");
    if (d) syncDrawer(d); // the ribbon's name, the chosen node (cleared on another tab)
    // v1.11: entering Chat from Edit while Published is chosen: the line that suggests Draft (never switches by itself)
    const sug = document.getElementById(tab.getAttribute("aria-controls"))?.querySelector("[data-suggest]");
    if (sug && prev && prev !== tab && prev.id === sug.dataset.suggest && !sug.closest(".oaf-dock__view")?.querySelector('input[value="draft"]:checked')) sug.hidden = false;
    if (focus) tab.focus();
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && dialog && !dialog.querySelector('[aria-haspopup="menu"][aria-expanded="true"]')) {
      closeDialog();
      e.preventDefault();
      return;
    }
    if (e.key === "Tab" && dialog) {
      const f = visibleFocusables(dialog);
      const i = f.indexOf(document.activeElement);
      if (f.length && e.shiftKey && i <= 0) { f[f.length - 1].focus(); e.preventDefault(); }
      else if (f.length && !e.shiftKey && (i === f.length - 1 || i === -1)) { f[0].focus(); e.preventDefault(); }
    }
    if (e.key === "Escape") {
      const open = document.querySelector('[aria-haspopup="menu"][aria-expanded="true"]:not([data-mock-static])');
      if (open) {
        setMenu(open, false);
        open.focus();
      } else if (app?.dataset.nav === "open") closeNav();
      else if (app?.dataset.shell === "rail") app.dataset.tips = "off"; // WCAG 1.4.13: Esc dismisses the rail tooltip
    }
    if (e.key === "Tab" && app?.dataset.nav === "open") {
      const f = visibleFocusables(app.querySelector(".oaf-sidebar"));
      if (f.length) {
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { f[f.length - 1].focus(); e.preventDefault(); }
        else if (!e.shiftKey && i === f.length - 1) { f[0].focus(); e.preventDefault(); }
      }
    }
    const tab = e.target.closest?.('[role="tab"]');
    if (tab && ["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) {
      const tabs = [...tab.closest('[role="tablist"]').querySelectorAll('[role="tab"]')].filter((t) => !t.hidden); // v1.11: absent tabs (viewers) are skipped
      const i = tabs.indexOf(tab);
      const next = e.key === "Home" ? tabs[0] : e.key === "End" ? tabs[tabs.length - 1] : tabs[(i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
      selectTab(next);
      e.preventDefault();
    }
    const item = e.target.closest?.('[role^="menuitem"]');
    if (item && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      const items = [...item.closest('[role="menu"]').querySelectorAll('[role^="menuitem"]:not([aria-disabled="true"])')];
      items[(items.indexOf(item) + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
      e.preventDefault();
    }
  });

  // tooltips come back once the pointer or focus moves
  for (const ev of ["pointerover", "focusin"]) document.addEventListener(ev, () => { if (app?.dataset.tips) delete app.dataset.tips; }, true);

  // ---- mockup bar (not product UI)
  let bar = null;
  if (q.get("chrome") !== "0") {
    bar = document.createElement("nav");
    bar.className = "mock-bar";
    bar.setAttribute("aria-label", "Mockup controls");
    bar.dataset.theme = "light";
    const link = (label, params, current, attr) => {
      const u = new URL(location.href);
      for (const [k, v] of Object.entries(params)) v == null ? u.searchParams.delete(k) : u.searchParams.set(k, v);
      const a = document.createElement("a");
      a.href = u.search ? `${u.pathname.split("/").pop()}${u.search}` : u.pathname.split("/").pop();
      a.textContent = label;
      a.setAttribute("aria-current", String(current));
      if (attr) a.dataset.mockState = attr;
      return a;
    };
    const label = (t) => Object.assign(document.createElement("span"), { className: "mock-bar__label", textContent: t });
    const toggle = Object.assign(document.createElement("button"), { className: "mock-bar__toggle", type: "button", textContent: "Mockup" });
    toggle.setAttribute("aria-expanded", "true");
    toggle.addEventListener("click", () => {
      const c = bar.toggleAttribute("data-collapsed");
      toggle.setAttribute("aria-expanded", String(!c));
    });
    const home = document.createElement("a");
    home.href = location.pathname.includes("/screens/") ? "../index.html" : "index.html";
    home.textContent = "Gallery";
    bar.append(toggle, home);
    const dark = html.dataset.theme === "dark";
    bar.append(label("Theme"), link("Dark", { theme: null }, dark), link("Light", { theme: "light" }, !dark));
    if (states.length) {
      bar.append(label("State"));
      for (const s of states) bar.append(link(s, { state: s === states[0] ? null : s, play: null, demo: null }, html.dataset.state === s, s));
      if (sequence.length) bar.append(link("Play", { state: null, play: "1" }, !!q.get("play")));
    }
    if (roles.length) {
      bar.append(label("Role"));
      bar.append(link("normal", { role: null }, !html.dataset.role));
      for (const r of roles) bar.append(link(r, { role: r }, html.dataset.role === r));
    }
    if (variants.length) {
      bar.append(label("Variant"));
      for (const v of variants) bar.append(link(v === variants[0] ? `${v} (default)` : v, { variant: v === variants[0] ? null : v }, html.dataset.variant === v));
    }
    if (levels.length) {
      bar.append(label("Level"));
      bar.append(link("normal", { level: null }, !html.dataset.level));
      for (const v of levels) bar.append(link(v, { level: v }, html.dataset.level === v));
    }
    document.body.append(bar);
  }
  for (const d of document.querySelectorAll(".oaf-dock--drawer")) syncHandle(d);
  requestAnimationFrame(() => requestAnimationFrame(() => (ready = true)));
})();
