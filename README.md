# The World in One Day — Saturday 5 December 2026

[![news-image-20261205](https://make.fun/badge/news-image-20261205.svg)](https://make.fun/bounty/news-image-20261205)
[![rank](https://make.fun/badge/news-image-20261205/RavenMonedula/news-image-20261205/rank.svg)](https://make.fun/bounty/news-image-20261205)
[![reward](https://make.fun/badge/news-image-20261205/RavenMonedula/news-image-20261205/reward.svg)](https://make.fun/bounty/news-image-20261205)

Entry for the [make.fun news-image-20261205 competition](https://make.fun/bounty/news-image-20261205):
sum up Saturday 5 December 2026's world news in one image.

## The image

A 1024×1024 newspaper-style front page on warm paper with forest-green and
gold accents and a left "SATURDAY" rail:

- **Masthead** — "THE WORLD IN ONE DAY" over the huge date
  **SATURDAY 5 DECEMBER 2026**, with the day's scope as a subline.
- **The day in numbers** — 12 · 26 · 23 · 8 · 6 · 1.
- **3 heroes** — (1) a US F-16 goes down near the Strait of Hormuz and the
  pilot is rescued (Iran's friendly-fire claim labelled CLAIM);
  (2) Russian strikes kill at least 12 across Ukraine, hitting Kyiv and a
  Dnipro dam; (3) the US Army executes Fort Hood shooter Nidal Hasan by
  firing squad.
- **12 mediums** — Reko Diq attack, Saudi escalation vs the Houthis, Waltz
  named press secretary, Bolton sentenced, Tianwen-2 samples an asteroid,
  Nvidia misses its SEC filing, Fujian tunnel fire, Tunisia boat sinking,
  Gambia votes, MI6 chief's AI warning at Doha, West presses Russia for a
  talks date, Hadjar's first F1 pole.
- **World map** with 15 numbered red pins at the true lat/lon of stories
  1–15, drawn from real coastline data in `coast.json` (simplified Natural
  Earth 110m land polygons).
- **UTC timeline strip** and **ALSO ON SATURDAY 5 DECEMBER** — 20 more
  stories (16–35), each dated to the day.
- **DATE CHECK** footer naming stories deliberately left out because they
  are not 5 December (US jobs report, Kyiv mourning day, Sarov fire, Papua
  toll 62, RBI hike, Hormuz tanker claims, TSMC Arizona, Spain election,
  WEF/Lagarde, Bitcoin slide, Cognition $78bn, lenacapavir in Zambia, EU
  EUR 1.8bn Ukraine loan).

Status chips: CONFIRMED (2+ outlets) · OFFICIAL (government/court) · CLAIM
(one side, unverified). Drawings are illustrations, not photographs. Every
story was checked to have happened, or first been reported, on 5 December
2026 — two stories from the first research pass (lenacapavir in Zambia,
Cognition's $78bn raise) were verified to earlier dates and moved to the
DATE CHECK footer instead.

## How it works

`main.ts` (Node 22, no dependencies, no network) draws the whole page:
a small canvas library (rects, circles, polygons, gradients), a bitmap
text engine, and flat vector illustrations. Text is rendered from bitmap
atlases generated from the real DejaVu TTFs bundled in `fonts/` (see
`tools/make_atlas.py`); the glyph metrics are baseline-aligned, so
decimals, commas and dashes render exactly as the font intends. The map
reads `coast.json`. The program writes `/output/entry.png`
(`$MAKEFUN_OUTPUT_DIR` when set) and is fully deterministic — two runs
write identical bytes.

## Run it

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts   # needs Node 22 (TS type stripping)
```
