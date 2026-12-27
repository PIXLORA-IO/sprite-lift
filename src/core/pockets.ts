import type { DropReason, RGB, RgbaImage } from '../types';
import { labelComponents, dilateMask } from './components';
import {
  assertInteger,
  assertMask,
  assertNumber,
  assertRgbaImage,
  normalizeColor,
} from './utils';

export interface PocketOptions {
  tolerance: number;
  averageTolerance: number;
  minArea: number;
  minSide: number;
  minFill: number;
  maxAspect: number;
}

export interface PocketResult {
  mask: Uint8Array;
  count: number;
  pixels: number;
}

/**
 * Finds background-colored pockets enclosed inside kept sprites, such as
 * ladder rungs, ring holes, or gaps between bamboo stalks.
 *
 * Candidates are pixels of kept components within `tolerance` of the inner
 * background color, grouped with 8-connectivity, that never touch the dilated
 * background. A candidate is removed as a pocket when it is large enough, not
 * too elongated (`width / height <= maxAspect`), compact enough (`fill`), and
 * close enough on average to the exact background color. The mean-distance
 * guard keeps deliberate pale highlights from being punched out.
 */
export function findPockets(
  image: RgbaImage,
  labels: Int32Array,
  drops: Array<DropReason | null>,
  bg2: Uint8Array,
  innerCenter: RGB,
  options: PocketOptions,
): PocketResult {
  assertRgbaImage(image);
  const { width, height, data } = image;
  const n = width * height;
  if (!(labels instanceof Int32Array)) {
    throw new TypeError('labels must be an Int32Array.');
  }
  if (labels.length !== n) {
    throw new RangeError(
      `labels has length ${labels.length}, expected ${n} for a ${width}x${height} image.`,
    );
  }
  if (!Array.isArray(drops)) {
    throw new TypeError('drops must be an array of drop reasons.');
  }
  assertMask(bg2, width, height, 'bg2');
  const center = normalizeColor(innerCenter, 'innerCenter');
  if (options === null || typeof options !== 'object') {
    throw new TypeError('options must be an object.');
  }
  const tolerance = assertNumber(options.tolerance, 'tolerance', 0);
  const averageTolerance = assertNumber(
    options.averageTolerance,
    'averageTolerance',
    0,
  );
  const minArea = assertInteger(options.minArea, 'minArea', 0);
  const minSide = assertInteger(options.minSide, 'minSide', 1);
  const minFill = assertNumber(options.minFill, 'minFill', 0, 1);
  const maxAspect = assertNumber(options.maxAspect, 'maxAspect', 0);
  let maxLabel = 0;
  for (let i = 0; i < n; i += 1) {
    const label = labels[i] as number;
    if (label > maxLabel) maxLabel = label;
  }
  if (drops.length < maxLabel + 1) {
    throw new RangeError(
      `drops has length ${drops.length}, expected at least ${maxLabel + 1} for labels up to ${maxLabel}.`,
    );
  }
  const limit = tolerance * tolerance;
  const touched = dilateMask(bg2, width, height);

  const candidates = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    const label = labels[i] as number;
    if (label === 0) continue;
    if (drops[label] !== null && drops[label] !== undefined) continue;
    if (touched[i] !== 0) continue;
    const o = i * 4;
    const dr = (data[o] as number) - center.r;
    const dg = (data[o + 1] as number) - center.g;
    const db = (data[o + 2] as number) - center.b;
    if (dr * dr + dg * dg + db * db <= limit) candidates[i] = 1;
  }

  const labeling = labelComponents(candidates, width, height, { connectivity: 8 });
  const mask = new Uint8Array(n);
  if (labeling.count === 0) {
    return { mask, count: 0, pixels: 0 };
  }

  const distanceSums = new Float64Array(labeling.count + 1);
  for (let i = 0; i < n; i += 1) {
    const label = labeling.labels[i] as number;
    if (label === 0) continue;
    const o = i * 4;
    const dr = (data[o] as number) - center.r;
    const dg = (data[o + 1] as number) - center.g;
    const db = (data[o + 2] as number) - center.b;
    distanceSums[label] = (distanceSums[label] as number) + Math.sqrt(dr * dr + dg * dg + db * db);
  }

  const keep = new Uint8Array(labeling.count + 1);
  let pocketCount = 0;
  let pocketPixels = 0;
  for (let label = 1; label <= labeling.count; label += 1) {
    const stat = labeling.stats[label];
    if (stat === undefined) continue;
    const area = stat.area;
    if (area < minArea) continue;
    if (Math.min(stat.width, stat.height) < minSide) continue;
    if (stat.width / Math.max(1, stat.height) > maxAspect) continue;
    if (area / (stat.width * stat.height) < minFill) continue;
    const meanDistance = (distanceSums[label] as number) / area;
    if (meanDistance > averageTolerance) continue;
    keep[label] = 1;
    pocketCount += 1;
    pocketPixels += area;
  }

  if (pocketCount > 0) {
    for (let i = 0; i < n; i += 1) {
      const label = labeling.labels[i] as number;
      if (label !== 0 && keep[label] !== 0) mask[i] = 1;
    }
  }

  return { mask, count: pocketCount, pixels: pocketPixels };
}
