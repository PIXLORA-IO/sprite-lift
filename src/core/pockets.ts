import type { DropReason, RGB, RgbaImage } from '../types';
import { labelComponents, dilateMask } from './components';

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
  const { width, height, data } = image;
  const n = width * height;
  const limit = options.tolerance * options.tolerance;
  const touched = dilateMask(bg2, width, height);

  const candidates = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    const label = labels[i] as number;
    if (label === 0) continue;
    if (drops[label] !== null && drops[label] !== undefined) continue;
    if (touched[i] !== 0) continue;
    const o = i * 4;
    const dr = (data[o] as number) - innerCenter.r;
    const dg = (data[o + 1] as number) - innerCenter.g;
    const db = (data[o + 2] as number) - innerCenter.b;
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
    const dr = (data[o] as number) - innerCenter.r;
    const dg = (data[o + 1] as number) - innerCenter.g;
    const db = (data[o + 2] as number) - innerCenter.b;
    distanceSums[label] = (distanceSums[label] as number) + Math.sqrt(dr * dr + dg * dg + db * db);
  }

  const keep = new Uint8Array(labeling.count + 1);
  let pocketCount = 0;
  let pocketPixels = 0;
  for (let label = 1; label <= labeling.count; label += 1) {
    const stat = labeling.stats[label];
    if (stat === undefined) continue;
    const area = stat.area;
    if (area < options.minArea) continue;
    if (Math.min(stat.width, stat.height) < options.minSide) continue;
    if (stat.width / Math.max(1, stat.height) > options.maxAspect) continue;
    if (area / (stat.width * stat.height) < options.minFill) continue;
    const meanDistance = (distanceSums[label] as number) / area;
    if (meanDistance > options.averageTolerance) continue;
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
