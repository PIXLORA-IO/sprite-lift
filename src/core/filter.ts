import type { ComponentStat, DropReason, LineBand, Rect } from '../types';
import type { HsvPlanes } from './color';

export interface RawComponent extends ComponentStat {
  /** Fraction of pixels that are bright and desaturated (text / white chrome). */
  bf: number;
}

export interface FilterOptions {
  width: number;
  height: number;
  removeText: boolean;
  minArea: number;
  frameVBands: LineBand[];
  frameHBands: LineBand[];
}

export interface FilterResult {
  drops: Array<DropReason | null>;
  textBands: Rect[];
}

/**
 * Computes the bright/desaturated pixel fraction for every labeled component
 * (`V >= 185 && S <= 85` in OpenCV's 8-bit HSV scale).
 */
export function computeBrightFractions(
  planes: HsvPlanes,
  labels: Int32Array,
  stats: ComponentStat[],
): Float64Array {
  const count = stats.length - 1;
  const bright = new Int32Array(count + 1);
  const { s, v } = planes;
  for (let i = 0; i < labels.length; i += 1) {
    const label = labels[i] as number;
    if (label === 0) continue;
    if ((v[i] as number) >= 185 && (s[i] as number) <= 85) {
      bright[label] = (bright[label] as number) + 1;
    }
  }
  const fractions = new Float64Array(count + 1);
  for (let label = 1; label <= count; label += 1) {
    const area = (stats[label] as ComponentStat).area;
    fractions[label] = area > 0 ? (bright[label] as number) / area : 0;
  }
  return fractions;
}

interface TextBandAccumulator {
  y0: number;
  y1: number;
  members: RawComponent[];
}

interface ExpandedBand {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function dropReasonKey(reason: DropReason): 'textBand' | 'rule' | 'small' | 'frame' | 'edge' {
  switch (reason) {
    case 'text-band':
      return 'textBand';
    case 'rule':
      return 'rule';
    case 'small':
      return 'small';
    case 'frame':
      return 'frame';
    case 'edge':
      return 'edge';
  }
}

export { dropReasonKey };

/**
 * Classifies raw foreground components as dropped chrome or kept sprites.
 *
 * 1. Text bands: bright, short components are clustered into lines; a band is
 *    treated as text when it contains a word-like component (wide, mostly
 *    bright, at least 200 px). Every component wholly inside the band's
 *    expanded box (x ± 28, y ± 8) is dropped, which also removes its pill.
 * 2. Thin bright rules/underlines are dropped.
 * 3. Components below `minArea` are dropped.
 * 4. Small components near the outer frame bands, and components touching the
 *    image edge, are dropped.
 */
export function filterComponents(
  components: RawComponent[],
  options: FilterOptions,
): FilterResult {
  const { width, height, removeText, minArea, frameVBands, frameHBands } = options;
  let maxLabel = 0;
  for (const component of components) {
    if (component.label > maxLabel) maxLabel = component.label;
  }
  const drops: Array<DropReason | null> = new Array(maxLabel + 1).fill(null);
  const textBands: Rect[] = [];

  // ---- text band detection and removal ----
  if (removeText) {
    const candidates = components
      .filter(
        (c) => c.bf >= 0.12 && c.height <= 0.06 * height && c.area >= 20,
      )
      .sort((a, b) => a.y + a.height / 2 - (b.y + b.height / 2));

    const accumulators: TextBandAccumulator[] = [];
    for (const component of candidates) {
      const cy = component.y + component.height / 2;
      let placed = false;
      for (const band of accumulators) {
        const bh = band.y1 - band.y0;
        const bc = (band.y0 + band.y1) / 2;
        if (
          Math.abs(cy - bc) <= 0.35 * bh + 2 &&
          component.height <= 1.35 * bh &&
          component.height >= bh / 1.6
        ) {
          band.members.push(component);
          band.y0 = Math.min(band.y0, component.y);
          band.y1 = Math.max(band.y1, component.y + component.height);
          placed = true;
          break;
        }
      }
      if (!placed) {
        accumulators.push({
          y0: component.y,
          y1: component.y + component.height,
          members: [component],
        });
      }
    }

    const expanded: ExpandedBand[] = [];
    for (const band of accumulators) {
      const words = band.members.filter(
        (c) =>
          c.width / Math.max(1, c.height) >= 2.6 &&
          c.bf >= 0.25 &&
          c.area >= 200 &&
          c.height <= 0.055 * height,
      );
      if (words.length === 0) continue;

      let minX = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      for (const member of band.members) {
        minX = Math.min(minX, member.x);
        maxX = Math.max(maxX, member.x + member.width);
      }
      for (const word of words) {
        minX = Math.min(minX, word.x);
        maxX = Math.max(maxX, word.x + word.width);
      }
      const x0 = minX - 28;
      const x1 = maxX + 28;
      const y0 = band.y0 - 8;
      const y1 = band.y1 + 8;
      expanded.push({ x0, y0, x1, y1 });
      textBands.push({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 });
    }

    for (const component of components) {
      for (const band of expanded) {
        if (
          component.x >= band.x0 &&
          component.x + component.width <= band.x1 &&
          component.y >= band.y0 &&
          component.y + component.height <= band.y1
        ) {
          drops[component.label] = 'text-band';
          break;
        }
      }
    }
  }

  // ---- thin bright rules and small components ----
  for (const component of components) {
    if (drops[component.label] !== null) continue;
    const minSide = Math.min(component.width, component.height);
    const maxSide = Math.max(component.width, component.height);
    if (
      minSide <= 6 &&
      maxSide >= 12 &&
      component.bf >= 0.15 &&
      component.area < 400
    ) {
      drops[component.label] = 'rule';
    } else if (component.area < minArea) {
      drops[component.label] = 'small';
    }
  }

  // ---- frame ornaments and image-edge artifacts ----
  for (const component of components) {
    if (drops[component.label] !== null) continue;
    const right = component.x + component.width;
    const bottom = component.y + component.height;
    let nearFrame = false;
    for (const band of frameVBands) {
      if (component.x <= band.end + 18 && right >= band.start - 18) {
        nearFrame = true;
        break;
      }
    }
    if (!nearFrame) {
      for (const band of frameHBands) {
        if (component.y <= band.end + 18 && bottom >= band.start - 18) {
          nearFrame = true;
          break;
        }
      }
    }
    if (nearFrame && component.area < 2500) {
      drops[component.label] = 'frame';
    }
    if (
      component.x <= 1 ||
      component.y <= 1 ||
      right >= width - 1 ||
      bottom >= height - 1
    ) {
      drops[component.label] = 'edge';
    }
  }

  return { drops, textBands };
}
