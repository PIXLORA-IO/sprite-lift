import type {
  ContactSheetOptions,
  DropReason,
  ExtractedSprite,
  RGB,
  RgbaImage,
} from '../types';
import {
  assertInteger,
  assertMask,
  assertRgbaImage,
  createImage,
  normalizeColorValue,
} from './utils';

const OVERLAY_BACKGROUND: RGB = { r: 255, g: 0, b: 255 };
const OVERLAY_DROPPED: RGB = { r: 255, g: 220, b: 0 };
const OVERLAY_POCKET: RGB = { r: 0, g: 200, b: 255 };

/** Default square cell size (in pixels) used by `buildContactSheet`. */
export const DEFAULT_CONTACT_CELL_SIZE = 200;
/** Default gutter (in pixels) between contact sheet cells. */
export const DEFAULT_CONTACT_GAP = 8;

/**
 * Builds the opaque QA overlay: removed background, grid lines, and frame
 * pixels become magenta; dropped chrome components become amber; removed
 * pockets become cyan; kept sprites stay untouched.
 */
export function renderOverlay(
  image: RgbaImage,
  bg2: Uint8Array,
  labels: Int32Array,
  drops: Array<DropReason | null>,
  pocketMask: Uint8Array | null,
): RgbaImage {
  assertRgbaImage(image);
  const { width, height, data } = image;
  const n = width * height;
  assertMask(bg2, width, height, 'bg2');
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
  if (pocketMask !== null) assertMask(pocketMask, width, height, 'pocketMask');
  const out = createImage(width, height);
  const dst = out.data;
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    const d = i * 4;
    let color: RGB | null = null;
    if (bg2[i] !== 0) {
      color = OVERLAY_BACKGROUND;
    } else {
      const label = labels[i] as number;
      if (label !== 0 && drops[label] !== null && drops[label] !== undefined) {
        color = OVERLAY_DROPPED;
      } else if (pocketMask !== null && pocketMask[i] !== 0) {
        color = OVERLAY_POCKET;
      }
    }
    if (color === null) {
      dst[d] = data[o] as number;
      dst[d + 1] = data[o + 1] as number;
      dst[d + 2] = data[o + 2] as number;
    } else {
      dst[d] = color.r;
      dst[d + 1] = color.g;
      dst[d + 2] = color.b;
    }
    dst[d + 3] = 255;
  }
  return out;
}

/**
 * Builds the opaque scene-mode QA overlay: flood background pixels become
 * magenta, kept object pixels stay untouched, and every other foreground pixel
 * (dropped backdrop) becomes amber.
 */
export function renderSceneOverlay(
  image: RgbaImage,
  backgroundMask: Uint8Array,
  keepMask: Uint8Array,
): RgbaImage {
  assertRgbaImage(image);
  const { width, height, data } = image;
  const n = width * height;
  assertMask(backgroundMask, width, height, 'backgroundMask');
  assertMask(keepMask, width, height, 'keepMask');
  const out = createImage(width, height);
  const dst = out.data;
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    const d = i * 4;
    let color: RGB;
    if (backgroundMask[i] !== 0) {
      color = OVERLAY_BACKGROUND;
    } else if (keepMask[i] === 0) {
      color = OVERLAY_DROPPED;
    } else {
      dst[d] = data[o] as number;
      dst[d + 1] = data[o + 1] as number;
      dst[d + 2] = data[o + 2] as number;
      dst[d + 3] = 255;
      continue;
    }
    dst[d] = color.r;
    dst[d + 1] = color.g;
    dst[d + 2] = color.b;
    dst[d + 3] = 255;
  }
  return out;
}

function fillRect(image: RgbaImage, x: number, y: number, width: number, height: number, color: RGB): void {
  const { data } = image;
  for (let yy = y; yy < y + height; yy += 1) {
    for (let xx = x; xx < x + width; xx += 1) {
      const o = (yy * image.width + xx) * 4;
      data[o] = color.r;
      data[o + 1] = color.g;
      data[o + 2] = color.b;
      data[o + 3] = 255;
    }
  }
}

function compositePixelOnSheet(
  sheet: RgbaImage,
  destX: number,
  destY: number,
  r: number,
  g: number,
  b: number,
  alpha: number,
): void {
  const o = (destY * sheet.width + destX) * 4;
  const a = alpha / 255;
  const inv = 1 - a;
  sheet.data[o] = Math.round(r * a + (sheet.data[o] as number) * inv);
  sheet.data[o + 1] = Math.round(g * a + (sheet.data[o + 1] as number) * inv);
  sheet.data[o + 2] = Math.round(b * a + (sheet.data[o + 2] as number) * inv);
  sheet.data[o + 3] = 255;
}

function blitNative(
  sheet: RgbaImage,
  sprite: RgbaImage,
  destX: number,
  destY: number,
): void {
  const { data } = sprite;
  for (let y = 0; y < sprite.height; y += 1) {
    for (let x = 0; x < sprite.width; x += 1) {
      const o = (y * sprite.width + x) * 4;
      const alpha = data[o + 3] as number;
      if (alpha === 0) continue;
      compositePixelOnSheet(
        sheet,
        destX + x,
        destY + y,
        data[o] as number,
        data[o + 1] as number,
        data[o + 2] as number,
        alpha,
      );
    }
  }
}

function blitAreaResampled(
  sheet: RgbaImage,
  sprite: RgbaImage,
  destX: number,
  destY: number,
  destWidth: number,
  destHeight: number,
): void {
  const sw = sprite.width;
  const sh = sprite.height;
  const src = sprite.data;
  const scaleX = sw / destWidth;
  const scaleY = sh / destHeight;
  for (let dy = 0; dy < destHeight; dy += 1) {
    const sy0 = dy * scaleY;
    const sy1 = (dy + 1) * scaleY;
    const iy0 = Math.max(0, Math.floor(sy0));
    const iy1 = Math.min(sh, Math.ceil(sy1));
    for (let dx = 0; dx < destWidth; dx += 1) {
      const sx0 = dx * scaleX;
      const sx1 = (dx + 1) * scaleX;
      const ix0 = Math.max(0, Math.floor(sx0));
      const ix1 = Math.min(sw, Math.ceil(sx1));
      let weightSum = 0;
      let alphaWeighted = 0;
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      for (let sy = iy0; sy < iy1; sy += 1) {
        const wy = Math.min(sy1, sy + 1) - Math.max(sy0, sy);
        if (wy <= 0) continue;
        for (let sx = ix0; sx < ix1; sx += 1) {
          const wx = Math.min(sx1, sx + 1) - Math.max(sx0, sx);
          if (wx <= 0) continue;
          const weight = wx * wy;
          const o = (sy * sw + sx) * 4;
          const alpha = (src[o + 3] as number) / 255;
          weightSum += weight;
          const contribution = weight * alpha;
          alphaWeighted += contribution;
          rAcc += (src[o] as number) * contribution;
          gAcc += (src[o + 1] as number) * contribution;
          bAcc += (src[o + 2] as number) * contribution;
        }
      }
      if (weightSum === 0 || alphaWeighted === 0) continue;
      const alpha = alphaWeighted / weightSum;
      compositePixelOnSheet(
        sheet,
        destX + dx,
        destY + dy,
        rAcc / alphaWeighted,
        gAcc / alphaWeighted,
        bAcc / alphaWeighted,
        alpha * 255,
      );
    }
  }
}

/**
 * Composes all extracted sprites into a centered, evenly spaced contact sheet
 * with dark cells. Sprites are shown at native size when they fit, otherwise
 * downscaled with an alpha-aware box filter. The returned image is opaque.
 */
export function buildContactSheet(
  sprites: ReadonlyArray<Pick<ExtractedSprite, 'image'>>,
  options: ContactSheetOptions = {},
): RgbaImage {
  const cellSize = assertInteger(
    options.cellSize ?? DEFAULT_CONTACT_CELL_SIZE,
    'cellSize',
    3,
  );
  const gap = assertInteger(options.gap ?? DEFAULT_CONTACT_GAP, 'gap', 0);
  const background = normalizeColorValue(options.background ?? '#12161d', 'background');
  const cellBackground = normalizeColorValue(
    options.cellBackground ?? '#1c222c',
    'cellBackground',
  );
  if (sprites.length === 0) {
    const empty = createImage(1, 1);
    empty.data[0] = background.r;
    empty.data[1] = background.g;
    empty.data[2] = background.b;
    empty.data[3] = 255;
    return empty;
  }
  const columns = assertInteger(
    options.columns ?? Math.ceil(Math.sqrt(sprites.length)),
    'columns',
    1,
  );
  const rows = Math.ceil(sprites.length / columns);
  const sheetWidth = gap + columns * (cellSize + gap);
  const sheetHeight = gap + rows * (cellSize + gap);
  const sheet = createImage(sheetWidth, sheetHeight);
  fillRect(sheet, 0, 0, sheetWidth, sheetHeight, background);

  const fitPadding = Math.max(4, Math.floor(cellSize * 0.06));
  const fitSize = Math.max(1, cellSize - fitPadding * 2);

  for (let index = 0; index < sprites.length; index += 1) {
    const sprite = (sprites[index] as Pick<ExtractedSprite, 'image'>).image;
    assertRgbaImage(sprite, `sprites[${index}].image`);
    const col = index % columns;
    const row = Math.floor(index / columns);
    const cellX = gap + col * (cellSize + gap);
    const cellY = gap + row * (cellSize + gap);
    fillRect(sheet, cellX, cellY, cellSize, cellSize, cellBackground);

    const scale = Math.min(1, fitSize / sprite.width, fitSize / sprite.height);
    const destWidth = Math.max(1, Math.floor(sprite.width * scale));
    const destHeight = Math.max(1, Math.floor(sprite.height * scale));
    const destX = cellX + Math.floor((cellSize - destWidth) / 2);
    const destY = cellY + Math.floor((cellSize - destHeight) / 2);

    if (destWidth === sprite.width && destHeight === sprite.height) {
      blitNative(sheet, sprite, destX, destY);
    } else {
      blitAreaResampled(sheet, sprite, destX, destY, destWidth, destHeight);
    }
  }

  return sheet;
}
