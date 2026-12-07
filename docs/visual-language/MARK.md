# The OAF mark

An *oaf* is a big, well-meaning, slightly clumsy creature: strong, eager, and
better with supervision. That is the honest shape of an agent, so the acronym is
the mascot.

The mark takes its colours from `src/ds/tokens.css`, never its own palette:

| part | token | value |
|---|---|---|
| body, antenna stalk | `--oaf-accent` | `#4338ca` |
| feet | `--oaf-accent-hover` | `#3730a3` |
| antenna light | `--oaf-status-running` | `#c2410c` |
| body corner radius | `--oaf-radius-lg` scaled | `13/64` of the viewBox |

The body is a rounded node card and the antenna light is the *running* colour,
so the mascot reads as an agent mid-run. If those tokens change, these files
change with them.

## Which file

| file | use |
|---|---|
| `oaf-mark.svg` | default. Light surfaces (`--oaf-page`, `--oaf-surface`). |
| `oaf-mark-dark.svg` | dark surfaces. Indigo is lifted to `#818cf8` so the body still reaches 3:1 against `--oaf-page` dark, and the eyes and mouth are knocked out in the page colour. |
| `oaf-mark-mono.svg` | one colour, inherited from `currentColor`. For a README, a terminal splash, an engraving or one-ink print. Its knockouts are white: set them to the surface colour if that surface is not white. |
| `oaf-mark-16.svg` | 16–20 px only, favicons included. |

## `oaf-mark-16.svg` is a separate drawing, not a scale

Below roughly 24 px the arms and the mouth collapse into the body edge, so the
16 px build **drops them**, thickens the antenna stalk, and enlarges the antenna
light and both eyes. The silhouette still reads as a face with one lit antenna,
which is the whole point of the mark.

Do not generate a favicon by scaling `oaf-mark.svg`. Use the 16 px file.

## Clear space and minimum size

Clear space on every side is one body width — `46/64` of the mark's rendered
size. Minimum size is 16 px with `oaf-mark-16.svg`; there is no smaller build.

## No lockup file here

A wordmark committed as SVG `<text>` renders differently wherever the font is
not installed, and outlining it needs a licensed typeface. So the horizontal
lockup is composed rather than shipped: the mark beside `OAF` at weight 800,
`letter-spacing: -0.03em`, with `Open Agentic Framework` under it at 13 px
weight 500, both in `--oaf-font-sans`.

## Using these files elsewhere

Copy the file into the repository of the page or site that uses it rather than hot-linking it
from `raw.githubusercontent.com`: a hot link breaks whenever the file moves or the repository's
visibility changes, and a copy is reviewed with the page that shows it.
