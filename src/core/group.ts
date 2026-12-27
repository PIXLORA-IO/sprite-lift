import type { GroupMode } from '../types';
import { assertInteger, assertNumber } from './utils';

export interface GroupComponent {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  area: number;
  /** Pixel indexes (y * imageWidth + x) belonging to this component. */
  pixels: Int32Array;
}

export interface GroupOptions {
  mode: GroupMode;
  /** Max bounding-box gap for "gap" mode. */
  groupGap: number;
  /** Max area ratio (small / big) for "satellite" mode. */
  satelliteRatio: number;
  /** Max bounding-box gap for "satellite" mode. */
  satelliteBboxGap: number;
  /** Max pixel-to-pixel distance for "satellite" mode. */
  satellitePixelDistance: number;
  imageWidth: number;
  imageHeight: number;
}

export interface ComponentGroup {
  /** Component ids sorted by descending area (ties keep ascending id). */
  members: number[];
  x: number;
  y: number;
  width: number;
  height: number;
  area: number;
}

interface ClusterInfo {
  members: number[];
  x: number;
  y: number;
  width: number;
  height: number;
  area: number;
}

function buildCluster(ids: number[], byId: Map<number, GroupComponent>): ClusterInfo {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let totalArea = 0;
  for (const id of ids) {
    const component = byId.get(id);
    if (component === undefined) {
      throw new Error(`Unknown component id ${id}.`);
    }
    minX = Math.min(minX, component.x);
    minY = Math.min(minY, component.y);
    maxX = Math.max(maxX, component.x + component.width);
    maxY = Math.max(maxY, component.y + component.height);
    totalArea += component.area;
  }
  const members = [...ids].sort((a, b) => {
    const areaA = (byId.get(a) as GroupComponent).area;
    const areaB = (byId.get(b) as GroupComponent).area;
    if (areaA !== areaB) return areaB - areaA;
    return a - b;
  });
  return {
    members,
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
    area: totalArea,
  };
}

function bboxGaps(a: ClusterInfo, b: ClusterInfo): { gx: number; gy: number } {
  const gx = Math.max(a.x - (b.x + b.width), b.x - (a.x + a.width));
  const gy = Math.max(a.y - (b.y + b.height), b.y - (a.y + a.height));
  return { gx, gy };
}

class UnionFind {
  private readonly parent: Int32Array;

  constructor(size: number) {
    this.parent = new Int32Array(size);
    for (let i = 0; i < size; i += 1) this.parent[i] = i;
  }

  find(x: number): number {
    let current = x;
    while ((this.parent[current] as number) !== current) {
      this.parent[current] = this.parent[this.parent[current] as number] as number;
      current = this.parent[current] as number;
    }
    return current;
  }

  union(a: number, b: number): boolean {
    const rootA = this.find(a);
    const rootB = this.find(b);
    if (rootA === rootB) return false;
    this.parent[rootB] = rootA;
    return true;
  }
}

function collectGroups(
  clusters: number[][],
  uf: UnionFind,
  byId: Map<number, GroupComponent>,
): ClusterInfo[] {
  const grouped = new Map<number, number[]>();
  for (let i = 0; i < clusters.length; i += 1) {
    const root = uf.find(i);
    let bucket = grouped.get(root);
    if (bucket === undefined) {
      bucket = [];
      grouped.set(root, bucket);
    }
    for (const id of clusters[i] as number[]) bucket.push(id);
  }
  const result: ClusterInfo[] = [];
  for (const ids of grouped.values()) result.push(buildCluster(ids, byId));
  return result.sort((a, b) => (b.members[0] as number) - (a.members[0] as number));
}

/**
 * Groups foreground components into sprites.
 *
 * - `none`: every component is its own sprite.
 * - `bbox`: components whose bounding boxes overlap (`gx < 0 && gy < 0`) merge.
 * - `gap`: bounding boxes separated by at most `groupGap` pixels merge.
 * - `satellite` (default): a small component merges into a larger cluster when
 *   its area is at most `satelliteRatio` of the cluster, its bounding box is
 *   within `satelliteBboxGap` pixels of the cluster box, and its nearest pixel
 *   is within `satellitePixelDistance` pixels of a cluster pixel. Passes repeat
 *   until stable, so a chain of fragments can join through a larger neighbor.
 */
export function groupComponents(
  components: GroupComponent[],
  options: GroupOptions,
): ComponentGroup[] {
  if (options === null || typeof options !== 'object') {
    throw new TypeError('options must be an object.');
  }
  const mode = options.mode;
  if (mode !== 'satellite' && mode !== 'bbox' && mode !== 'gap' && mode !== 'none') {
    throw new RangeError(
      `mode must be "satellite", "bbox", "gap", or "none" (received ${String(mode)}).`,
    );
  }
  const byId = new Map<number, GroupComponent>();
  for (const component of components) {
    if (byId.has(component.id)) {
      throw new Error(`Duplicate component id ${component.id}.`);
    }
    byId.set(component.id, component);
  }

  if (mode === 'none') {
    return components.map((component) => buildCluster([component.id], byId));
  }

  if (mode === 'bbox' || mode === 'gap') {
    const gap = assertInteger(options.groupGap, 'groupGap', 0);
    if (components.length === 0) return [];
    // Single-component clusters never change during the sweep, so build them once.
    const infos = components.map((component) => buildCluster([component.id], byId));
    const uf = new UnionFind(components.length);
    for (let i = 0; i < infos.length; i += 1) {
      const a = infos[i] as ClusterInfo;
      for (let j = i + 1; j < infos.length; j += 1) {
        const { gx, gy } = bboxGaps(a, infos[j] as ClusterInfo);
        if (mode === 'bbox' ? gx < 0 && gy < 0 : gx <= gap && gy <= gap) {
          uf.union(i, j);
        }
      }
    }
    const clusters = components.map((component) => [component.id]);
    return collectGroups(clusters, uf, byId);
  }

  const ratio = assertNumber(options.satelliteRatio, 'satelliteRatio', 0, 1);
  const bboxGapLimit = assertInteger(options.satelliteBboxGap, 'satelliteBboxGap', 0);
  const pixelDistance = assertNumber(
    options.satellitePixelDistance,
    'satellitePixelDistance',
    0,
  );
  const imageWidth = assertInteger(options.imageWidth, 'imageWidth', 1);
  const imageHeight = assertInteger(options.imageHeight, 'imageHeight', 1);
  if (components.length === 0) return [];
  const pixelLimit = pixelDistance * pixelDistance + 1e-9;
  const radius = Math.ceil(pixelDistance);
  const offsets: Array<[number, number]> = [];
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (dx * dx + dy * dy <= pixelLimit) offsets.push([dx, dy]);
    }
  }

  const tag = new Int32Array(imageWidth * imageHeight);
  let stamp = 0;

  const clustersWithinDistance = (
    small: ClusterInfo,
    big: ClusterInfo,
  ): boolean => {
    stamp += 1;
    const currentStamp = stamp;
    for (const id of big.members) {
      const component = byId.get(id) as GroupComponent;
      const pixels = component.pixels;
      for (let i = 0; i < pixels.length; i += 1) {
        tag[pixels[i] as number] = currentStamp;
      }
    }
    for (const id of small.members) {
      const component = byId.get(id) as GroupComponent;
      const pixels = component.pixels;
      for (let i = 0; i < pixels.length; i += 1) {
        const pixel = pixels[i] as number;
        const x = pixel % imageWidth;
        const y = (pixel - x) / imageWidth;
        for (const [dx, dy] of offsets) {
          const nx = x + dx;
          if (nx < 0 || nx >= imageWidth) continue;
          const ny = y + dy;
          if (ny < 0 || ny >= imageHeight) continue;
          if (tag[ny * imageWidth + nx] === currentStamp) return true;
        }
      }
    }
    return false;
  };

  let clusters: number[][] = components.map((component) => [component.id]);
  for (;;) {
    const infos = clusters.map((ids) => buildCluster(ids, byId));
    const uf = new UnionFind(clusters.length);
    for (let i = 0; i < infos.length; i += 1) {
      const a = infos[i] as ClusterInfo;
      for (let j = i + 1; j < infos.length; j += 1) {
        const b = infos[j] as ClusterInfo;
        const small = a.area <= b.area ? a : b;
        const big = a.area <= b.area ? b : a;
        if (big.area === 0 || small.area / big.area > ratio) continue;
        const { gx, gy } = bboxGaps(small, big);
        if (gx > bboxGapLimit || gy > bboxGapLimit) continue;
        if (clustersWithinDistance(small, big)) uf.union(i, j);
      }
    }

    const nextGroups = new Map<number, number[]>();
    for (let i = 0; i < clusters.length; i += 1) {
      const root = uf.find(i);
      let bucket = nextGroups.get(root);
      if (bucket === undefined) {
        bucket = [];
        nextGroups.set(root, bucket);
      }
      for (const id of clusters[i] as number[]) bucket.push(id);
    }
    const nextClusters = [...nextGroups.values()];
    if (nextClusters.length === clusters.length) {
      return infos
        .map((info) => ({
          members: info.members,
          x: info.x,
          y: info.y,
          width: info.width,
          height: info.height,
          area: info.area,
        }))
        .sort((a, b) => (b.members[0] as number) - (a.members[0] as number));
    }
    clusters = nextClusters;
  }
}
