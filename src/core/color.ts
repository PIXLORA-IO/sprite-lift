import type { RGB, RgbaImage } from '../types';
import { assertRgbaImage } from './utils';

export interface Hsv {
  /** Hue in OpenCV 8-bit scale (0..179). */
  h: number;
  /** Saturation (0..255). */
  s: number;
  /** Value (0..255). */
  v: number;
}

export interface HsvPlanes {
  h: Uint8Array;
  s: Uint8Array;
  v: Uint8Array;
}

const HSV_SHIFT = 12;
const HSV_ROUND = 1 << (HSV_SHIFT - 1);

// OpenCV's 8-bit RGB -> HSV conversion uses fixed-point lookup tables.
const SDIV_TABLE = new Int32Array(256);
const HDIV_TABLE = new Int32Array(256);
for (let i = 1; i < 256; i += 1) {
  SDIV_TABLE[i] = Math.round((255 * (1 << HSV_SHIFT)) / i);
  HDIV_TABLE[i] = Math.round((180 * (1 << HSV_SHIFT)) / (6 * i));
}

/**
 * Converts 8-bit RGB to HSV using the same integer arithmetic as OpenCV's
 * COLOR_RGB2HSV (H in 0..179, S in 0..255, V in 0..255).
 */
export function rgbToHsv(r: number, g: number, b: number): Hsv {
  const v = r >= g ? (r >= b ? r : b) : g >= b ? g : b;
  const vmin = r <= g ? (r <= b ? r : b) : g <= b ? g : b;
  const diff = v - vmin;
  const vr = v === r ? -1 : 0;
  const vg = v === g ? -1 : 0;

  const s = v === 0 ? 0 : (diff * SDIV_TABLE[v] + HSV_ROUND) >> HSV_SHIFT;

  const huePart =
    (vr & (g - b)) +
    (~vr & ((vg & (b - r + 2 * diff)) + (~vg & (r - g + 4 * diff))));
  let h = diff === 0 ? 0 : (huePart * HDIV_TABLE[diff] + HSV_ROUND) >> HSV_SHIFT;
  if (h < 0) h += 180;
  if (h > 179) h = 179;

  return { h, s, v };
}

/** Computes H, S, and V planes for every pixel of an image in one pass. */
export function computeHsvPlanes(image: RgbaImage): HsvPlanes {
  assertRgbaImage(image);
  const { width, height, data } = image;
  const n = width * height;
  const h = new Uint8Array(n);
  const s = new Uint8Array(n);
  const v = new Uint8Array(n);

  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    const r = data[o] as number;
    const g = data[o + 1] as number;
    const b = data[o + 2] as number;
    const hsv = rgbToHsv(r, g, b);
    h[i] = hsv.h;
    s[i] = hsv.s;
    v[i] = hsv.v;
  }

  return { h, s, v };
}

/** Squared RGB distance between one pixel and a center color. */
export function squaredDistanceToColor(
  data: Uint8ClampedArray,
  offset: number,
  color: RGB,
): number {
  const dr = (data[offset] as number) - color.r;
  const dg = (data[offset + 1] as number) - color.g;
  const db = (data[offset + 2] as number) - color.b;
  return dr * dr + dg * dg + db * db;
}

export function colorDistance(a: RGB, b: RGB): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}
