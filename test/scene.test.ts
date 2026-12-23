import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EXTRACT_OPTIONS,
  SCENE_AUTO_TRIGGER_SHARE,
  extractSprites,
  isSceneDominant,
} from '../src/index';
import {
  countOpaque,
  getPixel,
  makeAssetSheet,
  makeScene,
} from './helpers';

const CLEAR = [0, 0, 0, 0];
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
});
