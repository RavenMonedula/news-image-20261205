// news-image-20261205 — "The World in One Day — Saturday 5 December 2026"
// A single-file program (Node 22, no dependencies, no network) that draws one
// 1024x1024 PNG front page summing up 5 December 2026 world news.
// Text is rendered from bitmap atlases built from the real DejaVu TTFs
// (fonts/atlas-*.raw + fonts/metrics.json). The map uses real lon/lat
// coastlines (coast.json, simplified Natural Earth 110m land polygons).
// Output: $MAKEFUN_OUTPUT_DIR/entry.png (or ./out/entry.png locally).
// Deterministic: no clock, no randomness, fixed iteration order.

import * as fs from "node:fs";
import * as path from "node:path";
import { deflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";

// Asset files (fonts/, coast.json) live beside this script. Resolve them from
// the script's own location, not the working directory: the grader runs with
// cwd=/ and the repo read-only at /bot, so a cwd-relative path finds nothing.
const BOT_DIR = path.dirname(fileURLToPath(import.meta.url));

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------- palette
const PAPER = [246, 239, 220];
const PAPER_DK = [238, 228, 202];
const INK = [32, 38, 31];
const MUTED = [91, 97, 86];
const GREEN = [30, 86, 49];
const GREEN_DK = [20, 61, 34];
const GREEN_LT = [214, 228, 203];
const GOLD = [168, 123, 31];
const GOLD_LT = [217, 180, 91];
const GOLD_BG = [240, 222, 168];
const RED = [180, 35, 24];
const RED_BG = [244, 224, 220];
const CARD = [255, 253, 244];
const CARD_LINE = [216, 205, 178];
const SEA = [216, 228, 216];
const LAND = [168, 191, 148];
const NAVY = [31, 58, 95];
const AMBER = [146, 96, 8];

type RGB = [number, number, number];

// ---------------------------------------------------------------- PNG out
const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t.push(c >>> 0);
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

function encodePNG(rgb: Uint8Array, w: number, h: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0; // filter: none
    raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (1 + w * 3) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- canvas
class Canvas {
  buf: Uint8Array;
  constructor() {
    this.buf = new Uint8Array(W * H * 3);
  }
  set(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 3;
    this.buf[i] = c[0];
    this.buf[i + 1] = c[1];
    this.buf[i + 2] = c[2];
  }
  blend(x: number, y: number, c: RGB, a: number): void {
    if (a <= 0) return;
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 3;
    if (a >= 1) {
      this.buf[i] = c[0];
      this.buf[i + 1] = c[1];
      this.buf[i + 2] = c[2];
      return;
    }
    this.buf[i] = Math.round(c[0] * a + this.buf[i] * (1 - a));
    this.buf[i + 1] = Math.round(c[1] * a + this.buf[i + 1] * (1 - a));
    this.buf[i + 2] = Math.round(c[2] * a + this.buf[i + 2] * (1 - a));
  }
  fill(c: RGB): void {
    for (let i = 0; i < W * H; i++) {
      this.buf[i * 3] = c[0];
      this.buf[i * 3 + 1] = c[1];
      this.buf[i * 3 + 2] = c[2];
    }
  }
  rect(x: number, y: number, w: number, h: number, c: RGB): void {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(W, Math.round(x + w));
    const y1 = Math.min(H, Math.round(y + h));
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) this.set(xx, yy, c);
    }
  }
  // horizontal band helper for skies
  band(x: number, y: number, w: number, h: number, top: RGB, bot: RGB): void {
    const hh = Math.max(1, Math.round(h));
    for (let i = 0; i < hh; i++) {
      const t = hh <= 1 ? 0 : i / (hh - 1);
      const c: RGB = [
        Math.round(top[0] + (bot[0] - top[0]) * t),
        Math.round(top[1] + (bot[1] - top[1]) * t),
        Math.round(top[2] + (bot[2] - top[2]) * t),
      ];
      this.rect(x, y + i, w, 1, c);
    }
  }
  circle(cx: number, cy: number, r: number, c: RGB): void {
    const rr = Math.round(r);
    for (let dy = -rr; dy <= rr; dy++) {
      const dx = Math.floor(Math.sqrt(rr * rr - dy * dy));
      for (let xx = -dx; xx <= dx; xx++) this.set(Math.round(cx) + xx, Math.round(cy) + dy, c);
    }
  }
  circleBlend(cx: number, cy: number, r: number, c: RGB, a: number): void {
    const rr = Math.round(r);
    for (let dy = -rr; dy <= rr; dy++) {
      const dx = Math.floor(Math.sqrt(rr * rr - dy * dy));
      for (let xx = -dx; xx <= dx; xx++) this.blend(Math.round(cx) + xx, Math.round(cy) + dy, c, a);
    }
  }
  // thick line drawn as a chain of discs
  line(x1: number, y1: number, x2: number, y2: number, t: number, c: RGB): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(len));
    for (let i = 0; i <= steps; i++) {
      const px = x1 + (dx * i) / steps;
      const py = y1 + (dy * i) / steps;
      this.circle(px, py, t / 2, c);
    }
  }
  // scanline fill, even-odd rule
  polygon(pts: [number, number][], c: RGB): void {
    if (pts.length < 3) return;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      minY = Math.min(minY, p[1]);
      maxY = Math.max(maxY, p[1]);
    }
    const y0 = Math.max(0, Math.ceil(minY));
    const y1 = Math.min(H - 1, Math.floor(maxY));
    for (let y = y0; y <= y1; y++) {
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [x1, yy1] = pts[i];
        const [x2, yy2] = pts[(i + 1) % pts.length];
        if ((yy1 <= y && yy2 > y) || (yy2 <= y && yy1 > y)) {
          xs.push(x1 + ((y - yy1) / (yy2 - yy1)) * (x2 - x1));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xa = Math.max(0, Math.ceil(xs[k]));
        const xb = Math.min(W - 1, Math.floor(xs[k + 1]));
        for (let x = xa; x <= xb; x++) this.set(x, y, c);
      }
    }
  }
  roundedRect(x: number, y: number, w: number, h: number, r: number, c: RGB): void {
    this.rect(x + r, y, w - 2 * r, h, c);
    this.rect(x, y + r, w, h - 2 * r, c);
    this.circle(x + r, y + r, r, c);
    this.circle(x + w - r, y + r, r, c);
    this.circle(x + r, y + h - r, r, c);
    this.circle(x + w - r, y + h - r, r, c);
  }
  // 1px outline of a rect
  frame(x: number, y: number, w: number, h: number, c: RGB): void {
    this.rect(x, y, w, 1, c);
    this.rect(x, y + h - 1, w, 1, c);
    this.rect(x, y, 1, h, c);
    this.rect(x + w - 1, y, 1, h, c);
  }
}

const cv = new Canvas();

// ---------------------------------------------------------------- fonts
type Glyph = { a: number; x: number; y: number; w: number; h: number; ox: number; oy: number };
type Face = { raw: Buffer; atlasW: number; atlasH: number; size: number; glyphs: Record<string, Glyph> };

const faces: Record<string, Face> = {};
{
  const metrics = JSON.parse(fs.readFileSync(path.join(BOT_DIR, "fonts", "metrics.json"), "utf8"));
  for (const name of ["sans", "sans-bold", "serif", "serif-bold"]) {
    const m = metrics[name];
    faces[name] = {
      raw: fs.readFileSync(path.join(BOT_DIR, "fonts", `atlas-${name}.raw`)),
      atlasW: m._atlas.w,
      atlasH: m._atlas.h,
      size: m.size,
      glyphs: m,
    };
  }
}

function glyphFor(face: Face, ch: string): Glyph | null {
  const g = face.glyphs[ch];
  if (!g) return null;
  return g as Glyph;
}

// width of a string at a given pixel size (size = cap-height-ish scale target)
function textWidth(text: string, size: number, faceName: string): number {
  const face = faces[faceName];
  const s = size / face.size;
  let w = 0;
  for (const ch of text) {
    const g = glyphFor(face, ch);
    if (!g) {
      w += 0.3 * size; // unknown char: blank space
      continue;
    }
    w += g.a * s;
  }
  return w;
}

// word-wrap into lines that fit maxW (returns lines, no trailing spaces)
function wrapText(text: string, size: number, faceName: string, maxW: number): string[] {
  const words = text.split(/\s+/).filter((w) => w.length > 0);
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const test = cur ? cur + " " + word : word;
    if (textWidth(test, size, faceName) <= maxW || !cur) {
      cur = test;
    } else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// draw one glyph's ink box, scaled, alpha-blended.
// The atlas is rendered at 56px; body text is drawn at ~9-11px, i.e. a
// ~5x downscale. Point-sampling one source pixel per destination pixel
// (the old code) discards ~96% of the ink and makes small text look
// smudged. Here each destination pixel averages ALL source pixels its
// box covers (area/box filter), which reconstructs the correct
// antialiased coverage and keeps small glyphs sharp.
function drawGlyph(face: Face, ch: string, penX: number, baselineY: number, size: number, color: RGB): number {
  const g = glyphFor(face, ch);
  const s = size / face.size;
  if (!g) return 0.3 * size;
  if (g.w > 0 && g.h > 0) {
    const dw = Math.max(1, Math.round(g.w * s));
    const dh = Math.max(1, Math.round(g.h * s));
    const dx0 = Math.round(penX + g.ox * s);
    const dy0 = Math.round(baselineY + g.oy * s);
    const raw = face.raw;
    const aw = face.atlasW;
    for (let yy = 0; yy < dh; yy++) {
      const fy0 = (yy / dh) * g.h;
      const fy1 = ((yy + 1) / dh) * g.h;
      const y0i = Math.floor(fy0);
      const y1i = Math.min(g.h, Math.ceil(fy1));
      for (let xx = 0; xx < dw; xx++) {
        const fx0 = (xx / dw) * g.w;
        const fx1 = ((xx + 1) / dw) * g.w;
        const x0i = Math.floor(fx0);
        const x1i = Math.min(g.w, Math.ceil(fx1));
        let sum = 0;
        let wsum = 0;
        for (let sy = y0i; sy < y1i; sy++) {
          const wy = Math.min(sy + 1, fy1) - Math.max(sy, fy0);
          if (wy <= 0) continue;
          const row = (g.y + sy) * aw + g.x;
          for (let sx = x0i; sx < x1i; sx++) {
            const wx = Math.min(sx + 1, fx1) - Math.max(sx, fx0);
            if (wx <= 0) continue;
            sum += raw[row + sx] * wx * wy;
            wsum += wx * wy;
          }
        }
        const a = wsum > 0 ? sum / wsum / 255 : 0;
        if (a > 0.01) cv.blend(dx0 + xx, dy0 + yy, color, Math.min(1, a));
      }
    }
  }
  return g.a * s;
}

// draw a single line (no wrap), left-aligned at x, baseline at y. Returns width.
function drawLine(text: string, x: number, y: number, size: number, faceName: string, color: RGB, tracking = 0): number {
  const face = faces[faceName];
  let pen = x;
  for (const ch of text) {
    pen += drawGlyph(face, ch, pen, y, size, color) + tracking;
  }
  return pen - x;
}

// draw wrapped text; returns the y of the last baseline drawn
function drawText(
  text: string,
  x: number,
  y: number,
  size: number,
  faceName: string,
  color: RGB,
  maxW: number,
  lineH: number,
): number {
  const lines = wrapText(text, size, faceName, maxW);
  let yy = y;
  for (const ln of lines) {
    drawLine(ln, x, yy, size, faceName, color);
    yy += lineH;
  }
  return yy - lineH;
}

function drawCentered(text: string, cx: number, y: number, size: number, faceName: string, color: RGB): void {
  const w = textWidth(text, size, faceName);
  drawLine(text, cx - w / 2, y, size, faceName, color);
}

// small filled chip with white/dark label text; returns its width
function chipWidth(label: string): number {
  const fs = 8;
  const pad = 4;
  return Math.ceil(textWidth(label, fs, "sans-bold")) + pad * 2;
}

function chip(x: number, y: number, label: string, bg: RGB, fg: RGB): number {
  const fs = 8;
  const pad = 4;
  const w = chipWidth(label);
  const h = 12;
  cv.roundedRect(x, y, w, h, 3, bg);
  drawLine(label, x + pad, y + 9.5, fs, "sans-bold", fg);
  return w;
}

// red numbered badge (circle with white number)
function badge(cx: number, cy: number, n: number, r = 11): void {
  cv.circle(cx, cy, r, RED);
  cv.circle(cx, cy, r - 1.5, [198, 52, 38]);
  const label = String(n);
  const w = textWidth(label, 11, "sans-bold");
  drawLine(label, cx - w / 2, cy + 4, 11, "sans-bold", [255, 255, 255]);
}

// ---------------------------------------------------------------- illustrations
// All scenes are flat vector shapes drawn inside the given rect. No photos.


function heroMine(x: number, y: number, w: number, h: number): void {
  cv.band(x, y, w, h, [236, 196, 132], [214, 172, 118]);
  cv.circle(x + w * 0.82, y + h * 0.22, 14, [246, 216, 142]);
  cv.circle(x + w * 0.82, y + h * 0.22, 9, [250, 226, 160]);
  // mountains
  cv.polygon(
    [
      [x, y + h],
      [x + w * 0.26, y + h * 0.28],
      [x + w * 0.54, y + h],
    ],
    [146, 110, 74],
  );
  cv.polygon(
    [
      [x + w * 0.42, y + h],
      [x + w * 0.7, y + h * 0.34],
      [x + w, y + h],
    ],
    [120, 90, 60],
  );
  // ground
  cv.rect(x, y + h * 0.86, w, h * 0.14, [168, 140, 100]);
  // mine entrance (dark arch)
  cv.rect(x + w * 0.42, y + h * 0.6, 44, h * 0.4, [40, 36, 30]);
  cv.circle(x + w * 0.42 + 22, y + h * 0.6, 22, [40, 36, 30]);
  // haul truck
  cv.rect(x + w * 0.1, y + h * 0.8, 26, 10, [200, 170, 60]);
  cv.rect(x + w * 0.1 + 18, y + h * 0.72, 10, 8, [200, 170, 60]);
  cv.circle(x + w * 0.1 + 6, y + h * 0.9, 4, [30, 30, 30]);
  cv.circle(x + w * 0.1 + 20, y + h * 0.9, 4, [30, 30, 30]);
}

function heroKyiv(x: number, y: number, w: number, h: number): void {
  cv.band(x, y, w, h, [96, 110, 128], [176, 176, 168]);
  // smoke columns
  cv.rect(x + w * 0.3, y + h * 0.08, 10, h * 0.5, [120, 122, 120]);
  cv.circle(x + w * 0.3 + 5, y + h * 0.1, 12, [130, 132, 130]);
  cv.rect(x + w * 0.68, y + h * 0.16, 8, h * 0.42, [120, 122, 120]);
  cv.circle(x + w * 0.68 + 4, y + h * 0.18, 10, [130, 132, 130]);
  // explosion glow
  cv.circle(x + w * 0.82, y + h * 0.52, 16, [232, 140, 60]);
  cv.circle(x + w * 0.82, y + h * 0.52, 9, [244, 190, 90]);
  // skyline
  const base = y + h * 0.78;
  const towers = [0.42, 0.6, 0.34, 0.72, 0.5, 0.64, 0.38, 0.56];
  const tw = w / towers.length;
  for (let i = 0; i < towers.length; i++) {
    const th = h * towers[i] * 0.55;
    cv.rect(x + i * tw + 2, base - th, tw - 4, th, [52, 58, 66]);
    cv.rect(x + i * tw + 5, base - th + 6, 3, 3, [232, 190, 100]);
    cv.rect(x + i * tw + tw - 10, base - th + 14, 3, 3, [232, 190, 100]);
  }
  // river + dam
  cv.rect(x, y + h * 0.82, w, h * 0.18, [70, 110, 128]);
  cv.rect(x, y + h * 0.82, w, 3, [200, 210, 205]);
  cv.polygon(
    [
      [x + w * 0.12, y + h * 0.86],
      [x + w * 0.88, y + h * 0.86],
      [x + w * 0.82, y + h],
      [x + w * 0.18, y + h],
    ],
    [140, 142, 136],
  );
  for (let i = 0; i < 5; i++) {
    cv.rect(x + w * (0.2 + i * 0.13), y + h * 0.88, 4, h * 0.1, [110, 112, 108]);
  }
}

function heroFortHood(x: number, y: number, w: number, h: number): void {
  cv.band(x, y, w, h, [232, 150, 90], [250, 214, 160]);
  cv.circle(x + w * 0.5, y + h * 0.62, 20, [246, 206, 130]);
  cv.circle(x + w * 0.5, y + h * 0.62, 14, [250, 220, 150]);
  // barracks silhouette
  cv.rect(x, y + h * 0.74, w, h * 0.26, [64, 52, 46]);
  cv.rect(x + w * 0.1, y + h * 0.66, w * 0.22, h * 0.1, [74, 60, 52]);
  cv.rect(x + w * 0.62, y + h * 0.68, w * 0.26, h * 0.08, [74, 60, 52]);
  for (let i = 0; i < 8; i++) {
    cv.rect(x + w * (0.06 + i * 0.11), y + h * 0.8, 5, 7, [232, 190, 100]);
  }
  // flag pole + US flag
  const fx = x + w * 0.84;
  cv.line(fx, y + h * 0.12, fx, y + h * 0.78, 3, [40, 40, 40]);
  cv.circle(fx, y + h * 0.11, 3, [200, 170, 60]);
  cv.rect(fx + 2, y + h * 0.14, 44, 26, [178, 40, 32]);
  for (let i = 0; i < 4; i++) cv.rect(fx + 2, y + h * 0.14 + 4 + i * 6.5, 44, 3, [245, 245, 240]);
  cv.rect(fx + 2, y + h * 0.14, 18, 14, [32, 52, 96]);
  for (let i = 0; i < 6; i++) cv.rect(fx + 4 + (i % 3) * 5, y + h * 0.14 + 3 + Math.floor(i / 3) * 5, 2, 2, [245, 245, 240]);
}

// ---- medium thumbnails (52x56) ----

function thumbMissile(x: number, y: number, w: number, h: number): void {
  cv.rect(x, y, w, h, [226, 200, 150]);
  cv.polygon(
    [
      [x, y + h],
      [x + w * 0.5, y + h * 0.55],
      [x + w, y + h],
    ],
    [198, 168, 110],
  );
  cv.line(x + 6, y + h - 8, x + w * 0.55, y + 10, 2, [255, 255, 255]);
  cv.circle(x + w * 0.55, y + 10, 4, [232, 178, 90]);
  cv.circle(x + w * 0.55, y + 10, 8, [232, 178, 90]);
  cv.rect(x + w * 0.72, y + h * 0.55, 3, 12, [120, 90, 60]);
}

function thumbPodium(x: number, y: number, w: number, h: number): void {
  cv.rect(x, y, w, h, [42, 62, 104]);
  cv.rect(x + w * 0.2, y + h * 0.55, w * 0.6, h * 0.45, [30, 44, 78]);
  cv.rect(x + w * 0.14, y + h * 0.48, w * 0.72, 5, [90, 70, 50]);
  cv.line(x + w * 0.5, y + h * 0.48, x + w * 0.5, y + h * 0.3, 2, [200, 200, 200]);
  cv.circle(x + w * 0.5, y + h * 0.27, 4, [220, 220, 220]);
  cv.rect(x + w * 0.62, y + 4, 14, 9, [178, 40, 32]);
  cv.rect(x + w * 0.62, y + 6, 14, 2, [245, 245, 240]);
  cv.rect(x + w * 0.62, y + 10, 14, 2, [245, 245, 240]);
}


function thumbSpace(x: number, y: number, w: number, h: number): void {
  cv.rect(x, y, w, h, [12, 14, 26]);
  const stars: [number, number][] = [
    [0.15, 0.2],
    [0.4, 0.12],
    [0.7, 0.25],
    [0.85, 0.15],
    [0.25, 0.45],
    [0.8, 0.55],
    [0.12, 0.7],
    [0.55, 0.75],
  ];
  for (const [sx, sy] of stars) cv.circle(x + w * sx, y + h * sy, 1.5, [240, 240, 230]);
  cv.circle(x + w * 0.55, y + h * 0.5, 13, [150, 148, 140]);
  cv.circle(x + w * 0.5, y + h * 0.45, 3, [120, 118, 110]);
  cv.circle(x + w * 0.62, y + h * 0.58, 2, [120, 118, 110]);
  cv.rect(x + w * 0.14, y + h * 0.3, 8, 6, [220, 220, 210]);
  cv.line(x + w * 0.2, y + h * 0.36, x + w * 0.42, y + h * 0.46, 1, [220, 220, 210]);
}




function thumbBallot(x: number, y: number, w: number, h: number): void {
  cv.rect(x, y, w, h, [30, 86, 49]);
  cv.rect(x + w * 0.22, y + h * 0.42, w * 0.56, h * 0.4, [245, 244, 238]);
  cv.rect(x + w * 0.22, y + h * 0.42, w * 0.56, 5, [180, 40, 32]);
  cv.rect(x + w * 0.42, y + h * 0.36, w * 0.16, 3, [245, 244, 238]);
  cv.line(x + w * 0.34, y + h * 0.6, x + w * 0.46, y + h * 0.72, 3, [30, 120, 60]);
  cv.line(x + w * 0.46, y + h * 0.72, x + w * 0.68, y + h * 0.5, 3, [30, 120, 60]);
  cv.circle(x + w * 0.5, y + h * 0.18, 6, [232, 190, 100]);
}

function thumbDoha(x: number, y: number, w: number, h: number): void {
  cv.band(x, y, w, h, [232, 170, 110], [120, 90, 110]);
  const hs = [0.5, 0.7, 0.45, 0.62, 0.52];
  const bw = w / hs.length;
  for (let i = 0; i < hs.length; i++) cv.rect(x + i * bw + 1, y + h * (1 - hs[i] * 0.6), bw - 2, h * hs[i] * 0.6, [52, 48, 60]);
  cv.roundedRect(x + w * 0.55, y + 4, w * 0.38, h * 0.34, 4, [255, 253, 244]);
  cv.polygon(
    [
      [x + w * 0.62, y + h * 0.34],
      [x + w * 0.68, y + h * 0.34],
      [x + w * 0.6, y + h * 0.46],
    ],
    [255, 253, 244],
  );
  drawLine("!", x + w * 0.7, y + h * 0.26, 13, "sans-bold", RED);
}

function thumbEU(x: number, y: number, w: number, h: number): void {
  cv.rect(x, y, w, h, [32, 52, 96]);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    cv.circle(x + w * 0.5 + Math.cos(a) * 15, y + h * 0.5 + Math.sin(a) * 15, 1.8, [232, 200, 90]);
  }
  cv.rect(x + w * 0.32, y + h * 0.6, w * 0.36, h * 0.3, [200, 200, 195]);
  cv.polygon(
    [
      [x + w * 0.28, y + h * 0.62],
      [x + w * 0.5, y + h * 0.48],
      [x + w * 0.72, y + h * 0.62],
    ],
    [200, 200, 195],
  );
}

function thumbF1(x: number, y: number, w: number, h: number): void {
  cv.rect(x, y, w, h, [40, 44, 52]);
  cv.rect(x, y + h * 0.62, w, h * 0.38, [70, 74, 80]);
  cv.line(x, y + h * 0.62, x + w, y + h * 0.62, 2, [240, 240, 235]);
  // checkered flag
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++)
      cv.rect(x + w * 0.68 + c * 5, y + 4 + r * 5, 5, 5, (r + c) % 2 === 0 ? [245, 245, 240] : [20, 20, 20]);
  cv.line(x + w * 0.68, y + 4, x + w * 0.68, y + h * 0.4, 2, [200, 200, 200]);
  // race car
  cv.polygon(
    [
      [x + 4, y + h * 0.58],
      [x + w * 0.3, y + h * 0.5],
      [x + w * 0.55, y + h * 0.5],
      [x + w * 0.62, y + h * 0.58],
      [x + w * 0.6, y + h * 0.62],
      [x + 4, y + h * 0.62],
    ],
    [200, 40, 32],
  );
  cv.circle(x + w * 0.2, y + h * 0.62, 5, [15, 15, 15]);
  cv.circle(x + w * 0.5, y + h * 0.62, 5, [15, 15, 15]);
  cv.circle(x + w * 0.2, y + h * 0.62, 2, [180, 180, 180]);
  cv.circle(x + w * 0.5, y + h * 0.62, 2, [180, 180, 180]);
}

function thumbCyber(x: number, y: number, w: number, h: number): void {
  cv.rect(x, y, w, h, [16, 24, 40]);
  cv.rect(x + 6, y + 7, w - 12, h * 0.56, [30, 44, 66]);
  cv.rect(x + 8, y + 9, w - 16, h * 0.56 - 4, [20, 90, 60]);
  cv.polygon(
    [
      [x + w * 0.5, y + h * 0.15],
      [x + w * 0.68, y + h * 0.42],
      [x + w * 0.32, y + h * 0.42],
    ],
    [232, 190, 60],
  );
  drawLine("!", x + w * 0.5 - 2, y + h * 0.38, 10, "sans-bold", [16, 24, 40]);
  for (let i = 0; i < 3; i++) cv.rect(x + 10, y + h * (0.68 + i * 0.1), w * (0.52 - i * 0.1), 2, [120, 180, 140]);
  cv.rect(x + w * 0.45, y + h * 0.63, 4, h * 0.1, [60, 70, 80]);
  cv.rect(x + w * 0.38, y + h * 0.73, w * 0.24, 3, [60, 70, 80]);
}

function thumbSoccer(x: number, y: number, w: number, h: number): void {
  cv.rect(x, y, w, h, [30, 110, 60]);
  for (let i = 0; i < 3; i++) cv.rect(x, y + i * (h / 3), w, h / 6, [36, 122, 68]);
  cv.rect(x + w * 0.62, y + h * 0.18, w * 0.3, h * 0.34, [245, 245, 240]);
  cv.rect(x + w * 0.62 + 2, y + h * 0.18 + 2, w * 0.3 - 4, h * 0.34 - 4, [30, 110, 60]);
  cv.circle(x + w * 0.32, y + h * 0.62, 11, [245, 245, 240]);
  cv.circle(x + w * 0.32, y + h * 0.62, 3, [20, 20, 20]);
  cv.circle(x + w * 0.28, y + h * 0.55, 2, [20, 20, 20]);
  cv.circle(x + w * 0.37, y + h * 0.68, 2, [20, 20, 20]);
  cv.line(x, y + h * 0.78, x + w, y + h * 0.78, 2, [245, 245, 240]);
}

function thumbGolf(x: number, y: number, w: number, h: number): void {
  cv.band(x, y, w, h * 0.4, [150, 200, 220], [190, 220, 200]);
  cv.rect(x, y + h * 0.4, w, h * 0.6, [120, 180, 120]);
  cv.rect(x, y + h * 0.55, w, h * 0.45, [40, 130, 70]);
  cv.circle(x + w * 0.6, y + h * 0.72, 14, [52, 150, 84]);
  cv.line(x + w * 0.6, y + h * 0.72, x + w * 0.6, y + h * 0.3, 2, [245, 245, 240]);
  cv.polygon(
    [
      [x + w * 0.6, y + h * 0.3],
      [x + w * 0.82, y + h * 0.36],
      [x + w * 0.6, y + h * 0.42],
    ],
    [180, 40, 32],
  );
  cv.circle(x + w * 0.3, y + h * 0.8, 4, [245, 245, 240]);
  cv.circle(x + w * 0.85, y + h * 0.85, 6, [232, 220, 180]);
}

function thumbRally(x: number, y: number, w: number, h: number): void {
  cv.rect(x, y, w, h, [120, 40, 44]);
  cv.rect(x + 5, y + 5, 6, 12, [0, 140, 70]);
  cv.rect(x + 11, y + 5, 6, 12, [245, 245, 240]);
  cv.rect(x + 17, y + 5, 6, 12, [200, 40, 32]);
  cv.rect(x + w * 0.3, y + h * 0.55, w * 0.4, h * 0.3, [60, 50, 44]);
  cv.line(x + w * 0.5, y + h * 0.55, x + w * 0.5, y + h * 0.38, 2, [220, 220, 210]);
  cv.circle(x + w * 0.5, y + h * 0.36, 3.5, [220, 220, 210]);
  const heads: [number, number][] = [[0.12, 0.88], [0.3, 0.84], [0.48, 0.9], [0.66, 0.85], [0.84, 0.89]];
  for (const [hx, hy] of heads) cv.circle(x + w * hx, y + h * hy, 5, [40, 32, 28]);
}

// ---------------------------------------------------------------- data
// All 35 stories happened (or were first reported) on Saturday 5 Dec 2026.
// Date traps verified OUT by primary sources (the research file misdated
// them — the F-16 was the biggest miss): F-16 crash (CENTCOM: 4 Dec),
// Fujian tunnel fire (started 4 Dec 23:50), Bolton sentenced (4 Dec),
// Nvidia 10-Q miss (filed 4 Dec), Tunisia boat (sank 4 Dec), Dior Dublin
// show (4 Dec), Billie Holiday pardon (4 Dec), Brazil court review (began
// 4 Dec), Mauritania boat (capsized 1 Dec), Sydney heat peak (4 Dec).
// Also out: lenacapavir (25 Nov), Cognition $78bn (3 Dec), EU EUR 1.8bn
// Ukraine loan (4 Dec), WEF/Lagarde (4 Dec), nuclear-ban review, Trump
// $1.5tn, Vance Doha — see DATE CHECK footer.

type Hero = {
  n: number;
  kicker: string;
  headline: string;
  summary: string;
  why: string;
  source: string;
  chip: [string, RGB, RGB];
  scene: (x: number, y: number, w: number, h: number) => void;
};

const HEROES: Hero[] = [
  {
    n: 1,
    kicker: "REKO DIQ, PAKISTAN · SECURITY",
    headline: "Gunmen kill 8 at Reko Diq mine; hostages taken",
    summary:
      "Militants hit the copper-and-gold project in Balochistan, killing eight and taking hostages including at least two Australians.",
    why: "WHY IT MATTERS: A flagship mine under attack.",
    source: "BBC",
    chip: ["CONFIRMED", [30, 86, 49], [255, 255, 255]],
    scene: heroMine,
  },
  {
    n: 2,
    kicker: "KYIV, UKRAINE · WAR",
    headline: "Russian strikes kill at least 12; Kyiv and dam hit",
    summary:
      "Russian attacks killed at least 12 across Ukraine, officials said, after missiles hit Kyiv and a dam on the Dnipro. Energy sites were hit again.",
    why: "WHY IT MATTERS: A separate toll from Friday's strike.",
    source: "Ukrainian officials",
    chip: ["CONFIRMED", [30, 86, 49], [255, 255, 255]],
    scene: heroKyiv,
  },
  {
    n: 3,
    kicker: "FORT HOOD, TEXAS · JUSTICE",
    headline: "Army executes Fort Hood shooter by firing squad",
    summary:
      "Nidal Hasan was executed by firing squad at Fort Hood, where he killed 13 and wounded 32 in 2009. The Supreme Court declined to halt it.",
    why: "WHY IT MATTERS: First US firing squad in decades.",
    source: "US Army",
    chip: ["OFFICIAL", NAVY, [255, 255, 255]],
    scene: heroFortHood,
  },
];

type Medium = {
  n: number;
  kicker: string;
  headline: string;
  summary: string;
  key: string;
  chip: [string, RGB, RGB];
  scene: (x: number, y: number, w: number, h: number) => void;
  lat: number;
  lon: number;
};

const MEDIUMS: Medium[] = [
  {
    n: 4, kicker: "ATHENS · CYBER", headline: "Greece takes tax portal offline",
    summary: "Tax portal down nearly three hours on Saturday after a cyber-attack on government systems.",
    key: "KEY: Portal back up; no data leak confirmed.",
    chip: ["REPORTED", AMBER, [255, 255, 255]], scene: thumbCyber, lat: 38.0, lon: 23.7,
  },
  {
    n: 5, kicker: "RIYADH · DEFENCE", headline: "Saudis escalate vs Houthis",
    summary: "Riyadh steps up its military response and says it downed a missile aimed at the capital.",
    key: "KEY: Missile aimed at Riyadh said downed.",
    chip: ["OFFICIAL", NAVY, [255, 255, 255]], scene: thumbMissile, lat: 24.71, lon: 46.68,
  },
  {
    n: 6, kicker: "WASHINGTON · POLITICS", headline: "Trump names Waltz press secretary",
    summary: "UN ambassador Waltz starts 1 January, replacing Katie Zacharia, fired after five days.",
    key: "KEY: Starts 1 Jan; Zacharia lasted 5 days.",
    chip: ["CONFIRMED", [30, 86, 49], [255, 255, 255]], scene: thumbPodium, lat: 38.91, lon: -77.04,
  },
  {
    n: 7, kicker: "LONDON · SPORT", headline: "Chelsea beat 10-man Liverpool 3-0",
    summary: "Chelsea beat Liverpool 3-0; the visitors finished with ten men after a red card.",
    key: "KEY: Champions Liverpool well beaten.",
    chip: ["CONFIRMED", [30, 86, 49], [255, 255, 255]], scene: thumbSoccer, lat: 51.5, lon: -0.12,
  },
  {
    n: 8, kicker: "SPACE · SCIENCE", headline: "Tianwen-2 samples an asteroid",
    summary: "China's probe touches asteroid 2016 HO3, the smallest body ever sampled.",
    key: "KEY: Samples return to Earth in 2027.",
    chip: ["OFFICIAL", NAVY, [255, 255, 255]], scene: thumbSpace, lat: 19.61, lon: 110.95,
  },
  {
    n: 9, kicker: "BAHAMAS · GOLF", headline: "Tiger shoots 75 at Hero",
    summary: "Tiger Woods shot 75 in the second round of his Hero World Challenge comeback.",
    key: "KEY: His comeback rolls into the weekend.",
    chip: ["CONFIRMED", [30, 86, 49], [255, 255, 255]], scene: thumbGolf, lat: 25.0, lon: -77.4,
  },
  {
    n: 10, kicker: "ROME · POLITICS", headline: "Meloni unveils EUR 2.5bn energy aid",
    summary: "Meloni tells her Atreju rally the government is working on a EUR 2.5bn energy package.",
    key: "KEY: Announced ahead of the 2027 election.",
    chip: ["CONFIRMED", [30, 86, 49], [255, 255, 255]], scene: thumbRally, lat: 41.9, lon: 12.5,
  },
  {
    n: 11, kicker: "BANJUL, THE GAMBIA · VOTE", headline: "Gambia votes; Barrow seeks 3rd term",
    summary: "Voters choose a president; results are not in at the evening cutoff. No winner yet.",
    key: "KEY: 1.1m+ voters; results still pending.",
    chip: ["CONFIRMED", [30, 86, 49], [255, 255, 255]], scene: thumbBallot, lat: 13.45, lon: -16.58,
  },
  {
    n: 12, kicker: "DOHA · DIPLOMACY", headline: "MI6 chief warns of AI catastrophe",
    summary: "Blaise Metreweli urges West-China cooperation at the Doha Forum; cites 1.6m casualties.",
    key: "KEY: 600k+ Russian troops killed, she says.",
    chip: ["CONFIRMED", [30, 86, 49], [255, 255, 255]], scene: thumbDoha, lat: 25.29, lon: 51.53,
  },
  {
    n: 13, kicker: "ABU DHABI · SPORT", headline: "Hadjar takes first F1 pole",
    summary: "Isack Hadjar claims his first Formula One pole at the season-ending Abu Dhabi GP.",
    key: "KEY: Race itself is on Sunday.",
    chip: ["CONFIRMED", [30, 86, 49], [255, 255, 255]], scene: thumbF1, lat: 24.47, lon: 54.37,
  },
  {
    n: 14, kicker: "FROSINONE · SPORT", headline: "Inter rally from 4-1 to draw 4-4",
    summary: "Inter trailed 4-1 at half-time at Frosinone, then scored three late goals to draw 4-4.",
    key: "KEY: Second 4-4 away draw in a row.",
    chip: ["CONFIRMED", [30, 86, 49], [255, 255, 255]], scene: thumbSoccer, lat: 41.6, lon: 13.3,
  },
  {
    n: 15, kicker: "BRUSSELS · DIPLOMACY", headline: "West to Moscow: name a talks date",
    summary: "The US, EU, NATO and Ukraine say they are ready for talks; Moscow must name a date.",
    key: "KEY: Statement published overnight Saturday.",
    chip: ["CONFIRMED", [30, 86, 49], [255, 255, 255]], scene: thumbEU, lat: 50.85, lon: 4.35,
  },
];

const LIST: string[] = [
  "Iran vows to hit US bases if attacked (CLAIM)",
  "Anthropic investor warns AI could end humanity in years",
  "Hezbollah chief rejects disarmament",
  "France halves tourist visas for Algerians",
  "France deports academic Andreas Malm after detention",
  "Princeton researcher freed from ICE detention in Virginia",
  "Chef dies after NYC subway attack; a 12-year-old charged",
  "SpiceJet suspends flights Dec 5-10; charters continue",
  "Marchand breaks 400m medley world record",
  "Man Utd fans block team bus; kick-off delayed 95 min",
  "Platini sues FIFA over 2015 events",
  "Al-Sharaa: 3m+ Syrians returned; 2m homes planned",
  "EU frees EUR 1.78bn for Ukraine air defence",
  "Doha Forum opens; Guterres addresses leaders",
  "Iran FM Araghchi: dialogue needed 'to save lives'",
  "Astronaut Anil Menon to run a marathon on the ISS treadmill",
  "Gaza force could enter in 30-60 days, Board of Peace says",
  "Plateau toll rises to 62 after Barkin Ladi attacks",
  "Douglass lowers 50m freestyle record twice",
  "Lecce beat Napoli; Monza stun Como in Serie A",
];

const STATS: [string, string][] = [
  ["12", "KILLED IN KYIV STRIKES"],
  ["8", "KILLED AT REKO DIQ MINE"],
  ["123", "RUSSIAN DRONES OVERNIGHT"],
  ["1.1M+", "GAMBIA VOTERS"],
  ["3-0", "CHELSEA OVER LIVERPOOL"],
  ["1", "FIRST POLE FOR HADJAR"],
];

const DATE_CHECK =
  "F-16 crash (4 Dec) · Fujian tunnel fire (4 Dec) · Bolton sentenced (4 Dec) · Nvidia 10-Q miss (4 Dec) · Tunisia boat (4 Dec) · Dior Dublin show (4 Dec) · Billie Holiday pardon (4 Dec) · Brazil court review (4 Dec) · Mauritania boat (1 Dec) · Sydney heat peak (4 Dec) · US jobs -6,000 (4 Dec) · Kyiv mourning day (4 Dec) · Sarov fire (4 Dec) · Papua toll 62 (4 Dec) · RBI hike to 6.00% (4 Dec) · Hormuz tanker claims (4 Dec) · TSMC Arizona fab (4 Dec) · Spain election (4 Dec) · WEF picks Lagarde (4 Dec) · Bitcoin slide (3 Dec) · Cognition $78bn raise (3 Dec) · Lenacapavir in Zambia (25 Nov) · EU EUR 1.8bn Ukraine loan (4 Dec)";

const UTC_ITEMS: [string, string][] = [
  ["OVERNIGHT", "Kyiv strikes"],
  ["MORNING", "Reko Diq attack"],
  ["MIDDAY", "Doha Forum opens"],
  ["AFTERNOON", "Hadjar takes pole"],
  ["EVENING", "Hasan executed"],
];

// map pins: [number, lat, lon, dx, dy] (dx/dy nudge the badge off the true point)
// Europe pins are nudged wide — 6 pins share a ~100px span, so leader
// lines keep the numbers readable instead of stacking on each other.
const PINS: [number, number, number, number, number][] = [
  [1, 29.1, 62.1, 12, -8],
  [2, 50.45, 30.52, 16, -14],
  [3, 31.13, -97.77, 0, 0],
  [4, 38.0, 23.7, 10, 22],
  [5, 24.71, 46.68, -12, 10],
  [6, 38.91, -77.04, -10, -10],
  [7, 51.5, -0.12, -16, -12],
  [8, 19.61, 110.95, 0, 0],
  [9, 25.0, -77.4, 10, 10],
  [10, 41.9, 12.5, -18, 12],
  [11, 13.45, -16.58, 0, 0],
  [12, 25.29, 51.53, -12, -12],
  [13, 24.47, 54.37, 12, 10],
  [14, 41.6, 13.3, 18, 14],
  [15, 50.85, 4.35, 0, -18],
];

// ---------------------------------------------------------------- layout
const CX = 64; // content left
const CW = 952; // content width
const CXR = CX + CW;

function drawRail(): void {
  cv.rect(0, 0, 56, H, GREEN_DK);
  cv.rect(56, 0, 3, H, GOLD);
  // stacked SATURDAY letters, top to bottom
  const word = "SATURDAY";
  let y = 150;
  for (const ch of word) {
    const w = textWidth(ch, 15, "sans-bold");
    drawLine(ch, 28 - w / 2, y, 15, "sans-bold", GOLD_LT);
    y += 22;
  }
  cv.rect(18, y + 8, 20, 2, GOLD);
  const d1 = "5 DEC";
  const w1 = textWidth(d1, 13, "sans-bold");
  drawLine(d1, 28 - w1 / 2, y + 34, 13, "sans-bold", [255, 255, 255]);
  const d2 = "2026";
  const w2 = textWidth(d2, 13, "sans-bold");
  drawLine(d2, 28 - w2 / 2, y + 54, 13, "sans-bold", [255, 255, 255]);
  // bottom: 35 stories marker
  const b = "35 STORIES";
  const wb = textWidth(b, 10, "sans-bold");
  drawLine(b, 28 - wb / 2, 960, 10, "sans-bold", GOLD_LT);
}

function drawMasthead(): void {
  drawLine("THE WORLD IN ONE DAY", CX, 30, 13, "sans-bold", GREEN, 2);
  drawLine("Saturday 5 December 2026", CX, 70, 40, "serif-bold", INK);
  drawLine("35 stories · 15 places on the map · every one dated 5 December 2026", CX, 90, 11, "sans", MUTED);
  cv.rect(CX, 97, CW, 3, GOLD);
}

function drawStats(): void {
  const cellW = CW / 6;
  for (let i = 0; i < STATS.length; i++) {
    const x = CX + i * cellW;
    cv.rect(x, 108, 26, 3, GOLD);
    drawLine(STATS[i][0], x, 132, 28, "serif-bold", GREEN_DK);
    // one line only — labels are written to fit; a second line would be
    // hidden behind the hero cards, as in v1
    drawLine(STATS[i][1], x, 144, 8.5, "sans-bold", MUTED);
  }
}

function drawUTCStrip(): void {
  const y = 158;
  const h = 22;
  cv.rect(CX, y, CW, h, GREEN_DK);
  let px = CX + 10;
  px += drawLine("THE DAY IN UTC", px, y + 15, 9, "sans-bold", GOLD_LT) + 14;
  for (let i = 0; i < UTC_ITEMS.length; i++) {
    px += drawLine(UTC_ITEMS[i][0], px, y + 15, 9, "sans-bold", GOLD_LT);
    px += drawLine(" " + UTC_ITEMS[i][1], px, y + 15, 9, "sans", [255, 255, 255]);
    if (i < UTC_ITEMS.length - 1) px += drawLine("  ·  ", px, y + 15, 9, "sans", GOLD_LT);
  }
}

function drawHero(h: Hero, x: number, y: number, w: number, hh: number): void {
  cv.roundedRect(x, y, w, hh, 4, CARD);
  cv.frame(x, y, w, hh, CARD_LINE);
  const ih = 96;
  h.scene(x + 1, y + 1, w - 2, ih);
  badge(x + 20, y + 20, h.n, 12);
  const cw = chipWidth(h.chip[0]);
  chip(x + w - cw - 8, y + 10, h.chip[0], h.chip[1], h.chip[2]);
  drawLine(h.kicker, x + 12, y + 110, 8.5, "sans-bold", GREEN);
  drawText(h.headline, x + 12, y + 128, 16, "serif-bold", INK, w - 24, 19);
  drawText(h.summary, x + 12, y + 164, 11, "sans", INK, w - 24, 13.5);
  drawLine(h.why, x + 12, y + 205, 9.5, "sans-bold", GREEN_DK);
  drawLine("Source: " + h.source, x + 12, y + hh - 6, 8.5, "sans", MUTED);
}

function drawMedium(m: Medium, x: number, y: number, w: number, hh: number): void {
  cv.roundedRect(x, y, w, hh, 3, CARD);
  cv.frame(x, y, w, hh, CARD_LINE);
  m.scene(x + 1, y + 1, 51, hh - 2);
  badge(x + 11, y + 11, m.n, 9);
  const tx = x + 60;
  const tw = w - 68;
  const cw = chipWidth(m.chip[0]);
  chip(x + w - cw - 6, y + 4, m.chip[0], m.chip[1], m.chip[2]);
  drawLine(m.kicker, tx, y + 11, 8, "sans-bold", GREEN);
  drawLine(m.headline, tx, y + 23, 11, "sans-bold", INK);
  drawText(m.summary, tx, y + 35, 10, "sans", INK, tw, 12);
  drawLine(m.key, tx, y + 59, 9, "sans-bold", GREEN_DK);
}

// Sutherland–Hodgman clip of a polygon to a rect
function clipPoly(
  pts: [number, number][],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): [number, number][] {
  let out = pts;
  const edges: [(p: [number, number]) => boolean, (a: [number, number], b: [number, number]) => [number, number]][] = [
    [(p) => p[0] >= x0, (a, b) => [x0, a[1] + ((x0 - a[0]) / (b[0] - a[0])) * (b[1] - a[1])]],
    [(p) => p[0] <= x1, (a, b) => [x1, a[1] + ((x1 - a[0]) / (b[0] - a[0])) * (b[1] - a[1])]],
    [(p) => p[1] >= y0, (a, b) => [a[0] + ((y0 - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), y0]],
    [(p) => p[1] <= y1, (a, b) => [a[0] + ((y1 - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), y1]],
  ];
  for (const [inside, inter] of edges) {
    if (out.length === 0) break;
    const next: [number, number][] = [];
    for (let i = 0; i < out.length; i++) {
      const cur = out[i];
      const prev = out[(i + out.length - 1) % out.length];
      const curIn = inside(cur);
      const prevIn = inside(prev);
      if (curIn) {
        if (!prevIn) next.push(inter(prev, cur));
        next.push(cur);
      } else if (prevIn) {
        next.push(inter(prev, cur));
      }
    }
    out = next;
  }
  return out;
}

function drawMap(): void {
  const mx = CX;
  const my = 695;
  const mw = CW;
  const mh = 108;
  drawLine("WHERE IT HAPPENED — 15 PLACES ON THE MAP", mx, my - 6, 11, "sans-bold", GREEN_DK);
  cv.rect(mx, my, mw, mh, SEA);
  cv.frame(mx, my, mw, mh, CARD_LINE);
  const coast: [number, number][][] = JSON.parse(fs.readFileSync(path.join(BOT_DIR, "coast.json"), "utf8"));
  for (const poly of coast) {
    const pts: [number, number][] = poly.map(([nx, ny]) => [mx + nx * mw, my + ((ny - 0.0833) / 0.6389) * mh]);
    const clipped = clipPoly(pts, mx, my, mx + mw, my + mh);
    if (clipped.length >= 3) cv.polygon(clipped, LAND);
  }
  // graticule: equator + a few meridians, faint
  const eqY = my + ((0.5 - 0.0833) / 0.6389) * mh;
  cv.line(mx, eqY, mx + mw, eqY, 1, [190, 205, 190]);
  for (const lon of [-120, -60, 0, 60, 120]) {
    const gx = mx + ((lon + 180) / 360) * mw;
    cv.line(gx, my, gx, my + mh, 1, [190, 205, 190]);
  }
  // pins
  for (const [n, lat, lon, dx, dy] of PINS) {
    const px = mx + ((lon + 180) / 360) * mw;
    const py = my + ((75 - lat) / 115) * mh;
    const bx = px + dx;
    const by = py + dy;
    if (dx !== 0 || dy !== 0) cv.line(px, py, bx, by, 1, RED);
    cv.circle(px, py, 2.5, RED);
    cv.circle(bx, by, 9, RED);
    cv.circle(bx, by, 7.5, [198, 52, 38]);
    const label = String(n);
    const w = textWidth(label, 9, "sans-bold");
    drawLine(label, bx - w / 2, by + 3.5, 9, "sans-bold", [255, 255, 255]);
  }
}

function drawList(): void {
  drawLine("ALSO ON SATURDAY 5 DECEMBER", CX, 817, 11, "sans-bold", GREEN_DK);
  const colW = 466;
  for (let i = 0; i < LIST.length; i++) {
    const col = i < 10 ? 0 : 1;
    const row = i % 10;
    const x = CX + col * (colW + 20);
    const y = 829 + row * 12;
    const num = String(16 + i);
    drawLine(num, x, y, 10, "sans-bold", RED);
    drawLine(LIST[i], x + 22, y, 10.5, "sans", INK);
  }
}

function drawFooter(): void {
  cv.rect(CX, 945, CW, 1, GOLD);
  drawLine("DATE CHECK — LEFT OUT ON PURPOSE (NOT 5 DECEMBER):", CX, 959, 9, "sans-bold", RED);
  drawText(DATE_CHECK, CX, 971, 9, "sans", MUTED, CW, 11);
  drawCentered(
    "Drawings are illustrations, not photographs. Sources: vocemundi · Augerton Digest · Open Chronicle · AP · Reuters · BBC.",
    CX + CW / 2,
    1012,
    8.5,
    "sans",
    MUTED,
  );
}

// ---------------------------------------------------------------- main
function main(): void {
  cv.fill(PAPER);
  drawRail();
  drawMasthead();
  drawStats();
  drawUTCStrip();
  const heroXs = [CX, CX + 320, CX + 640];
  for (let i = 0; i < 3; i++) drawHero(HEROES[i], heroXs[i], 186, 312, 220);
  const medY0 = 412;
  const medH = 64;
  const medGap = 5;
  for (let i = 0; i < 12; i++) {
    const row = Math.floor(i / 3);
    const col = i % 3;
    drawMedium(MEDIUMS[i], CX + col * 320, medY0 + row * (medH + medGap), 312, medH);
  }
  drawMap();
  drawList();
  drawFooter();

  const outDir = process.env.MAKEFUN_OUTPUT_DIR || path.join(BOT_DIR, "out");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "entry.png");
  const png = encodePNG(cv.buf, W, H);
  fs.writeFileSync(outPath, png, { mode: 0o644 });
  console.log(`wrote ${outPath} ${png.length} bytes`);
}

main();
