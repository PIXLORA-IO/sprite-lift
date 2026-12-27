import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EXTRACT_OPTIONS,
  SCENE_AUTO_TRIGGER_SHARE,
  boxBlurMask,
  closeEllipse7x7,
  closeMaskSquare,
  extractScene,
  extractSprites,
  fillHoles,
  floodBackground,
  gaussianBlur,
  isSceneDominant,
} from '../src/index';
import {
  BLUE,
  RED,
  countOpaque,
  fillRect,
  getPixel,
  makeAssetSheet,
  makeImage,
  makeScene,
  setPixel,
} from './helpers';
import type { RGBA } from './helpers';

const CLEAR: RGBA = [0, 0, 0, 0];
const MAGENTA = [255, 0, 255, 255];
const AMBER = [255, 220, 0, 255];
const CLOUD = [244, 248, 252, 255];
const CHALK = [35, 28, 22, 255];
const WALL_A = [205, 150, 90, 255];

function summary(result: ReturnType<typeof extractSprites>) {
  return result.sprites.map((sprite) => ({
    index: sprite.index,
    name: sprite.name,
    x: sprite.x,
    y: sprite.y,
    width: sprite.width,
    height: sprite.height,
    paddedWidth: sprite.image.width,
    paddedHeight: sprite.image.height,
    area: sprite.area,
    parts: sprite.parts,
  }));
}

function maskSum(mask: Uint8Array): number {
  return Array.from(mask).reduce((sum, value) => sum + value, 0);
}

describe('scene mode extraction', () => {
  it('auto-detects a full scene and cuts scene objects plus islands', () => {
    const scene = makeScene();
    const before = Uint8ClampedArray.from(scene.data);
    const result = extractSprites(scene);

    // The input image is never mutated.
    expect(Array.from(scene.data)).toEqual(Array.from(before));

    expect(result.info.width).toBe(320);
    expect(result.info.height).toBe(200);
    expect(result.info.mode).toBe('scene');
    expect(result.info.options).toEqual(DEFAULT_EXTRACT_OPTIONS);
    expect(result.info.background).toEqual({
      inner: { r: 116, g: 188, b: 250 },
      outer: { r: 100, g: 180, b: 250 },
      explicit: false,
    });
    expect(result.info.stats).toEqual({
      backgroundPixels: 40356,
      linePixels: 0,
      rawComponents: 3,
      keptComponents: 2,
      droppedComponents: 1,
      droppedByReason: { textBand: 0, rule: 0, small: 1, frame: 0, edge: 0 },
      pocketCount: 0,
      pocketPixels: 0,
      objectCount: 3,
      multiPartObjects: 0,
      verticalLineBands: [],
      horizontalLineBands: [],
      textBands: [],
      backdropPixels: 10783,
    });

    expect(summary(result)).toEqual([
      {
        index: 1,
        name: 'sprite-001',
        x: 236,
        y: 18,
        width: 36,
        height: 14,
        paddedWidth: 40,
        paddedHeight: 18,
        area: 504,
        parts: 1,
      },
      {
        index: 2,
        name: 'sprite-002',
        x: 21,
        y: 97,
        width: 90,
        height: 84,
        paddedWidth: 94,
        paddedHeight: 88,
        area: 6468,
        parts: 1,
      },
      {
        index: 3,
        name: 'sprite-003',
        x: 136,
        y: 105,
        width: 89,
        height: 79,
        paddedWidth: 93,
        paddedHeight: 83,
        area: 5889,
        parts: 1,
      },
    ]);

    // Detached cloud island is kept whole with transparent padding.
    const cloud = result.sprites[0]!;
    expect(getPixel(cloud.image, 0, 0)).toEqual(CLEAR);
    expect(getPixel(cloud.image, 2, 2)).toEqual(CLOUD);
    expect(getPixel(cloud.image, 37, 15)).toEqual(CLOUD);
    expect(getPixel(cloud.image, 38, 16)).toEqual(CLEAR);
    expect(countOpaque(cloud.image)).toBe(504);

    // Scene object cutout keeps source pixels translated into padded bbox coordinates.
    const first = result.sprites[1]!;
    expect(getPixel(first.image, 36 - 21 + 2, 112 - 97 + 2)).toEqual(CHALK);
    expect(getPixel(first.image, 39 - 21 + 2, 115 - 97 + 2)).toEqual(WALL_A);

    // QA overlay: background magenta, kept pixels untouched, backdrop amber.
    expect(getPixel(result.overlay, 0, 0)).toEqual(MAGENTA);
    expect(getPixel(result.overlay, 10, 10)).toEqual(MAGENTA);
    expect(getPixel(result.overlay, 300, 195)).toEqual(MAGENTA);
    expect(getPixel(result.overlay, 240, 20)).toEqual(CLOUD);
    expect(getPixel(result.overlay, 95, 22)).toEqual(AMBER);
    expect(getPixel(result.overlay, 130, 190)).toEqual(AMBER);
    expect(getPixel(result.overlay, 36, 112)).toEqual(CHALK);
    expect(getPixel(result.overlay, 39, 115)).toEqual(WALL_A);
  });

  it('stays on the flat-sheet pipeline when scene mode is off', () => {
    const result = extractSprites(makeScene(), { scene: 'off' });
    expect(result.info.mode).toBe('sheet');
    expect(result.info.options.scene).toBe('off');
    expect(result.info.stats.objectCount).toBe(4);
    expect(result.info.stats.backdropPixels).toBe(0);
  });

  it('forces scene mode on any image and supports an explicit background', () => {
    const forced = extractSprites(makeAssetSheet(), { scene: 'force' });
    expect(forced.info.mode).toBe('scene');
    expect(forced.info.options.scene).toBe('force');
    expect(forced.info.stats.linePixels).toBe(0);
    expect(forced.info.stats.objectCount).toBe(1);

    const explicit = extractSprites(makeScene(), {
      scene: 'force',
      background: '#64b4fa',
    });
    expect(explicit.info.mode).toBe('scene');
    expect(explicit.info.background).toEqual({
      inner: { r: 100, g: 180, b: 250 },
      outer: { r: 100, g: 180, b: 250 },
      explicit: true,
    });
    expect(
      summary(explicit).map((sprite) => [sprite.x, sprite.y, sprite.width, sprite.height]),
    ).toEqual([
      [236, 18, 36, 14],
      [21, 97, 90, 84],
      [136, 105, 89, 79],
    ]);
    expect(explicit.info.stats.backdropPixels).toBe(19103);
  });

  it('validates the scene option and reports dominance shares', () => {
    expect(() => extractSprites(makeScene(), { scene: 'bogus' as never })).toThrow(
      RangeError,
    );
    const stats = [
      { label: 0, x: 0, y: 0, width: 0, height: 0, area: 0 },
      { label: 1, x: 0, y: 0, width: 10, height: 10, area: 300 },
      { label: 2, x: 0, y: 0, width: 2, height: 2, area: 4 },
    ];
    expect(SCENE_AUTO_TRIGGER_SHARE).toBe(0.3);
    expect(isSceneDominant(stats, 1000)).toBe(true);
    expect(isSceneDominant(stats, 1001)).toBe(false);
    expect(isSceneDominant(stats, 1000, 0.5)).toBe(false);
    expect(isSceneDominant(stats, 0)).toBe(false);
  });

  it('floods transparent pixels as background without crossing into opaque color', () => {
    const canvas = makeImage(6, 6);
    fillRect(canvas, 1, 1, 4, 4, BLUE);
    setPixel(canvas, 3, 3, CLEAR);
    const mask = floodBackground(canvas, 50);
    expect(maskSum(mask)).toBe(21);
    expect(mask[0]).toBe(1); // transparent corner
    expect(mask[1 * 6 + 1]).toBe(0); // opaque blue border of the block
    expect(mask[3 * 6 + 3]).toBe(1); // enclosed transparent hole
    expect(mask[2 * 6 + 2]).toBe(0); // opaque blue inside the block

    // Transparent border pixels seed even when the seed mask rejects them.
    const topRow = makeImage(4, 4, BLUE);
    fillRect(topRow, 0, 0, 4, 1, CLEAR);
    const seeded = floodBackground(topRow, 1000, new Uint8Array(16));
    expect(maskSum(seeded)).toBe(4);
    expect(seeded[0]).toBe(1);
    expect(seeded[4]).toBe(0);

    expect(() => floodBackground(null as never, 10)).toThrow(TypeError);
    expect(() => floodBackground(canvas, -1)).toThrow(RangeError);
    expect(() => floodBackground(canvas, Number.NaN)).toThrow(RangeError);
    expect(() => floodBackground(canvas, 10, [0] as never)).toThrow(TypeError);
    expect(() => floodBackground(canvas, 10, new Uint8Array(5))).toThrow(RangeError);
  });

  it('handles a transparency-backed canvas in both sheet and forced scene mode', () => {
    const canvas = makeImage(80, 60);
    fillRect(canvas, 10, 10, 30, 20, BLUE);
    fillRect(canvas, 45, 20, 20, 20, RED);

    const auto = extractSprites(canvas);
    expect(auto.info.mode).toBe('sheet');
    expect(auto.info.background).toEqual({
      inner: { r: 0, g: 0, b: 0 },
      outer: { r: 0, g: 0, b: 0 },
      explicit: false,
    });
    expect(auto.info.stats.backgroundPixels).toBe(3800);
    expect(auto.info.stats.objectCount).toBe(2);
    expect(auto.sprites.map((sprite) => sprite.area)).toEqual([600, 400]);

    const forced = extractSprites(canvas, { scene: 'force' });
    expect(forced.info.mode).toBe('scene');
    expect(forced.info.background).toEqual({
      inner: { r: 0, g: 0, b: 0 },
      outer: { r: 0, g: 0, b: 0 },
      explicit: false,
    });
    expect(forced.info.stats).toEqual({
      backgroundPixels: 3800,
      linePixels: 0,
      rawComponents: 2,
      keptComponents: 1,
      droppedComponents: 1,
      droppedByReason: { textBand: 0, rule: 0, small: 1, frame: 0, edge: 0 },
      pocketCount: 0,
      pocketPixels: 0,
      objectCount: 1,
      multiPartObjects: 0,
      verticalLineBands: [],
      horizontalLineBands: [],
      textBands: [],
      backdropPixels: 600,
    });
    expect(summary(forced)).toEqual([
      {
        index: 1,
        name: 'sprite-001',
        x: 45,
        y: 20,
        width: 20,
        height: 20,
        paddedWidth: 24,
        paddedHeight: 24,
        area: 400,
        parts: 1,
      },
    ]);
    expect(getPixel(forced.overlay, 0, 0)).toEqual(MAGENTA);
    expect(getPixel(forced.overlay, 15, 15)).toEqual(AMBER);
    expect(getPixel(forced.overlay, 50, 25)).toEqual(RED);
    expect(countOpaque(forced.sprites[0]!.image)).toBe(400);
  });

  it('validates scene helper inputs', () => {
    const plane = new Float32Array(4);
    expect(() => gaussianBlur([0, 0, 0, 0] as never, 2, 2, 1, 1)).toThrow(TypeError);
    expect(() => gaussianBlur(new Float32Array(3), 2, 2, 1, 1)).toThrow(RangeError);
    expect(() => gaussianBlur(plane, 0, 2, 1, 1)).toThrow(RangeError);
    expect(() => gaussianBlur(plane, 2, 2, 0, 1)).toThrow(/sigma must be greater than 0/);
    expect(() => gaussianBlur(plane, 2, 2, -1, 1)).toThrow(RangeError);
    expect(() => gaussianBlur(plane, 2, 2, 1, -1)).toThrow(RangeError);

    expect(() => closeEllipse7x7([0, 0, 0, 0] as never, 2, 2)).toThrow(TypeError);
    expect(() => closeEllipse7x7(new Float32Array(3), 2, 2)).toThrow(RangeError);

    expect(() => boxBlurMask([0, 0, 0, 0] as never, 2, 2, 3)).toThrow(TypeError);
    expect(() => boxBlurMask(plane, 2, 2, 4)).toThrow(/odd integer/);
    expect(() => boxBlurMask(plane, 2, 2, 0)).toThrow(RangeError);

    expect(() => closeMaskSquare([0, 0, 0, 0] as never, 2, 2, 1)).toThrow(TypeError);
    expect(() => closeMaskSquare(new Uint8Array(3), 2, 2, 1)).toThrow(RangeError);
    expect(() => closeMaskSquare(new Uint8Array(4), 2, 2, -1)).toThrow(RangeError);

    expect(() => fillHoles([0, 0, 0, 0] as never, 2, 2)).toThrow(TypeError);
    expect(() => fillHoles(new Uint8Array(3), 2, 2)).toThrow(RangeError);
    expect(() => fillHoles(new Uint8Array(4), 2, 0)).toThrow(RangeError);
  });

  it('validates extractScene inputs and never mutates the resolved options', () => {
    expect(() => extractScene(null as never, { ...DEFAULT_EXTRACT_OPTIONS })).toThrow(TypeError);
    expect(() => extractScene(makeImage(4, 4, BLUE), null as never)).toThrow(TypeError);
    expect(() =>
      extractScene(makeImage(4, 4, BLUE), { ...DEFAULT_EXTRACT_OPTIONS, padding: -1 }),
    ).toThrow(RangeError);

    const options = { ...DEFAULT_EXTRACT_OPTIONS };
    const result = extractScene(makeImage(4, 4, BLUE), options);
    expect(result.info.mode).toBe('scene');
    expect(result.info.options).toEqual(DEFAULT_EXTRACT_OPTIONS);
    expect(options).toEqual(DEFAULT_EXTRACT_OPTIONS);
  });
});
