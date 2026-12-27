import type {
  DroppedCounts,
  ExtractInfo,
  ExtractOptions,
  ExtractResult,
  ExtractedSprite,
  RgbaImage,
} from '../types';
import { detectBackground, isTransparencyBackedBackground } from './background';
import { computeHsvPlanes } from './color';
import { labelComponents } from './components';
import type { RawComponent } from './filter';
import { computeBrightFractions, dropReasonKey, filterComponents } from './filter';
import type { GroupComponent } from './group';
import { groupComponents } from './group';
import { detectLines } from './lines';
import { resolveExtractOptions } from './options';
import { readingOrder } from './order';
import { findPockets } from './pockets';
import { renderOverlay } from './render';
import { extractScene, isSceneDominant } from './scene';
import { assertRgbaImage, createImage } from './utils';

interface OrderedObject {
  members: number[];
  x: number;
  y: number;
  width: number;
  height: number;
  area: number;
}

/**
 * Lifts every sprite off an illustrated asset sheet, or segments a full game
 * scene into object cutouts when scene mode is active.
 *
 * Pipeline order:
 *   1. Detect the inner background and border margin (or use `background`).
 *   2. Detect and remove grid lines, separators, and the decorative frame.
 *   3. Label the remaining foreground with 8-connectivity.
 *   4. Drop text bands, title banners, rules, tiny fragments, and frame
 *      ornaments.
 *   5. Remove enclosed background-colored pockets from kept sprites.
 *   6. Group satellite fragments and detached parts into single sprites.
 *   7. Order sprites in reading order and cut padded, binary-alpha PNGs.
 *
 * With `scene: "force"` the scene pipeline runs directly. With the default
 * `scene: "auto"`, a foreground component covering at least 30% of the frame
 * switches to the scene pipeline after step 3.
 *
 * The input image is never mutated.
 */
export function extractSprites(image: RgbaImage, options: ExtractOptions = {}): ExtractResult {
  assertRgbaImage(image);
  const { width, height, data } = image;
  const n = width * height;
  const resolved = resolveExtractOptions(options);

  if (resolved.scene === 'force') {
    return extractScene(image, resolved);
  }
  // ---- 1. background ----
  const background = detectBackground(image, {
    background: resolved.background ?? undefined,
    innerTolerance: resolved.innerTolerance,
    outerTolerance: resolved.outerTolerance,
    minBackgroundArea: resolved.minBackgroundArea,
  });

  // ---- 2. grid lines, separators, frame ----
  const lines = detectLines(image, background, {
    lineLength: resolved.lineLength,
    lineBandFraction: resolved.lineBandFraction,
  });

  const bg2 = new Uint8Array(n);
  let backgroundPixels = 0;
  let linePixels = 0;
  for (let i = 0; i < n; i += 1) {
    const isBackground = background.mask[i] !== 0;
    const isLine = resolved.removeLines && lines.mask[i] !== 0;
    if (isBackground) backgroundPixels += 1;
    if (isLine) {
      backgroundPixels += 1;
      linePixels += 1;
    }
    if (isBackground || isLine) bg2[i] = 1;
  }

  // ---- 3. foreground components ----
  const foregroundMask = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    if (bg2[i] === 0) foregroundMask[i] = 1;
  }
  const labeling = labelComponents(foregroundMask, width, height, { connectivity: 8 });

  if (resolved.scene === 'auto' && isSceneDominant(labeling.stats, n)) {
    return extractScene(image, resolved);
  }

  const planes = computeHsvPlanes(image);
  const brightFractions = computeBrightFractions(planes, labeling.labels, labeling.stats);
  const rawComponents: RawComponent[] = [];
  for (let label = 1; label <= labeling.count; label += 1) {
    const stat = labeling.stats[label];
    if (stat === undefined) continue;
    rawComponents.push({ ...stat, bf: brightFractions[label] as number });
  }

  // ---- 4. chrome / text filtering ----
  const filtered = filterComponents(rawComponents, {
    width,
    height,
    removeText: resolved.removeText,
    minArea: resolved.minArea,
    frameVBands: lines.frameVBands,
    frameHBands: lines.frameHBands,
  });
  const drops = filtered.drops;

  // ---- 5. enclosed pockets ----
  // Transparency-backed canvases are skipped: the RGB stored under transparent
  // pixels is not a real background color, so pocket matching against it could
  // punch opaque sprite colors.
  const pocketResult =
    resolved.removePockets && !isTransparencyBackedBackground(image, background.mask)
      ? findPockets(image, labeling.labels, drops, bg2, background.inner, {
          tolerance: resolved.pocketTolerance,
          averageTolerance: resolved.pocketAverageTolerance,
          minArea: resolved.pocketMinArea,
          minSide: resolved.pocketMinSide,
          minFill: resolved.pocketMinFill,
          maxAspect: resolved.pocketMaxAspect,
        })
      : { mask: new Uint8Array(n), count: 0, pixels: 0 };
  const pocketMask = pocketResult.mask;

  const alive = rawComponents.filter(
    (component) => drops[component.label] === null || drops[component.label] === undefined,
  );

  // ---- 6. group components into sprites ----
  const pixelLists: Array<Int32Array | null> = new Array(labeling.count + 1).fill(null);
  const cursors = new Int32Array(labeling.count + 1);
  const isAlive = new Uint8Array(labeling.count + 1);
  for (const component of alive) {
    pixelLists[component.label] = new Int32Array(component.area);
    isAlive[component.label] = 1;
  }
  for (let i = 0; i < n; i += 1) {
    const label = labeling.labels[i] as number;
    if (label === 0 || isAlive[label] === 0) continue;
    const list = pixelLists[label] as Int32Array;
    const cursor = cursors[label] as number;
    list[cursor] = i;
    cursors[label] = cursor + 1;
  }

  const groupInputs: GroupComponent[] = alive.map((component) => ({
    id: component.label,
    x: component.x,
    y: component.y,
    width: component.width,
    height: component.height,
    area: component.area,
    pixels: pixelLists[component.label] as Int32Array,
  }));
  const groups = groupComponents(groupInputs, {
    mode: resolved.group,
    groupGap: resolved.groupGap,
    satelliteRatio: resolved.satelliteRatio,
    satelliteBboxGap: resolved.satelliteBboxGap,
    satellitePixelDistance: resolved.satellitePixelDistance,
    imageWidth: width,
    imageHeight: height,
  });

  const objects: OrderedObject[] = readingOrder(
    groups.map((group) => ({
      members: group.members,
      x: group.x,
      y: group.y,
      width: group.width,
      height: group.height,
      area: group.area,
    })),
  );

  // ---- 7. cut padded, binary-alpha sprites ----
  const count = objects.length;
  const digits = Math.max(3, String(count).length);
  const padding = resolved.padding;
  const sprites: ExtractedSprite[] = [];
  for (let index = 0; index < count; index += 1) {
    const object = objects[index] as OrderedObject;
    const outWidth = object.width + padding * 2;
    const outHeight = object.height + padding * 2;
    const cutout = createImage(outWidth, outHeight);
    const dst = cutout.data;
    let opaque = 0;

    for (const id of object.members) {
      const pixels = pixelLists[id];
      if (pixels === null) {
        throw new Error(`Missing pixels for component ${id}.`);
      }
      for (let k = 0; k < pixels.length; k += 1) {
        const pixel = pixels[k] as number;
        if (pocketMask[pixel] !== 0) continue;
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
        opaque += 1;
      }
    }

    const order = index + 1;
    sprites.push({
      index: order,
      name: `${resolved.namePrefix}-${String(order).padStart(digits, '0')}`,
      x: object.x,
      y: object.y,
      width: object.width,
      height: object.height,
      area: opaque,
      parts: object.members.length,
      image: cutout,
    });
  }

  // ---- stats and overlay ----
  const droppedByReason: DroppedCounts = {
    textBand: 0,
    rule: 0,
    small: 0,
    frame: 0,
    edge: 0,
  };
  for (let label = 1; label < drops.length; label += 1) {
    const reason = drops[label];
    if (reason !== null && reason !== undefined) {
      const key = dropReasonKey(reason);
      droppedByReason[key] += 1;
    }
  }

  const overlay = renderOverlay(image, bg2, labeling.labels, drops, pocketMask);
  const info: ExtractInfo = {
    width,
    height,
    background: {
      inner: { ...background.inner },
      outer: { ...background.outer },
      explicit: background.explicit,
    },
    mode: 'sheet',
    options: resolved,
    stats: {
      backgroundPixels,
      linePixels,
      rawComponents: labeling.count,
      keptComponents: alive.length,
      droppedComponents: labeling.count - alive.length,
      droppedByReason,
      pocketCount: pocketResult.count,
      pocketPixels: pocketResult.pixels,
      objectCount: sprites.length,
      multiPartObjects: sprites.filter((sprite) => sprite.parts > 1).length,
      verticalLineBands: lines.vBands.map((band) => ({ ...band })),
      horizontalLineBands: lines.hBands.map((band) => ({ ...band })),
      textBands: filtered.textBands.map((band) => ({ ...band })),
      backdropPixels: 0,
    },
  };

  return { sprites, info, overlay };
}
