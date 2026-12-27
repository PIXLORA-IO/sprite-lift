import type {
  ComponentLabeling,
  ComponentStat,
  LabelComponentsOptions,
} from '../types';
import { assertInteger, assertMask } from './utils';

function findRoot(parent: Int32Array, label: number): number {
  let current = label;
  while (parent[current] !== current) {
    parent[current] = parent[parent[current] as number] as number;
    current = parent[current] as number;
  }
  return current;
}

/**
 * Labels connected components of a binary mask with a deterministic two-pass
 * union-find scan. Labels are 1..count in first-pixel scan order; stats[0] is
 * a zero placeholder so stats[label] describes component `label`.
 */
export function labelComponents(
  mask: Uint8Array,
  width: number,
  height: number,
  options: LabelComponentsOptions = {},
): ComponentLabeling {
  assertInteger(width, 'width', 1);
  assertInteger(height, 'height', 1);
  assertMask(mask, width, height);
  const connectivity = options.connectivity ?? 8;
  if (connectivity !== 4 && connectivity !== 8) {
    throw new RangeError(
      `connectivity must be 4 or 8 (received ${String(connectivity)}).`,
    );
  }

  const n = width * height;
  const labels = new Int32Array(n);
  let parent = new Int32Array(Math.min(n + 1, 4096));
  let capacity = parent.length;
  let nextLabel = 1;

  const allocateLabel = (): number => {
    if (nextLabel >= capacity) {
      const nextCapacity = Math.min(n + 1, capacity * 2);
      const grown = new Int32Array(nextCapacity);
      grown.set(parent);
      parent = grown;
      capacity = nextCapacity;
    }
    const label = nextLabel;
    nextLabel += 1;
    parent[label] = label;
    return label;
  };

  const useNeighbor = (neighborLabel: number, best: number): number => {
    if (neighborLabel === 0) return best;
    if (best === 0) return neighborLabel;
    if (neighborLabel !== best) {
      const rootA = findRoot(parent, best);
      const rootB = findRoot(parent, neighborLabel);
      if (rootA !== rootB) parent[rootB] = rootA;
    }
    return best;
  };

  const eight = connectivity === 8;
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    const prevRow = row - width;
    for (let x = 0; x < width; x += 1) {
      const idx = row + x;
      if (mask[idx] === 0) continue;
      let best = 0;
      if (x > 0) best = useNeighbor(labels[idx - 1] as number, best);
      if (y > 0) {
        if (eight && x > 0) {
          best = useNeighbor(labels[prevRow + x - 1] as number, best);
        }
        best = useNeighbor(labels[prevRow + x] as number, best);
        if (eight && x + 1 < width) {
          best = useNeighbor(labels[prevRow + x + 1] as number, best);
        }
      }
      labels[idx] = best === 0 ? allocateLabel() : best;
    }
  }

  const remap = new Int32Array(nextLabel);
  const rootToLabel = new Int32Array(nextLabel);
  let count = 0;
  for (let label = 1; label < nextLabel; label += 1) {
    const root = findRoot(parent, label);
    let mapped = rootToLabel[root] as number;
    if (mapped === 0) {
      count += 1;
      mapped = count;
      rootToLabel[root] = mapped;
    }
    remap[label] = mapped;
  }

  const minX = new Int32Array(count + 1).fill(width);
  const minY = new Int32Array(count + 1).fill(height);
  const maxX = new Int32Array(count + 1).fill(-1);
  const maxY = new Int32Array(count + 1).fill(-1);
  const areas = new Int32Array(count + 1);

  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      const idx = row + x;
      const raw = labels[idx] as number;
      if (raw === 0) continue;
      const label = remap[raw] as number;
      labels[idx] = label;
      areas[label] = (areas[label] as number) + 1;
      if (x < (minX[label] as number)) minX[label] = x;
      if (x > (maxX[label] as number)) maxX[label] = x;
      if (y < (minY[label] as number)) minY[label] = y;
      if (y > (maxY[label] as number)) maxY[label] = y;
    }
  }

  const stats: ComponentStat[] = new Array(count + 1);
  stats[0] = { label: 0, x: 0, y: 0, width: 0, height: 0, area: 0 };
  for (let label = 1; label <= count; label += 1) {
    const x = minX[label] as number;
    const y = minY[label] as number;
    stats[label] = {
      label,
      x,
      y,
      width: (maxX[label] as number) - x + 1,
      height: (maxY[label] as number) - y + 1,
      area: areas[label] as number,
    };
  }

  return { width, height, count, labels, stats };
}

/**
 * Binary 3x3 dilation (8-neighborhood) with separable horizontal + vertical
 * passes. Returns a 0/1 Uint8Array of the same size.
 */
export function dilateMask(mask: Uint8Array, width: number, height: number): Uint8Array {
  assertInteger(width, 'width', 1);
  assertInteger(height, 'height', 1);
  assertMask(mask, width, height);
  const n = width * height;
  const horizontal = new Uint8Array(n);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      const idx = row + x;
      if (
        mask[idx] !== 0 ||
        (x > 0 && mask[idx - 1] !== 0) ||
        (x + 1 < width && mask[idx + 1] !== 0)
      ) {
        horizontal[idx] = 1;
      }
    }
  }
  const out = new Uint8Array(n);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    const prev = row - width;
    const next = row + width;
    for (let x = 0; x < width; x += 1) {
      const idx = row + x;
      if (
        horizontal[idx] !== 0 ||
        (y > 0 && horizontal[prev + x] !== 0) ||
        (y + 1 < height && horizontal[next + x] !== 0)
      ) {
        out[idx] = 1;
      }
    }
  }
  return out;
}
