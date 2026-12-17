# Design system (`src/ds`)

- [`TOKENS.md`](./TOKENS.md): which Tailwind class to use for colour, space, type, shape, layers, sizes and motion,
  when not to, and the allowed colour pairings. Read it before writing a screen or a component.
- [`tokens.css`](./tokens.css): the single source of the values (light and dark; dark is the default).
- [`contrast.ts`](./contrast.ts): the allowed pairs, checked in both themes by `pnpm check:contrast`.
- [`theme.tsx`](./theme.tsx): theme choice (dark by default, light, follow the system) and reduced motion.
- `components/`: primitives (Button, Dialog, Menu, ...). `patterns/`: composed patterns. `canvas/`: the edit canvas.
- [`LAYOUT.md`](./LAYOUT.md): page widths (`Page width`), collections as cards (`CardGrid`), tables on phones (`Table stack`), the layout primitives
  (RightPanel + PanelHeader, Ribbon, NavDrawer, BottomSheet) and the pieces around the panel and the canvas (Segmented,
  LockLine, Badge tones, the canvas's one click and selected step, node shapes and the legend): when to use each, props, the accessibility and
  motion contract, examples and what not to do. Read it before building a page, the app shell or an immersive page.
