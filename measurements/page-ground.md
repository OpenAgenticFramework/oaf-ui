# The page ground while a page scrolls

The page ground (src/ds/TOKENS.md "Page ground") draws the diagram canvas's dot grid on the root's background, so
it scrolls with the document. The design review measured three ways to draw it on phone WebKit and withdrew a fixed
full-screen layer, which cost 2.2 to 2.8 times the median frame time; the grid on the document cost nothing it could
measure. This file repeats that measurement on the shipped code, grid on against grid off.

## Method

[`page-ground-perf.spec.ts`](page-ground-perf.spec.ts), the method of
[`material-perf.spec.ts`](material-perf.spec.ts): the production build of the gallery harness, the workflows list with
25 cards (a long page), scrolled 12 px a frame down and back for 5 s after a 1 s warm-up; frame times from
`requestAnimationFrame`, the first 5 dropped; a long frame is 33.4 ms or more. 5 runs per case, grid on and grid off
in turns (off: a style override removes the root's background image; each row records whether the grid was drawn).
Phone: 390 x 844, device scale 3, mobile, touch. Desktop: 1440 x 900, scale 1.

Run on 2026-12-29 (after accent B merged) with Playwright's Linux WebKit (`mcr.microsoft.com/playwright:v1.64.1-noble`, rootless podman) on a
desktop host with no GPU: emulation, not an iPhone.

    pnpm exec playwright test --config measurements/page-ground.config.ts --project=webkit

## Result

**No measurable cost.** Median over the 5 runs of each run's percentile; long frames per run; frames per run (median).

| Size | Theme | Grid | p50 ms | p90 ms | p99 ms | Long frames per run | Frames per run |
|---|---|---|---|---|---|---|---|
| phone | light | off | 16 | 17 | 19 | 0, 0, 0, 0, 0 | 306 |
| phone | light | **on** | 16 | 17 | 20 | 0, 0, 0, 0, 0 | 306 |
| phone | dark | off | 16 | 17 | 19 | 0, 0, 0, 0, 0 | 306 |
| phone | dark | **on** | 16 | 17 | 20 | 0, 0, 0, 0, 0 | 305 |
| desktop | light | off | 16 | 17 | 21 | 0, 0, 0, 0, 0 | 304 |
| desktop | light | **on** | 16 | 18 | 22 | 0, 0, 0, 0, 0 | 302 |

The page moved in every frame of every run (at least 305 frames with movement per run). Raw rows:
[`page-ground-perf.webkit.json`](page-ground-perf.webkit.json).

## Reading

- Phone, both themes: p50 and p90 equal with and without the grid, no long frame, the same number of frames (within
  one). p99 +1 ms, inside the run-to-run spread of either variant (18 to 21 ms light).
- Desktop WebKit: p90 +1 ms and p99 +1 ms with the grid, 2 frames fewer per run (under 1 %); no long frame. The design
  review saw p50 +3 ms and about 10 % fewer frames there on the live runs list; this harness page and a quieter host
  show less. Chromium and a real Safari or iPhone were not measured.
- The design review's numbers (live instance, runs list and Home) were slower in every variant, grid or not (p50 18
  to 28 ms): a heavier page and a busier host. Both measurements agree on the point that matters: the grid on the
  document costs no frame time on phone WebKit; only a fixed layer did.

## Dot strength

On 2026-12-29 the grid was reported almost invisible on Home on a dark 2x display while the agent page's canvas showed a
clear grid. Measured on the gallery harness (Home with every part hidden against the agent page's canvas host with its
contents hidden), a 240 px square, ten by ten cells, viewport 1280 x 800. "Ink" is the summed luminance difference
from the ground per dot, in CSS pixels; peak is the strongest pixel. Chromium (pinned Playwright build) and Playwright's
Linux WebKit (`mcr.microsoft.com/playwright:v1.64.1-noble`), headless, no GPU.

| Browser | Scale | Theme | Ink, 1 px dot | Ink, 2 px dot | Ink, canvas | Ratio before | Ratio after |
|---|---|---|---|---|---|---|---|
| Chromium | 1x | light | 0.1734 | 0.6937 | 0.6937 | 0.25 | 1.00 |
| Chromium | 1x | dark | 0.0170 | 0.0680 | 0.0680 | 0.25 | 1.00 |
| Chromium | 2x | light | 0.1734 | 0.8821 | 0.8821 | 0.20 | 1.00 |
| Chromium | 2x | dark | 0.0170 | 0.0790 | 0.0790 | 0.22 | 1.00 |
| WebKit | 1x | light | 0.1734 | 0.6937 | 0.6937 | 0.25 | 1.00 |
| WebKit | 1x | dark | 0.0170 | 0.0680 | 0.0680 | 0.25 | 1.00 |
| WebKit | 2x | light | 0.1734 | 0.8924 | 0.8924 | 0.19 | 1.00 |
| WebKit | 2x | dark | 0.0170 | 0.0795 | 0.0795 | 0.21 | 1.00 |

- The 1 px dot was not lost in rasterising: its pixels reached the full `border` colour (peak equal to the canvas's
  in every case: 227,229,232 on 249,250,252 light, 36,42,48 on 13,17,22 dark). It was simply a quarter of the area:
  1 device pixel at 1x and 4 at 2x, against 4 and 24 to 32 for the canvas dot, whose core is 2 px across with a half
  pixel soft edge.
- The page now draws the canvas's dot (2 px core, the same edge, every 24 px): equal ink in both browsers, scales and
  themes.
- Frame time was not re-measured for the larger dot: the same single gradient tile on the root's background, only its
  stops moved (inferred no change).
