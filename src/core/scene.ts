import type {
  ComponentStat,
  ExtractInfo,
  ExtractResult,
  ExtractedSprite,
  ResolvedExtractOptions,
  RGB,
  RgbaImage,
} from '../types';
import { squaredDistanceToColor } from './color';
import { labelComponents } from './components';
import { resolveExtractOptions } from './options';
import { readingOrder } from './order';
import { renderSceneOverlay } from './render';
import {
  TRANSPARENT_ALPHA_THRESHOLD,
  assertInteger,
  assertMask,
  assertNumber,
  assertRgbaImage,
  createImage,
} from './utils';

/**
 * Scene mode turns a full game-scene screenshot (sky gradient, horizon,
 * overlapping scenery) into object cutouts.
 *
 * Pipeline order:
 *   1. Grow the background from every border pixel through locally smooth
 *      colors (4-connected, small per-step RGB tolerance). This absorbs sky
 *      gradients, soft clouds, and flat haze that absolute tolerances miss.
 *   2. Label the foreground with 8-connectivity. The largest component is the
 *      scene backdrop; smaller detached components above a relative size
 *      threshold are kept whole as islands (HUD clusters, banners, clouds).
 *   3. Inside the scene component, compute a detail-density saliency map:
 *      black-hat outlines (morphological closing minus the image) are blurred
 *      into a local density of ink-like detail. Dense regions become object
 *      seeds, which are closed, hole-filled, and labeled into cutouts.
 *   4. Pixels of the scene component that no cutout claims are the backdrop;
 *      they are dropped (rendered amber in the QA overlay).
 */

/** Largest foreground component share that switches `scene: "auto"` to scene mode. */
export const SCENE_AUTO_TRIGGER_SHARE = 0.3;

/**
 * Returns true when the largest labeled foreground component covers at least
 * `share` of the frame, which signals a full scene rather than an asset sheet.
 */
export function isSceneDominant(
  stats: ReadonlyArray<ComponentStat>,
  pixelCount: number,
  share: number = SCENE_AUTO_TRIGGER_SHARE,
): boolean {
  if (pixelCount <= 0) return false;
  let largest = 0;
  for (let label = 1; label < stats.length; label += 1) {
    const stat = stats[label];
    if (stat !== undefined && stat.area > largest) largest = stat.area;
  }
  return largest / pixelCount >= share;
}

const FLOOD_TOLERANCE = 10;
const BLUR_SIGMA = 1;
const BLUR_RADIUS = 4;
const OUTLINE_THRESHOLD = 28;
const DENSITY_WINDOW = 41;
const DENSITY_THRESHOLD = 0.1;
const REGION_CLOSE_RADIUS = 4;
const SCENE_OBJECT_MIN_AREA = 800;
const SCENE_OBJECT_MIN_SHARE = 0.0008;
const ISLAND_MIN_AREA = 300;
const ISLAND_MIN_SHARE = 0.0005;

function squaredPixelDistance(data: Uint8ClampedArray, first: number, second: number): number {
  const oa = first * 4;
  const ob = second * 4;
  const dr = (data[oa] as number) - (data[ob] as number);
  const dg = (data[oa + 1] as number) - (data[ob + 1] as number);
  const db = (data[oa + 2] as number) - (data[ob + 2] as number);
  return dr * dr + dg * dg + db * db;
}

/**
 * 4-connected region growing from every border pixel. A neighbor joins the
 * background when its RGB distance to the adjacent background pixel is at
 * most `tolerance`, so gradual gradients are followed while hard edges stop
 * the flood. `seedMask` optionally restricts which border pixels may seed.
 *
 * Transparent pixels (alpha below 128) are always background: a transparent
 * border pixel always seeds, a transparent neighbor always joins, and the
 * flood never crosses from a transparent pixel into an opaque one by color.
 * Enclosed transparent areas are marked background after the flood.
 */
export function floodBackground(
  image: RgbaImage,
  tolerance: number,
  seedMask: Uint8Array | null = null,
): Uint8Array {
  assertRgbaImage(image);
  const { width, height, data } = image;
  const n = width * height;
  const stepTolerance = assertNumber(tolerance, 'tolerance', 0);
  if (seedMask !== null) assertMask(seedMask, width, height, 'seedMask');

  const background = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;

  const push = (index: number): void => {
    if (background[index] !== 0) return;
    background[index] = 1;
    queue[tail] = index;
    tail += 1;
  };
  const isTransparent = (index: number): boolean =>
    (data[index * 4 + 3] as number) < TRANSPARENT_ALPHA_THRESHOLD;
  const seedAllowed = (index: number): boolean =>
    seedMask === null || seedMask[index] !== 0 || isTransparent(index);

  for (let x = 0; x < width; x += 1) {
    const top = x;
    const bottom = (height - 1) * width + x;
    if (seedAllowed(top)) push(top);
    if (seedAllowed(bottom)) push(bottom);
  }
  for (let y = 0; y < height; y += 1) {
    const left = y * width;
    const right = left + width - 1;
    if (seedAllowed(left)) push(left);
    if (seedAllowed(right)) push(right);
  }
  if (tail === 0 && seedMask !== null) {
    // Explicit-color seeds matched no border pixel: fall back to every border pixel.
    return floodBackground(image, tolerance, null);
  }

  const limit = stepTolerance * stepTolerance;
  const tryJoin = (neighbor: number, index: number, currentTransparent: boolean): void => {
    if (background[neighbor] !== 0) return;
    if (isTransparent(neighbor)) {
      push(neighbor);
      return;
    }
    if (!currentTransparent && squaredPixelDistance(data, neighbor, index) <= limit) {
      push(neighbor);
    }
  };
  while (head < tail) {
    const index = queue[head] as number;
    head += 1;
    const x = index % width;
    const y = (index - x) / width;
    const currentTransparent = isTransparent(index);
    if (x > 0) tryJoin(index - 1, index, currentTransparent);
    if (x + 1 < width) tryJoin(index + 1, index, currentTransparent);
    if (y > 0) tryJoin(index - width, index, currentTransparent);
    if (y + 1 < height) tryJoin(index + width, index, currentTransparent);
  }
  for (let i = 0; i < n; i += 1) {
    if (background[i] === 0 && isTransparent(i)) background[i] = 1;
  }
  return background;
}

/** Reflect-101 index padding (matches OpenCV's default blur border). */
function reflect101(index: number, size: number): number {
  if (size <= 1) return 0;
  let value = index;
  if (value < 0) value = -value;
  else if (value >= size) value = 2 * (size - 1) - value;
  if (value < 0) return 0;
  if (value >= size) return size - 1;
  return value;
}

function computeGray(image: RgbaImage): Float32Array {
  const { width, height, data } = image;
  const n = width * height;
  const gray = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    gray[i] =
      0.299 * (data[o] as number) +
      0.587 * (data[o + 1] as number) +
      0.114 * (data[o + 2] as number);
  }
  return gray;
}

function assertFloatPlane(
  input: Float32Array,
  width: number,
  height: number,
  label: string,
): void {
  assertInteger(width, 'width', 1);
  assertInteger(height, 'height', 1);
  if (!(input instanceof Float32Array)) {
    throw new TypeError(`${label} must be a Float32Array.`);
  }
  if (input.length !== width * height) {
    throw new RangeError(
      `${label} has length ${input.length}, expected ${width * height} for a ${width}x${height} plane.`,
    );
  }
}

/** Separable Gaussian blur with normalized taps and reflect-101 borders. */
export function gaussianBlur(
  input: Float32Array,
  width: number,
  height: number,
  sigma: number,
  radius: number,
): Float32Array {
  assertFloatPlane(input, width, height, 'input');
  const kernelSigma = assertNumber(sigma, 'sigma', 0);
  if (kernelSigma === 0) {
    throw new RangeError('sigma must be greater than 0.');
  }
  const kernelRadius = assertInteger(radius, 'radius', 0);
  const size = kernelRadius * 2 + 1;
  const kernel = new Float32Array(size);
  let weightSum = 0;
  for (let k = -kernelRadius; k <= kernelRadius; k += 1) {
    const weight = Math.exp(-(k * k) / (2 * kernelSigma * kernelSigma));
    kernel[k + kernelRadius] = weight;
    weightSum += weight;
  }
  for (let i = 0; i < size; i += 1) kernel[i] = (kernel[i] as number) / weightSum;

  const n = width * height;
  const horizontal = new Float32Array(n);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      let acc = 0;
      for (let k = -kernelRadius; k <= kernelRadius; k += 1) {
        acc +=
          (input[row + reflect101(x + k, width)] as number) *
          (kernel[k + kernelRadius] as number);
      }
      horizontal[row + x] = acc;
    }
  }
  const out = new Float32Array(n);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let acc = 0;
      for (let k = -kernelRadius; k <= kernelRadius; k += 1) {
        acc +=
          (horizontal[reflect101(y + k, height) * width + x] as number) *
          (kernel[k + kernelRadius] as number);
      }
      out[y * width + x] = acc;
    }
  }
  return out;
}

/**
 * One grayscale morphology pass with a 7x7 ellipse kernel (clipped borders,
 * like OpenCV's default morphology border). The ellipse rows have horizontal
 * half-widths [0, 2, 3, 3, 3, 2, 0], so each row's horizontal extremes are
 * precomputed once and combined vertically.
 */
function ellipsePass(
  input: Float32Array,
  out: Float32Array,
  width: number,
  height: number,
  dilate: boolean,
): void {
  const n = width * height;
  const narrow = new Float32Array(n);
  const wide = new Float32Array(n);

  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      let bestNarrow = input[row + x] as number;
      let bestWide = bestNarrow;
      for (let k = 1; k <= 3; k += 1) {
        if (x - k >= 0) {
          const value = input[row + x - k] as number;
          if (dilate ? value > bestWide : value < bestWide) bestWide = value;
          if (k <= 2 && (dilate ? value > bestNarrow : value < bestNarrow)) bestNarrow = value;
        }
        if (x + k < width) {
          const value = input[row + x + k] as number;
          if (dilate ? value > bestWide : value < bestWide) bestWide = value;
          if (k <= 2 && (dilate ? value > bestNarrow : value < bestNarrow)) bestNarrow = value;
        }
      }
      narrow[row + x] = bestNarrow;
      wide[row + x] = bestWide;
    }
  }

  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    const rowMinus3 = y - 3 >= 0 ? (y - 3) * width : -1;
    const rowMinus2 = y - 2 >= 0 ? (y - 2) * width : -1;
    const rowMinus1 = y - 1 >= 0 ? (y - 1) * width : -1;
    const rowPlus1 = y + 1 < height ? (y + 1) * width : -1;
    const rowPlus2 = y + 2 < height ? (y + 2) * width : -1;
    const rowPlus3 = y + 3 < height ? (y + 3) * width : -1;
    for (let x = 0; x < width; x += 1) {
      // Row offsets -3..3 with half-widths [0, 2, 3, 3, 3, 2, 0].
      let best = wide[row + x] as number;
      if (rowMinus3 >= 0) {
        const value = input[rowMinus3 + x] as number;
        if (dilate ? value > best : value < best) best = value;
      }
      if (rowMinus2 >= 0) {
        const value = narrow[rowMinus2 + x] as number;
        if (dilate ? value > best : value < best) best = value;
      }
      if (rowMinus1 >= 0) {
        const value = wide[rowMinus1 + x] as number;
        if (dilate ? value > best : value < best) best = value;
      }
      if (rowPlus1 >= 0) {
        const value = wide[rowPlus1 + x] as number;
        if (dilate ? value > best : value < best) best = value;
      }
      if (rowPlus2 >= 0) {
        const value = narrow[rowPlus2 + x] as number;
        if (dilate ? value > best : value < best) best = value;
      }
      if (rowPlus3 >= 0) {
        const value = input[rowPlus3 + x] as number;
        if (dilate ? value > best : value < best) best = value;
      }
      out[row + x] = best;
    }
  }
}

/** 7x7 ellipse grayscale closing: dilation followed by erosion. */
export function closeEllipse7x7(input: Float32Array, width: number, height: number): Float32Array {
  assertFloatPlane(input, width, height, 'input');
  const dilated = new Float32Array(input.length);
  ellipsePass(input, dilated, width, height, true);
  const closed = new Float32Array(input.length);
  ellipsePass(dilated, closed, width, height, false);
  return closed;
}

/**
 * Mean of a 0/1 float mask over a square window with reflect-101 borders,
 * evaluated in O(1) per pixel through an integral image of the padded mask.
 */
export function boxBlurMask(
  mask: Float32Array,
  width: number,
  height: number,
  window: number,
): Float32Array {
  assertFloatPlane(mask, width, height, 'mask');
  const windowSize = assertInteger(window, 'window', 1);
  if (windowSize % 2 === 0) {
    throw new RangeError(`window must be an odd integer (received ${String(window)}).`);
  }
  const radius = (windowSize - 1) / 2;
  const paddedWidth = width + radius * 2;
  const paddedHeight = height + radius * 2;
  const stride = paddedWidth + 1;
  const integral = new Int32Array((paddedHeight + 1) * stride);
  for (let py = 0; py < paddedHeight; py += 1) {
    const sourceRow = reflect101(py - radius, height) * width;
    const currentRow = (py + 1) * stride;
    const previousRow = py * stride;
    let rowSum = 0;
    for (let px = 0; px < paddedWidth; px += 1) {
      rowSum += mask[sourceRow + reflect101(px - radius, width)] as number;
      integral[currentRow + px + 1] = (integral[previousRow + px + 1] as number) + rowSum;
    }
  }
  const area = windowSize * windowSize;
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const top = y * stride;
    const bottom = (y + windowSize) * stride;
    for (let x = 0; x < width; x += 1) {
      const sum =
        (integral[bottom + x + windowSize] as number) -
        (integral[top + x + windowSize] as number) -
        (integral[bottom + x] as number) +
        (integral[top + x] as number);
      out[y * width + x] = sum / area;
    }
  }
  return out;
}

function horizontalFilter(
  input: Uint8Array,
  output: Uint8Array,
  width: number,
  height: number,
  radius: number,
  dilate: boolean,
): void {
  const prefix = new Int32Array(width + 1);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    prefix[0] = 0;
    for (let x = 0; x < width; x += 1) {
      prefix[x + 1] = (prefix[x] as number) + (input[row + x] !== 0 ? 1 : 0);
    }
    for (let x = 0; x < width; x += 1) {
      const x0 = x - radius < 0 ? 0 : x - radius;
      const x1 = x + radius >= width ? width - 1 : x + radius;
      const count = (prefix[x1 + 1] as number) - (prefix[x0] as number);
      const keep = dilate ? count > 0 : count === x1 - x0 + 1;
      if (keep) output[row + x] = 1;
    }
  }
}

function verticalFilter(
  input: Uint8Array,
  output: Uint8Array,
  width: number,
  height: number,
  radius: number,
  dilate: boolean,
): void {
  const prefix = new Int32Array(height + 1);
  for (let x = 0; x < width; x += 1) {
    prefix[0] = 0;
    for (let y = 0; y < height; y += 1) {
      prefix[y + 1] = (prefix[y] as number) + (input[y * width + x] !== 0 ? 1 : 0);
    }
    for (let y = 0; y < height; y += 1) {
      const y0 = y - radius < 0 ? 0 : y - radius;
      const y1 = y + radius >= height ? height - 1 : y + radius;
      const count = (prefix[y1 + 1] as number) - (prefix[y0] as number);
      const keep = dilate ? count > 0 : count === y1 - y0 + 1;
      if (keep) output[y * width + x] = 1;
    }
  }
}

/** Binary square closing: dilation followed by erosion, separable and clipped. */
export function closeMaskSquare(
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number,
): Uint8Array {
  assertInteger(width, 'width', 1);
  assertInteger(height, 'height', 1);
  assertMask(mask, width, height);
  const filterRadius = assertInteger(radius, 'radius', 0);
  const n = width * height;
  const temp = new Uint8Array(n);
  const dilated = new Uint8Array(n);
  horizontalFilter(mask, temp, width, height, filterRadius, true);
  verticalFilter(temp, dilated, width, height, filterRadius, true);
  const erodedHorizontal = new Uint8Array(n);
  horizontalFilter(dilated, erodedHorizontal, width, height, filterRadius, false);
  const out = new Uint8Array(n);
  verticalFilter(erodedHorizontal, out, width, height, filterRadius, false);
  return out;
}

/**
 * Fills every hole that is fully enclosed by the mask (4-connected exterior
 * flood from the image border through unset pixels).
 */
export function fillHoles(mask: Uint8Array, width: number, height: number): Uint8Array {
  assertInteger(width, 'width', 1);
  assertInteger(height, 'height', 1);
  assertMask(mask, width, height);
  const n = width * height;
  const exterior = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  const push = (index: number): void => {
    if (mask[index] !== 0 || exterior[index] !== 0) return;
    exterior[index] = 1;
    queue[tail] = index;
    tail += 1;
  };
  for (let x = 0; x < width; x += 1) {
    push(x);
    push((height - 1) * width + x);
  }
  for (let y = 0; y < height; y += 1) {
    push(y * width);
    push(y * width + width - 1);
  }
  while (head < tail) {
    const index = queue[head] as number;
    head += 1;
    const x = index % width;
    const y = (index - x) / width;
    if (x > 0) push(index - 1);
    if (x + 1 < width) push(index + 1);
    if (y > 0) push(index - width);
    if (y + 1 < height) push(index + width);
  }
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    if (mask[i] !== 0 || exterior[i] === 0) out[i] = 1;
  }
  return out;
}

function histogramMedian(histogram: Int32Array, count: number): number {
  if (count <= 0) return 0;
  const lowIndex = (count - 1) >> 1;
  const highIndex = count >> 1;
  let seen = 0;
  let low = 0;
  let high = 0;
  let hasLow = false;
  for (let value = 0; value < 256; value += 1) {
    seen += histogram[value] as number;
    if (!hasLow && seen > lowIndex) {
      low = value;
      hasLow = true;
    }
    if (seen > highIndex) {
      high = value;
      break;
    }
  }
  return Math.round((low + high) / 2);
}

function maskedMedianColor(image: RgbaImage, mask: Uint8Array, wanted: boolean): RGB {
  const { data } = image;
  const n = mask.length;
  const histR = new Int32Array(256);
  const histG = new Int32Array(256);
  const histB = new Int32Array(256);
  let count = 0;
  for (let i = 0; i < n; i += 1) {
    if ((mask[i] !== 0) !== wanted) continue;
    const o = i * 4;
    // Transparent pixels carry no meaningful color; skip them so the median
    // reflects the visible background.
    if ((data[o + 3] as number) < TRANSPARENT_ALPHA_THRESHOLD) continue;
    histR[data[o] as number] = (histR[data[o] as number] as number) + 1;
    histG[data[o + 1] as number] = (histG[data[o + 1] as number] as number) + 1;
    histB[data[o + 2] as number] = (histB[data[o + 2] as number] as number) + 1;
    count += 1;
  }
  return {
    r: histogramMedian(histR, count),
    g: histogramMedian(histG, count),
    b: histogramMedian(histB, count),
  };
}

function borderMedianColor(image: RgbaImage): RGB {
  const { width, height, data } = image;
  const histR = new Int32Array(256);
  const histG = new Int32Array(256);
  const histB = new Int32Array(256);
  let count = 0;
  const add = (x: number, y: number): void => {
    const o = (y * width + x) * 4;
    if ((data[o + 3] as number) < TRANSPARENT_ALPHA_THRESHOLD) return;
    histR[data[o] as number] = (histR[data[o] as number] as number) + 1;
    histG[data[o + 1] as number] = (histG[data[o + 1] as number] as number) + 1;
    histB[data[o + 2] as number] = (histB[data[o + 2] as number] as number) + 1;
    count += 1;
  };
  for (let x = 0; x < width; x += 1) {
    add(x, 0);
    add(x, height - 1);
  }
  for (let y = 1; y < height - 1; y += 1) {
    add(0, y);
    add(width - 1, y);
  }
  return {
    r: histogramMedian(histR, count),
    g: histogramMedian(histG, count),
    b: histogramMedian(histB, count),
  };
}

/**
 * Builds a border seed mask containing border pixels within `tolerance` of an
 * explicit background color, or null when no border pixel matches.
 */
function explicitBorderSeeds(image: RgbaImage, color: RGB, tolerance: number): Uint8Array | null {
  const { width, height, data } = image;
  const seeds = new Uint8Array(width * height);
  const limit = tolerance * tolerance;
  let matches = 0;
  const test = (x: number, y: number): void => {
    const index = y * width + x;
    if (squaredDistanceToColor(data, index * 4, color) <= limit) {
      seeds[index] = 1;
      matches += 1;
    }
  };
  for (let x = 0; x < width; x += 1) {
    test(x, 0);
    test(x, height - 1);
  }
  for (let y = 1; y < height - 1; y += 1) {
    test(0, y);
    test(width - 1, y);
  }
  return matches > 0 ? seeds : null;
}

/**
 * Runs the scene-mode extractor: smooth background flood, island retention,
 * detail-density saliency inside the main scene component, hole filling, and
 * arbitrary-mask cutouts. The input image is never mutated.
 */
export function extractScene(image: RgbaImage, resolved: ResolvedExtractOptions): ExtractResult {
  assertRgbaImage(image);
  if (resolved === null || typeof resolved !== 'object') {
    throw new TypeError('options must be an object.');
  }
  const options = resolveExtractOptions({
    ...resolved,
    background: resolved.background === null ? undefined : resolved.background,
  });
  const { width, height, data } = image;
  const n = width * height;

  // ---- 1. smooth background flood from the border ----
  const explicitSeeds =
    options.background === null
      ? null
      : explicitBorderSeeds(image, options.background, options.innerTolerance);
  const backgroundMask = floodBackground(image, FLOOD_TOLERANCE, explicitSeeds);
  let backgroundPixels = 0;
  for (let i = 0; i < n; i += 1) {
    if (backgroundMask[i] !== 0) backgroundPixels += 1;
  }
  const innerBackground: RGB =
    options.background === null
      ? maskedMedianColor(image, backgroundMask, true)
      : { ...options.background };
  const outerBackground: RGB =
    options.background === null ? borderMedianColor(image) : { ...options.background };

  // ---- 2. foreground components: giant scene backdrop vs whole islands ----
  const foreground = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    foreground[i] = backgroundMask[i] === 0 ? 1 : 0;
  }
  const labeling = labelComponents(foreground, width, height, { connectivity: 8 });

  let sceneLabel = 0;
  let sceneArea = 0;
  for (let label = 1; label <= labeling.count; label += 1) {
    const stat = labeling.stats[label];
    if (stat !== undefined && stat.area > sceneArea) {
      sceneArea = stat.area;
      sceneLabel = label;
    }
  }
  const sceneMask = new Uint8Array(n);
  const islandMinArea = Math.max(ISLAND_MIN_AREA, Math.floor(n * ISLAND_MIN_SHARE));
  const keepLabels = new Uint8Array(labeling.count + 1);
  if (sceneLabel !== 0) {
    for (let i = 0; i < n; i += 1) {
      if (labeling.labels[i] === sceneLabel) sceneMask[i] = 1;
    }
  }
  let islandsKept = 0;
  for (let label = 1; label <= labeling.count; label += 1) {
    if (label === sceneLabel) continue;
    const stat = labeling.stats[label];
    if (stat !== undefined && stat.area >= islandMinArea) {
      keepLabels[label] = 1;
      islandsKept += 1;
    }
  }
  const keepMask = new Uint8Array(n);
  if (labeling.count > 0) {
    for (let i = 0; i < n; i += 1) {
      const label = labeling.labels[i] as number;
      if (label !== 0 && keepLabels[label] !== 0) keepMask[i] = 1;
    }
  }

  // ---- 3. detail-density objects inside the giant scene component ----
  let sceneObjectCount = 0;
  if (sceneLabel !== 0) {
    const blurred = gaussianBlur(
      computeGray(image),
      width,
      height,
      BLUR_SIGMA,
      BLUR_RADIUS,
    );
    const closed = closeEllipse7x7(blurred, width, height);
    const outline = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      const blackhat = (closed[i] as number) - (blurred[i] as number);
      if (sceneMask[i] !== 0 && blackhat > OUTLINE_THRESHOLD) outline[i] = 1;
    }
    const density = boxBlurMask(outline, width, height, DENSITY_WINDOW);
    const seeds = new Uint8Array(n);
    for (let i = 0; i < n; i += 1) {
      if (sceneMask[i] !== 0 && (density[i] as number) > DENSITY_THRESHOLD) seeds[i] = 1;
    }
    const closedMask = closeMaskSquare(seeds, width, height, REGION_CLOSE_RADIUS);
    const filled = fillHoles(closedMask, width, height);
    for (let i = 0; i < n; i += 1) {
      if (filled[i] !== 0 && (foreground[i] === 0 || sceneMask[i] === 0)) filled[i] = 0;
    }
    const sceneLabeling = labelComponents(filled, width, height, { connectivity: 8 });
    const sceneObjectMinArea = Math.max(
      SCENE_OBJECT_MIN_AREA,
      Math.floor(n * SCENE_OBJECT_MIN_SHARE),
    );
    const sceneKeepLabels = new Uint8Array(sceneLabeling.count + 1);
    for (let label = 1; label <= sceneLabeling.count; label += 1) {
      const stat = sceneLabeling.stats[label];
      if (stat !== undefined && stat.area >= sceneObjectMinArea) {
        sceneKeepLabels[label] = 1;
        sceneObjectCount += 1;
      }
    }
    for (let i = 0; i < n; i += 1) {
      const label = sceneLabeling.labels[i] as number;
      if (label !== 0 && sceneKeepLabels[label] !== 0) keepMask[i] = 1;
    }
  }

  // ---- 4. order kept regions and cut arbitrary-mask sprites ----
  const finalLabeling = labelComponents(keepMask, width, height, { connectivity: 8 });
  const objectCount = finalLabeling.count;
  const pixelLists: Int32Array[] = new Array(objectCount + 1);
  for (let label = 1; label <= objectCount; label += 1) {
    const stat = finalLabeling.stats[label];
    pixelLists[label] = new Int32Array(stat !== undefined ? stat.area : 0);
  }
  const cursors = new Int32Array(objectCount + 1);
  for (let i = 0; i < n; i += 1) {
    const label = finalLabeling.labels[i] as number;
    if (label === 0) continue;
    const list = pixelLists[label] as Int32Array;
    const cursor = cursors[label] as number;
    list[cursor] = i;
    cursors[label] = cursor + 1;
  }

  const objects = readingOrder(
    finalLabeling.stats.slice(1).map((stat) => ({ ...stat })),
  );
  const digits = Math.max(3, String(objects.length).length);
  const padding = options.padding;
  const sprites: ExtractedSprite[] = [];
  for (let index = 0; index < objects.length; index += 1) {
    const object = objects[index] as (typeof objects)[number];
    const outWidth = object.width + padding * 2;
    const outHeight = object.height + padding * 2;
    const cutout = createImage(outWidth, outHeight);
    const dst = cutout.data;
    const pixels = pixelLists[object.label] as Int32Array;
    for (let k = 0; k < pixels.length; k += 1) {
      const pixel = pixels[k] as number;
      const px = pixel % width;
      const py = (pixel - px) / width;
      const src = pixel * 4;
      const dx = px - object.x + padding;
      const dy = py - object.y + padding;
      const dstOffset = (dy * outWidth + dx) * 4;
      dst[dstOffset] = data[src] as number;
      dst[dstOffset + 1] = data[src + 1] as number;
      dst[dstOffset + 2] = data[src + 2] as number;
      dst[dstOffset + 3] = 255;
    }
    const order = index + 1;
    sprites.push({
      index: order,
      name: `${options.namePrefix}-${String(order).padStart(digits, '0')}`,
      x: object.x,
      y: object.y,
      width: object.width,
      height: object.height,
      area: object.area,
      parts: 1,
      image: cutout,
    });
  }

  // ---- overlay, info, stats ----
  let keptPixels = 0;
  for (let i = 0; i < n; i += 1) {
    if (keepMask[i] !== 0) keptPixels += 1;
  }
  const foregroundPixels = n - backgroundPixels;
  const backdropPixels = Math.max(0, foregroundPixels - keptPixels);
  // The dominant scene component is kept and decomposed into scene objects.
  const keptComponents = islandsKept + (sceneObjectCount > 0 ? 1 : 0);
  const droppedComponents = labeling.count - keptComponents;
  const overlay = renderSceneOverlay(image, backgroundMask, keepMask);
  const info: ExtractInfo = {
    width,
    height,
    background: {
      inner: innerBackground,
      outer: outerBackground,
      explicit: options.background !== null,
    },
    mode: 'scene',
    options,
    stats: {
      backgroundPixels,
      linePixels: 0,
      rawComponents: labeling.count,
      keptComponents,
      droppedComponents,
      droppedByReason: {
        textBand: 0,
        rule: 0,
        small: droppedComponents,
        frame: 0,
        edge: 0,
      },
      pocketCount: 0,
      pocketPixels: 0,
      objectCount: sprites.length,
      multiPartObjects: 0,
      verticalLineBands: [],
      horizontalLineBands: [],
      textBands: [],
      backdropPixels,
    },
  };
  return { sprites, info, overlay };
}
