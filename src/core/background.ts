import type {
  BackgroundDetection,
  DetectBackgroundOptions,
  RGB,
  RgbaImage,
} from '../types';
import { labelComponents } from './components';
import {
  TRANSPARENT_ALPHA_THRESHOLD,
  assertInteger,
  assertNumber,
  assertRgbaImage,
  normalizeColorValue,
} from './utils';

function medianFromHistogram(hist: Int32Array, count: number): number {
  const lowerRank = (count - 1) >> 1;
  const upperRank = count >> 1;
  let acc = 0;
  let lower = 0;
  let upper = 0;
  let foundLower = false;
  for (let value = 0; value < 256; value += 1) {
    acc += hist[value] as number;
    if (!foundLower && acc > lowerRank) {
      lower = value;
      foundLower = true;
    }
    if (acc > upperRank) {
      upper = value;
      break;
    }
  }
  return (lower + upper) / 2;
}

interface MedianSeedResult {
  center: RGB;
  count: number;
}

function medianColor(
  data: Uint8ClampedArray,
  n: number,
  predicate: (offset: number) => boolean,
): MedianSeedResult {
  const histR = new Int32Array(256);
  const histG = new Int32Array(256);
  const histB = new Int32Array(256);
  let count = 0;
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    if (!predicate(o)) continue;
    histR[data[o] as number] = (histR[data[o] as number] as number) + 1;
    histG[data[o + 1] as number] = (histG[data[o + 1] as number] as number) + 1;
    histB[data[o + 2] as number] = (histB[data[o + 2] as number] as number) + 1;
    count += 1;
  }
  if (count === 0) {
    return { center: { r: 0, g: 0, b: 0 }, count: 0 };
  }
  return {
    center: {
      r: medianFromHistogram(histR, count),
      g: medianFromHistogram(histG, count),
      b: medianFromHistogram(histB, count),
    },
    count,
  };
}

/** Transparency share at or above which the canvas itself is the background. */
const TRANSPARENT_BACKGROUND_SHARE = 0.5;

/**
 * Minimum share of opaque inner pixels a single quantized color must cover
 * before a partially transparent image still uses opaque color detection.
 */
const FLAT_BACKGROUND_SHARE = 0.5;

function countTransparentPixels(data: Uint8ClampedArray, n: number): number {
  let count = 0;
  for (let i = 0; i < n; i += 1) {
    if ((data[i * 4 + 3] as number) < TRANSPARENT_ALPHA_THRESHOLD) count += 1;
  }
  return count;
}

function transparentMedianColor(data: Uint8ClampedArray, n: number): RGB {
  const result = medianColor(
    data,
    n,
    (o) => (data[o + 3] as number) < TRANSPARENT_ALPHA_THRESHOLD,
  );
  return result.count > 0 ? result.center : { r: 0, g: 0, b: 0 };
}

/**
 * Returns true when at least half of the frame is transparent, meaning the
 * canvas itself is the background (a transparency-backed sprite sheet).
 */
export function isTransparentCanvas(image: RgbaImage): boolean {
  const n = image.width * image.height;
  return countTransparentPixels(image.data, n) / n >= TRANSPARENT_BACKGROUND_SHARE;
}

/**
 * Returns true when a background mask from {@link detectBackground} covers
 * only transparent pixels, which marks a transparency-backed canvas rather
 * than a flat sheet with an opaque background color.
 */
export function isTransparencyBackedBackground(image: RgbaImage, mask: Uint8Array): boolean {
  const { data } = image;
  const n = image.width * image.height;
  let hasTransparent = false;
  for (let i = 0; i < n; i += 1) {
    const transparent = (data[i * 4 + 3] as number) < TRANSPARENT_ALPHA_THRESHOLD;
    if (transparent) hasTransparent = true;
    if (!transparent && mask[i] !== 0) return false;
  }
  return hasTransparent;
}

function transparentCanvasDetection(
  data: Uint8ClampedArray,
  n: number,
): BackgroundDetection {
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    if ((data[i * 4 + 3] as number) < TRANSPARENT_ALPHA_THRESHOLD) mask[i] = 1;
  }
  const color = transparentMedianColor(data, n);
  return { inner: color, outer: { ...color }, explicit: false, mask };
}

/**
 * Detects the flat sheet background.
 *
 * Transparent pixels (alpha below 128) are always background. A canvas that
 * is at least half transparent, or that is partially transparent without a
 * dominant opaque color, is treated as transparency-backed: only transparent
 * pixels are masked. Otherwise the inner background is the dominant
 * quantized color among opaque pixels in the central 92% of the image,
 * refined to the median color of all opaque pixels within `innerTolerance`
 * (default 26). The outer margin is the dominant opaque border-ring color,
 * and any border-connected component within `outerTolerance` (default 28) is
 * also treated as background. Pass `background` to skip auto-detection
 * entirely; transparent pixels remain background in that mode too.
 */
export function detectBackground(
  image: RgbaImage,
  options: DetectBackgroundOptions = {},
): BackgroundDetection {
  assertRgbaImage(image);
  const { width, height, data } = image;
  const n = width * height;

  const innerTolerance = assertNumber(
    options.innerTolerance ?? 26,
    'innerTolerance',
    0,
  );
  const outerTolerance = assertNumber(
    options.outerTolerance ?? 28,
    'outerTolerance',
    0,
  );
  const minBackgroundArea = assertInteger(
    options.minBackgroundArea ?? 300,
    'minBackgroundArea',
    0,
  );

  if (options.background !== undefined) {
    const color = normalizeColorValue(options.background, 'background');
    const mask = new Uint8Array(n);
    const limit = innerTolerance * innerTolerance;
    for (let i = 0; i < n; i += 1) {
      const o = i * 4;
      if ((data[o + 3] as number) < TRANSPARENT_ALPHA_THRESHOLD) {
        mask[i] = 1;
        continue;
      }
      const dr = (data[o] as number) - color.r;
      const dg = (data[o + 1] as number) - color.g;
      const db = (data[o + 2] as number) - color.b;
      if (dr * dr + dg * dg + db * db <= limit) mask[i] = 1;
    }
    return {
      inner: { ...color },
      outer: { ...color },
      explicit: true,
      mask,
    };
  }

  const transparentCount = countTransparentPixels(data, n);
  if (transparentCount / n >= TRANSPARENT_BACKGROUND_SHARE) {
    // Transparency-backed canvas: the canvas itself is the background and
    // only transparent pixels are masked, so opaque sprites stay intact.
    return transparentCanvasDetection(data, n);
  }

  // ---- inner background: dominant flat color in the inner region, then median ----
  let x0 = Math.floor(width * 0.04);
  let x1 = Math.floor(width * 0.96);
  let y0 = Math.floor(height * 0.04);
  let y1 = Math.floor(height * 0.96);
  if (x1 <= x0) {
    x0 = 0;
    x1 = width;
  }
  if (y1 <= y0) {
    y0 = 0;
    y1 = height;
  }
  const innerCounts = new Int32Array(32768);
  const countInnerBuckets = (bx0: number, bx1: number, by0: number, by1: number): number => {
    let opaque = 0;
    for (let y = by0; y < by1; y += 1) {
      const row = y * width;
      for (let x = bx0; x < bx1; x += 1) {
        const o = (row + x) * 4;
        if ((data[o + 3] as number) < TRANSPARENT_ALPHA_THRESHOLD) continue;
        const key =
          (((data[o] as number) >> 3) << 10) |
          (((data[o + 1] as number) >> 3) << 5) |
          ((data[o + 2] as number) >> 3);
        innerCounts[key] = (innerCounts[key] as number) + 1;
        opaque += 1;
      }
    }
    return opaque;
  };
  let opaqueInner = countInnerBuckets(x0, x1, y0, y1);
  if (opaqueInner === 0) {
    // No opaque pixels inside the inner window: fall back to the whole image
    // so the seeded median below always sees real pixels.
    innerCounts.fill(0);
    opaqueInner = countInnerBuckets(0, width, 0, height);
  }
  let topKey = 0;
  let topCount = -1;
  for (let key = 0; key < innerCounts.length; key += 1) {
    const value = innerCounts[key] as number;
    if (value > topCount) {
      topCount = value;
      topKey = key;
    }
  }
  if (
    transparentCount > 0 &&
    topCount / Math.max(1, opaqueInner) < FLAT_BACKGROUND_SHARE
  ) {
    // Partially transparent image without a dominant opaque color: treat the
    // canvas as transparency-backed instead of naming a sprite color as the
    // background.
    return transparentCanvasDetection(data, n);
  }
  const topColor: RGB = {
    r: (((topKey >> 10) & 31) << 3) + 4,
    g: (((topKey >> 5) & 31) << 3) + 4,
    b: ((topKey & 31) << 3) + 4,
  };

  const firstSeed = medianColor(data, n, (o) => {
    if ((data[o + 3] as number) < TRANSPARENT_ALPHA_THRESHOLD) return false;
    return (
      Math.abs((data[o] as number) - topColor.r) <= 14 &&
      Math.abs((data[o + 1] as number) - topColor.g) <= 14 &&
      Math.abs((data[o + 2] as number) - topColor.b) <= 14
    );
  });
  let innerCenter = firstSeed.count > 0 ? firstSeed.center : topColor;

  const refine = medianColor(data, n, (o) => {
    if ((data[o + 3] as number) < TRANSPARENT_ALPHA_THRESHOLD) return false;
    const dr = (data[o] as number) - innerCenter.r;
    const dg = (data[o + 1] as number) - innerCenter.g;
    const db = (data[o + 2] as number) - innerCenter.b;
    return dr * dr + dg * dg + db * db <= innerTolerance * innerTolerance;
  });
  if (refine.count > 0) innerCenter = refine.center;

  const innerMask = new Uint8Array(n);
  {
    const limit = innerTolerance * innerTolerance;
    for (let i = 0; i < n; i += 1) {
      const o = i * 4;
      if ((data[o + 3] as number) < TRANSPARENT_ALPHA_THRESHOLD) {
        // Transparent pixels always belong to the background mask.
        innerMask[i] = 1;
        continue;
      }
      const dr = (data[o] as number) - innerCenter.r;
      const dg = (data[o + 1] as number) - innerCenter.g;
      const db = (data[o + 2] as number) - innerCenter.b;
      if (dr * dr + dg * dg + db * db <= limit) innerMask[i] = 1;
    }
  }

  const bg = new Uint8Array(n);
  {
    const labeling = labelComponents(innerMask, width, height, { connectivity: 8 });
    const keep = new Uint8Array(labeling.count + 1);
    for (let label = 1; label <= labeling.count; label += 1) {
      if ((labeling.stats[label] as { area: number }).area >= minBackgroundArea) {
        keep[label] = 1;
      }
    }
    for (let i = 0; i < n; i += 1) {
      const label = labeling.labels[i] as number;
      if (label !== 0 && keep[label] !== 0) bg[i] = 1;
    }
  }

  // ---- outer margin: dominant border-ring color, border-connected only ----
  const ringCounts = new Int32Array(32768);
  let ringOpaque = 0;
  const addRingPixel = (pixel: number): void => {
    const o = pixel * 4;
    if ((data[o + 3] as number) < TRANSPARENT_ALPHA_THRESHOLD) return;
    const key =
      (((data[o] as number) >> 3) << 10) |
      (((data[o + 1] as number) >> 3) << 5) |
      ((data[o + 2] as number) >> 3);
    ringCounts[key] = (ringCounts[key] as number) + 1;
    ringOpaque += 1;
  };
  for (let x = 0; x < width; x += 1) {
    addRingPixel(x);
    addRingPixel((height - 1) * width + x);
  }
  for (let y = 0; y < height; y += 1) {
    addRingPixel(y * width);
    addRingPixel(y * width + width - 1);
  }
  let outerCenter: RGB;
  if (ringOpaque === 0) {
    // Every border pixel is transparent: the inner background doubles as the
    // outer margin color and no separate outer pass is needed.
    outerCenter = { ...innerCenter };
  } else {
    let ringKey = 0;
    let ringBest = -1;
    for (let key = 0; key < ringCounts.length; key += 1) {
      const value = ringCounts[key] as number;
      if (value > ringBest) {
        ringBest = value;
        ringKey = key;
      }
    }
    outerCenter = {
      r: (((ringKey >> 10) & 31) << 3) + 4,
      g: (((ringKey >> 5) & 31) << 3) + 4,
      b: ((ringKey & 31) << 3) + 4,
    };

    const outerMask = new Uint8Array(n);
    {
      const limit = outerTolerance * outerTolerance;
      for (let i = 0; i < n; i += 1) {
        const o = i * 4;
        if ((data[o + 3] as number) < TRANSPARENT_ALPHA_THRESHOLD) {
          // Transparent pixels bridge the outer pass to the opaque margin
          // that borders them.
          outerMask[i] = 1;
          continue;
        }
        const dr = (data[o] as number) - outerCenter.r;
        const dg = (data[o + 1] as number) - outerCenter.g;
        const db = (data[o + 2] as number) - outerCenter.b;
        if (dr * dr + dg * dg + db * db <= limit) outerMask[i] = 1;
      }
    }
    {
      const labeling = labelComponents(outerMask, width, height, { connectivity: 8 });
      const borderLabels = new Uint8Array(labeling.count + 1);
      for (let x = 0; x < width; x += 1) {
        const top = labeling.labels[x] as number;
        const bottom = labeling.labels[(height - 1) * width + x] as number;
        if (top !== 0) borderLabels[top] = 1;
        if (bottom !== 0) borderLabels[bottom] = 1;
      }
      for (let y = 0; y < height; y += 1) {
        const left = labeling.labels[y * width] as number;
        const right = labeling.labels[y * width + width - 1] as number;
        if (left !== 0) borderLabels[left] = 1;
        if (right !== 0) borderLabels[right] = 1;
      }
      for (let i = 0; i < n; i += 1) {
        const label = labeling.labels[i] as number;
        if (label !== 0 && borderLabels[label] !== 0) bg[i] = 1;
      }
    }
  }

  if (transparentCount > 0) {
    for (let i = 0; i < n; i += 1) {
      if ((data[i * 4 + 3] as number) < TRANSPARENT_ALPHA_THRESHOLD) bg[i] = 1;
    }
  }

  return {
    inner: innerCenter,
    outer: outerCenter,
    explicit: false,
    mask: bg,
  };
}
