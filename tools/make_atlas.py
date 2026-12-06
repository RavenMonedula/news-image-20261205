#!/usr/bin/env python3
"""Regenerate the bitmap font atlases for news-image-20261204 from real DejaVu TTFs.

The entry's renderer (main.ts drawText) reads, per face:
  fonts/atlas-<face>.raw  — single-byte grayscale alpha, row-major, atlasW wide
  fonts/metrics.json      — {"_atlas": {"w","h","cell"}, "ascent","descent","size",
                             "<char>": {"a": advance, "x","y","w","h": ink box in atlas,
                                        "ox","oy": ink offset from pen/baseline}}
  oy is ink-top relative to the BASELINE (negative = above it).

We render each glyph with PIL at size 56 into a 68px cell whose baseline sits
at y=54 (54px above for ascent, 14px below for descent), then measure the real
ink bounding box. That puts '.' and ',' on the baseline, dashes at mid-x-height,
descenders below the baseline, and quotes/apostrophes at the top — exactly as
the TTF intends. Character order matches the previous metrics.json (space,
ASCII 0x21-0x7E, then extras), plus 'x' (U+00D7) appended at the end.
"""
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

SIZE = 56
CELL = 76  # wide enough for serif-bold 'W' (65px ink) + 8px pen margin
COLS = 12
ROWS = 9
BASELINE = 54  # baseline y inside a cell
PEN_X = 8     # pen x inside a cell (room for negative side bearings, e.g. 'J' -5)
ATLAS_W = COLS * CELL  # 816
ATLAS_H = ROWS * CELL  # 612

WIN_FONTS = "/home/hatch/workspace/makefun/news-image-20261121/fonts"
FACES = {
    "sans": os.path.join(WIN_FONTS, "DejaVuSans.ttf"),
    "sans-bold": os.path.join(WIN_FONTS, "DejaVuSans-Bold.ttf"),
    "serif": os.path.join(WIN_FONTS, "DejaVuSerif.ttf"),
    "serif-bold": os.path.join(WIN_FONTS, "DejaVuSerif-Bold.ttf"),
}

ASCII = [chr(c) for c in range(0x21, 0x7F)]
EXTRA = ["–", "—", "·", "°", "‘", "’", "“", "”", "…", "−", "×"]
CHARS = [" "] + ASCII + EXTRA
assert len(CHARS) <= COLS * ROWS, f"{len(CHARS)} glyphs do not fit {COLS*ROWS} cells"

REPO = "/home/hatch/workspace/makefun/news-image-20261205/repo"


def build_face(name, ttf_path):
    font = ImageFont.truetype(ttf_path, SIZE)
    ascent, descent = font.getmetrics()
    atlas = Image.new("L", (ATLAS_W, ATLAS_H), 0)
    metrics = {
        "_atlas": {"w": ATLAS_W, "h": ATLAS_H, "cell": CELL},
        "ascent": ascent,
        "descent": descent,
        "size": SIZE,
    }
    edge_hits = []
    for i, ch in enumerate(CHARS):
        cell_x, cell_y = (i % COLS) * CELL, (i // COLS) * CELL
        advance = font.getlength(ch)
        if ch == " ":
            metrics[ch] = {"a": advance, "x": cell_x, "y": cell_y,
                           "w": 0, "h": 0, "ox": 0, "oy": 0}
            continue
        cell = Image.new("L", (CELL, CELL), 0)
        d = ImageDraw.Draw(cell)
        d.text((PEN_X, BASELINE), ch, font=font, fill=255, anchor="ls")
        bbox = cell.getbbox()
        if bbox is None:
            print(f"  WARN {name} {ch!r}: no ink", file=sys.stderr)
            metrics[ch] = {"a": advance, "x": cell_x, "y": cell_y,
                           "w": 0, "h": 0, "ox": 0, "oy": 0}
            continue
        x0, y0, x1, y1 = bbox
        if x0 == 0 or y0 == 0 or x1 >= CELL or y1 >= CELL:
            edge_hits.append((ch, bbox))
        atlas.paste(cell, (cell_x, cell_y))
        metrics[ch] = {
            "a": advance,
            "x": cell_x + x0,
            "y": cell_y + y0,
            "w": x1 - x0,
            "h": y1 - y0,
            "ox": x0 - PEN_X,
            "oy": y0 - BASELINE,
        }
    if edge_hits:
        print(f"  WARN {name}: ink touches cell edge: {edge_hits}", file=sys.stderr)
    raw_path = os.path.join(REPO, "fonts", f"atlas-{name}.raw")
    with open(raw_path, "wb") as f:
        f.write(atlas.tobytes())
    print(f"{name}: ascent={ascent} descent={descent} glyphs={len(CHARS)} "
          f"raw={os.path.getsize(raw_path)} bytes")
    return metrics


def main():
    out = {}
    for name, ttf in FACES.items():
        out[name] = build_face(name, ttf)
    with open(os.path.join(REPO, "fonts", "metrics.json"), "w") as f:
        json.dump(out, f, ensure_ascii=False)
    print("wrote", os.path.join(REPO, "fonts", "metrics.json"))
    # spot-check the glyphs that were wrong before
    for ch in [".", ",", "–", "—", "−", "'", "’", "i", "v", "K", "g", "y", "j", "0", "6", "%"]:
        print(f"  {ch!r:6} sans={out['sans'][ch]}")


if __name__ == "__main__":
    main()
