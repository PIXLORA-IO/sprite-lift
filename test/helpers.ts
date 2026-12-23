import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ExtractStats, RgbaImage } from '../src/types';

export type RGBA = [number, number, number, number];

/** Sheet background used by the synthetic asset sheet fixture. */
export const BG: RGBA = [169, 186, 194, 255];
/** Outer margin / slate line color used by the synthetic fixture. */
export const OUTER: RGBA = [124, 140, 156, 255];
export const INK: RGBA = [36, 44, 52, 255];
export const WHITE: RGBA = [255, 255, 255, 255];
export const BLUE: RGBA = [46, 96, 168, 255];
export const RED: RGBA = [178, 64, 74, 255];
export const PURPLE: RGBA = [120, 70, 150, 255];
export const ORANGE: RGBA = [235, 140, 40, 255];

export function makeImage(
  width: number,
  height: number,
  fill: RGBA = [0, 0, 0, 0],
): RgbaImage {
  const image: RgbaImage = {
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4),
  };
  for (let i = 0; i < width * height; i += 1) {
    image.data[i * 4] = fill[0];
    image.data[i * 4 + 1] = fill[1];
    image.data[i * 4 + 2] = fill[2];
    image.data[i * 4 + 3] = fill[3];
  }
  return image;
}

export function setPixel(image: RgbaImage, x: number, y: number, color: RGBA): void {
  const index = (y * image.width + x) * 4;
  image.data[index] = color[0];
  image.data[index + 1] = color[1];
  image.data[index + 2] = color[2];
  image.data[index + 3] = color[3];
}

export function getPixel(image: RgbaImage, x: number, y: number): RGBA {
  const index = (y * image.width + x) * 4;
  return [
    image.data[index] ?? 0,
    image.data[index + 1] ?? 0,
    image.data[index + 2] ?? 0,
    image.data[index + 3] ?? 0,
  ];
}

export function fillRect(
  image: RgbaImage,
  x: number,
  y: number,
  width: number,
  height: number,
  color: RGBA,
): void {
  for (let py = y; py < y + height; py += 1) {
    for (let px = x; px < x + width; px += 1) {
      if (px < 0 || py < 0 || px >= image.width || py >= image.height) continue;
      setPixel(image, px, py, color);
    }
  }
}

export function countOpaque(image: RgbaImage): number {
  let count = 0;
  for (let i = 0; i < image.width * image.height; i += 1) {
    if ((image.data[i * 4 + 3] ?? 0) !== 0) count += 1;
  }
  return count;
}

/**
 * Builds a deterministic 300x200 "illustrated asset sheet" that exercises
 * every stage of the extractor:
 *
 * - slate outer margin (4 px) for the outer background detector
 * - slate decorative frame and a vertical panel divider (grid lines)
 * - bright title bar (text band) and a thin bright rule
 * - tiny dark fragment (small) and a frame ornament (frame)
 * - two solid sprites (blue, red)
 * - a dark ring with an enclosed 14x14 background pocket (pocket)
 * - a purple block plus a detached orange satellite (satellite grouping)
 */
export function makeAssetSheet(): RgbaImage {
  const image = makeImage(300, 200, BG);

  // outer margin for the outer background detector
  fillRect(image, 0, 0, 300, 4, OUTER);
  fillRect(image, 0, 196, 300, 4, OUTER);
  fillRect(image, 0, 0, 4, 200, OUTER);
  fillRect(image, 296, 0, 4, 200, OUTER);

  // decorative frame (2 px slate lines)
  fillRect(image, 14, 8, 272, 2, OUTER);
  fillRect(image, 14, 190, 272, 2, OUTER);
  fillRect(image, 14, 8, 2, 184, OUTER);
  fillRect(image, 284, 8, 2, 184, OUTER);

  // vertical panel divider
  fillRect(image, 148, 12, 2, 176, OUTER);

  // bright title word -> text band, and a thin bright rule
  fillRect(image, 40, 24, 80, 8, WHITE);
  fillRect(image, 40, 44, 20, 3, WHITE);

  // tiny fragment -> small, and an ornament near the bottom frame -> frame
  fillRect(image, 44, 160, 5, 5, INK);
  fillRect(image, 60, 174, 10, 10, INK);

  // sprite A (top-left blue block) and sprite B (top-right red block)
  fillRect(image, 40, 58, 40, 32, BLUE);
  fillRect(image, 170, 56, 48, 36, RED);

  // sprite C: ring with an enclosed 14x14 background pocket (196 px)
  fillRect(image, 52, 104, 22, 22, INK);
  fillRect(image, 56, 108, 14, 14, BG);

  // sprite D: purple block plus a detached orange satellite fragment
  fillRect(image, 168, 108, 40, 40, PURPLE);
  fillRect(image, 210, 110, 10, 10, ORANGE);

  return image;
}

/** Default-pipeline statistics for `makeAssetSheet()`. */
export const EXPECTED_SHEET_STATS: ExtractStats = {
  backgroundPixels: 53983,
  linePixels: 2160,
  rawComponents: 9,
  keptComponents: 5,
  droppedComponents: 4,
  droppedByReason: { textBand: 1, rule: 1, small: 1, frame: 1, edge: 0 },
  pocketCount: 1,
  pocketPixels: 196,
  objectCount: 4,
  multiPartObjects: 1,
  verticalLineBands: [
    { start: 14, end: 15 },
    { start: 148, end: 149 },
    { start: 284, end: 285 },
  ],
  horizontalLineBands: [
    { start: 8, end: 9 },
    { start: 190, end: 191 },
  ],
  textBands: [{ x: 12, y: 16, width: 136, height: 24 }],
  backdropPixels: 0,
};

/**
 * Builds a deterministic 320x200 full game scene fixture:
 *
 * - smooth sky and ground gradients (absorbed by the scene background flood)
 * - a large foreground landscape component covering 36% of the frame, so
 *   `scene: "auto"` switches to scene mode
 * - two dense-outline buildings inside the landscape (scene objects)
 * - a detached bright cloud island kept whole, plus a tiny sky speck dropped
 *   as backdrop
 */
export function makeScene(): RgbaImage {
  const width = 320;
  const height = 200;
  const image = makeImage(width, height);
  for (let y = 0; y < height; y += 1) {
    let color: RGBA;
    if (y < 120) {
      const t = y / 119;
      color = [Math.round(100 + 50 * t), Math.round(180 + 25 * t), 250, 255];
    } else {
      const t = (y - 120) / 79;
      color = [Math.round(70 - 30 * t), Math.round(110 - 40 * t), Math.round(60 - 20 * t), 255];
    }
    fillRect(image, 0, y, width, 1, color);
  }

  // Landscape backdrop component (240x96 = 23040 px = 36% of the frame).
  fillRect(image, 16, 96, 240, 96, [125, 95, 70, 255]);

  // Detached cloud island (36x14 = 504 px) and a tiny dropped speck.
  fillRect(image, 236, 18, 36, 14, [244, 248, 252, 255]);
  fillRect(image, 90, 18, 10, 10, [50, 60, 70, 255]);

  const CHALK: RGBA = [35, 28, 22, 255];
  const drawBuilding = (
    x: number,
    y: number,
    w: number,
    h: number,
    wall: RGBA,
  ): void => {
    fillRect(image, x, y, w, h, wall);
    fillRect(image, x, y, w, 2, CHALK);
    fillRect(image, x, y + h - 2, w, 2, CHALK);
    fillRect(image, x, y, 2, h, CHALK);
    fillRect(image, x + w - 2, y, 2, h, CHALK);
    for (let gx = x + 5; gx < x + w - 3; gx += 7) {
      fillRect(image, gx, y + 2, 2, h - 4, CHALK);
    }
    for (let gy = y + 5; gy < y + h - 3; gy += 7) {
      fillRect(image, x + 2, gy, w - 4, 2, CHALK);
    }
  };
  drawBuilding(36, 112, 60, 55, [205, 150, 90, 255]);
  drawBuilding(150, 120, 60, 50, [150, 170, 200, 255]);

  return image;
}

export function makeTempDir(prefix = 'sprite-lift-test-'): string {
  return mkdtempSync(path.join(tmpdir(), prefix));
}

export function removeTempDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
}

export function ensureDir(dir: string): string {
  mkdirSync(dir, { recursive: true });
  return dir;
}
