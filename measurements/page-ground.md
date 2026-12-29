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
