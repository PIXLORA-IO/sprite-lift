import type {
  BackgroundDetection,
  DetectLinesOptions,
  LineBand,
  LineDetection,
  RgbaImage,
} from '../types';
import { computeHsvPlanes } from './color';
import { dilateMask } from './components';
import { assertInteger, assertMask, assertNumber, assertRgbaImage } from './utils';

function bandsFromCounts(counts: Int32Array, threshold: number): LineBand[] {
  const bands: LineBand[] = [];
  let start = -1;
  let previous = -1;
  for (let index = 0; index < counts.length; index += 1) {
    if ((counts[index] as number) <= threshold) continue;
    if (start === -1) {
      start = index;
    } else if (index > previous + 2) {
      bands.push({ start, end: previous });
      start = index;
    }
    previous = index;
  }
  if (start !== -1) bands.push({ start, end: previous });
  return bands;
}

/**
 * Detects thin slate-colored grid lines, panel separators, and the decorative
 * frame around an asset sheet.
 *
 * 1. Candidate line pixels satisfy a narrow blue-grey HSV window outside the
 *    background.
 * 2. Morphological openings with a 1x`lineLength` kernel find long horizontal
 *    and vertical runs; columns/rows where enough pixels survive become bands.
 * 3. Within each band (+3px), candidate pixels matching a wider slate window
 *    are flood-grown from the long-run core or from dilated background pixels,
 *    which catches antialiased and short connector segments.
 * 4. The result is dilated by 3x3 and background pixels are excluded.
 */
export function detectLines(
  image: RgbaImage,
  background: BackgroundDetection,
  options: DetectLinesOptions = {},
): LineDetection {
  assertRgbaImage(image);
  const { width, height, data } = image;
  const n = width * height;
  assertMask(background.mask, width, height, 'background.mask');

  const lineLength = assertInteger(options.lineLength ?? 41, 'lineLength', 1);
  const lineBandFraction = assertNumber(
    options.lineBandFraction ?? 0.2,
    'lineBandFraction',
    0,
    1,
  );
  const bg = background.mask;
  const { h: hues, s: sats, v: vals } = computeHsvPlanes(image);

  // ---- narrow line-color candidate mask ----
  const candidates = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    if (bg[i] !== 0) continue;
    const h = hues[i] as number;
    const s = sats[i] as number;
    const v = vals[i] as number;
    if (h >= 92 && h <= 112 && s >= 18 && s <= 105 && v >= 105 && v <= 186) {
      candidates[i] = 1;
    }
  }

  // ---- vertical opening (L x 1) + per-column counts ----
  const verticalCore = new Uint8Array(n);
  const columnCounts = new Int32Array(width);
  for (let x = 0; x < width; x += 1) {
    let runStart = -1;
    let count = 0;
    for (let y = 0; y <= height; y += 1) {
      const isLine = y < height && candidates[y * width + x] !== 0;
      if (isLine) {
        if (runStart === -1) runStart = y;
      } else if (runStart !== -1) {
        if (y - runStart >= lineLength) {
          for (let yy = runStart; yy < y; yy += 1) {
            verticalCore[yy * width + x] = 1;
          }
          count += y - runStart;
        }
        runStart = -1;
      }
    }
    columnCounts[x] = count;
  }

  // ---- horizontal opening (1 x L) + per-row counts ----
  const horizontalCore = new Uint8Array(n);
  const rowCounts = new Int32Array(height);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    let runStart = -1;
    let count = 0;
    for (let x = 0; x <= width; x += 1) {
      const isLine = x < width && candidates[row + x] !== 0;
      if (isLine) {
        if (runStart === -1) runStart = x;
      } else if (runStart !== -1) {
        if (x - runStart >= lineLength) {
          for (let xx = runStart; xx < x; xx += 1) horizontalCore[row + xx] = 1;
          count += x - runStart;
        }
        runStart = -1;
      }
    }
    rowCounts[y] = count;
  }

  const vBands = bandsFromCounts(columnCounts, lineBandFraction * height);
  const hBands = bandsFromCounts(rowCounts, lineBandFraction * width);
  const frameVBands = vBands.filter(
    (band) => band.end <= 0.06 * width || band.start >= 0.94 * width,
  );
  const frameHBands = hBands.filter(
    (band) => band.end <= 0.06 * height || band.start >= 0.94 * height,
  );

  // ---- wide slate-color mask for band-restricted growth ----
  const slate = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    if (bg[i] !== 0) continue;
    const h = hues[i] as number;
    const s = sats[i] as number;
    const v = vals[i] as number;
    if (h < 90 || h > 113 || s < 12 || s > 115 || v < 125 || v > 192) continue;
    const o = i * 4;
    const r = data[o] as number;
    const g = data[o + 1] as number;
    const b = data[o + 2] as number;
    const gr = g - r;
    const br = b - r;
    if (gr >= -2 && gr <= 32 && br >= -2 && br <= 52) slate[i] = 1;
  }

  const core = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    if (verticalCore[i] !== 0 || horizontalCore[i] !== 0) core[i] = 1;
  }
  const bgDilated = dilateMask(bg, width, height);
  const lines = new Uint8Array(core);
  const seen = new Int32Array(n);
  let stamp = 0;

  const growBand = (vertical: boolean, band: LineBand): void => {
    const limit = vertical ? width : height;
    const start = Math.max(0, band.start - 3);
    const end = Math.min(limit - 1, band.end + 3);
    if (end < start) return;
    stamp += 1;
    const currentStamp = stamp;
    const capacity = vertical ? (end - start + 1) * height : width * (end - start + 1);
    const queue = new Int32Array(capacity);
    let head = 0;
    let tail = 0;

    if (vertical) {
      for (let x = start; x <= end; x += 1) {
        for (let y = 0; y < height; y += 1) {
          const idx = y * width + x;
          if (slate[idx] === 0 || bg[idx] !== 0) continue;
          if (bgDilated[idx] === 0 && core[idx] === 0) continue;
          if (seen[idx] === currentStamp) continue;
          seen[idx] = currentStamp;
          queue[tail] = idx;
          tail += 1;
        }
      }
    } else {
      for (let y = start; y <= end; y += 1) {
        const row = y * width;
        for (let x = 0; x < width; x += 1) {
          const idx = row + x;
          if (slate[idx] === 0 || bg[idx] !== 0) continue;
          if (bgDilated[idx] === 0 && core[idx] === 0) continue;
          if (seen[idx] === currentStamp) continue;
          seen[idx] = currentStamp;
          queue[tail] = idx;
          tail += 1;
        }
      }
    }

    while (head < tail) {
      const idx = queue[head] as number;
      head += 1;
      lines[idx] = 1;
      const x = idx % width;
      const y = (idx - x) / width;
      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        if (!vertical && (ny < start || ny > end)) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          if (vertical && (nx < start || nx > end)) continue;
          const neighbor = ny * width + nx;
          if (seen[neighbor] === currentStamp) continue;
          if (bg[neighbor] !== 0 || slate[neighbor] === 0) continue;
          seen[neighbor] = currentStamp;
          queue[tail] = neighbor;
          tail += 1;
        }
      }
    }
  };

  for (const band of vBands) growBand(true, band);
  for (const band of hBands) growBand(false, band);

  const dilated = dilateMask(lines, width, height);
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    if (dilated[i] !== 0 && bg[i] === 0) mask[i] = 1;
  }

  return { mask, vBands, hBands, frameVBands, frameHBands };
}
