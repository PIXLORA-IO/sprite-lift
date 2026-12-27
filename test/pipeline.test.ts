import { describe, expect, it } from 'vitest';
import { DEFAULT_EXTRACT_OPTIONS, extractSprites } from '../src/index';
import type { RgbaImage } from '../src/index';
import {
  BG,
  BLUE,
  EXPECTED_SHEET_STATS,
  INK,
  ORANGE,
  PURPLE,
  RED,
  countOpaque,
  fillRect,
  getPixel,
  makeAssetSheet,
  makeImage,
} from './helpers';
import type { RGBA } from './helpers';

const CLEAR: RGBA = [0, 0, 0, 0];
const MAGENTA = [255, 0, 255, 255];
const AMBER = [255, 220, 0, 255];
const CYAN = [0, 200, 255, 255];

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

describe('extractSprites pipeline', () => {
  it('lifts every sprite stage from an illustrated asset sheet', () => {
    const sheet = makeAssetSheet();
    const before = Uint8ClampedArray.from(sheet.data);
    const result = extractSprites(sheet);

    // The input image is never mutated.
    expect(Array.from(sheet.data)).toEqual(Array.from(before));

    expect(result.info.width).toBe(300);
    expect(result.info.height).toBe(200);
    expect(result.info.background).toEqual({
      inner: { r: 169, g: 186, b: 194 },
      outer: { r: 124, g: 140, b: 156 },
      explicit: false,
    });
    expect(result.info.options).toEqual(DEFAULT_EXTRACT_OPTIONS);
    expect(result.info.stats).toEqual(EXPECTED_SHEET_STATS);

    expect(summary(result)).toEqual([
      {
        index: 1,
        name: 'sprite-001',
        x: 40,
        y: 58,
        width: 40,
        height: 32,
        paddedWidth: 44,
        paddedHeight: 36,
        area: 1280,
        parts: 1,
      },
      {
        index: 2,
        name: 'sprite-002',
        x: 170,
        y: 56,
        width: 48,
        height: 36,
        paddedWidth: 52,
        paddedHeight: 40,
        area: 1728,
        parts: 1,
      },
      {
        index: 3,
        name: 'sprite-003',
        x: 52,
        y: 104,
        width: 22,
        height: 22,
        paddedWidth: 26,
        paddedHeight: 26,
        area: 288,
        parts: 1,
      },
      {
        index: 4,
        name: 'sprite-004',
        x: 168,
        y: 108,
        width: 52,
        height: 40,
        paddedWidth: 56,
        paddedHeight: 44,
        area: 1700,
        parts: 2,
      },
    ]);

    const [first, , ring, grouped] = result.sprites;
    expect(first).toBeDefined();
    expect(ring).toBeDefined();
    expect(grouped).toBeDefined();

    // Solid sprite cutout: 2 px transparent padding, opaque source pixels.
    expect(getPixel(first!.image, 0, 0)).toEqual(CLEAR);
    expect(getPixel(first!.image, 2, 2)).toEqual(BLUE);
    expect(getPixel(first!.image, 41, 33)).toEqual(BLUE);
    expect(getPixel(first!.image, 42, 34)).toEqual(CLEAR);
    expect(countOpaque(first!.image)).toBe(1280);

    // Ring cutout: the 14x14 background pocket is transparent.
    expect(getPixel(ring!.image, 2, 2)).toEqual(INK);
    expect(getPixel(ring!.image, 5, 5)).toEqual(INK);
    expect(getPixel(ring!.image, 6, 6)).toEqual(CLEAR);
    expect(getPixel(ring!.image, 12, 12)).toEqual(CLEAR);
    expect(getPixel(ring!.image, 19, 19)).toEqual(CLEAR);
    expect(getPixel(ring!.image, 20, 20)).toEqual(INK);
    expect(getPixel(ring!.image, 25, 25)).toEqual(CLEAR);
    expect(countOpaque(ring!.image)).toBe(288);

    // Grouped sprite: purple body plus detached orange satellite, gap stays clear.
    expect(getPixel(grouped!.image, 0, 0)).toEqual(CLEAR);
    expect(getPixel(grouped!.image, 2, 2)).toEqual(PURPLE);
    expect(getPixel(grouped!.image, 42, 6)).toEqual(CLEAR);
    expect(getPixel(grouped!.image, 44, 4)).toEqual(ORANGE);
    expect(getPixel(grouped!.image, 55, 43)).toEqual(CLEAR);
    expect(countOpaque(grouped!.image)).toBe(1700);

    // QA overlay: magenta background/lines, amber dropped chrome, cyan pocket.
    const overlay = result.overlay;
    expect(overlay.width).toBe(300);
    expect(overlay.height).toBe(200);
    expect(getPixel(overlay, 0, 0)).toEqual(MAGENTA); // outer margin background
    expect(getPixel(overlay, 100, 100)).toEqual(MAGENTA); // inner background
    expect(getPixel(overlay, 14, 8)).toEqual(MAGENTA); // decorative frame line
    expect(getPixel(overlay, 148, 20)).toEqual(MAGENTA); // panel divider
    expect(getPixel(overlay, 50, 26)).toEqual(AMBER); // title bar (text band)
    expect(getPixel(overlay, 45, 45)).toEqual(AMBER); // thin rule
    expect(getPixel(overlay, 46, 162)).toEqual(AMBER); // tiny fragment
    expect(getPixel(overlay, 65, 178)).toEqual(AMBER); // frame ornament
    expect(getPixel(overlay, 42, 60)).toEqual(BLUE); // kept sprite A
    expect(getPixel(overlay, 172, 60)).toEqual([178, 64, 74, 255]); // kept sprite B
    expect(getPixel(overlay, 52, 104)).toEqual(INK); // kept ring border
    expect(getPixel(overlay, 60, 112)).toEqual(CYAN); // removed pocket
    expect(getPixel(overlay, 170, 110)).toEqual(PURPLE); // kept sprite D
    expect(getPixel(overlay, 212, 112)).toEqual(ORANGE); // kept satellite
    for (const [x, y] of [
      [0, 0],
      [50, 26],
      [60, 112],
      [42, 60],
    ] as const) {
      expect(getPixel(overlay, x, y)[3]).toBe(255);
    }
  });

  it('splits satellites and drops padding with group none, padding 0, and a custom prefix', () => {
    const result = extractSprites(makeAssetSheet(), {
      group: 'none',
      padding: 0,
      namePrefix: 'prop',
    });

    expect(result.info.options.group).toBe('none');
    expect(result.info.options.padding).toBe(0);
    expect(result.info.options.namePrefix).toBe('prop');
    expect(result.info.stats.keptComponents).toBe(5);
    expect(result.info.stats.objectCount).toBe(5);
    expect(result.info.stats.multiPartObjects).toBe(0);
    expect(result.info.stats.pocketCount).toBe(1);

    expect(summary(result)).toEqual([
      {
        index: 1,
        name: 'prop-001',
        x: 40,
        y: 58,
        width: 40,
        height: 32,
        paddedWidth: 40,
        paddedHeight: 32,
        area: 1280,
        parts: 1,
      },
      {
        index: 2,
        name: 'prop-002',
        x: 170,
        y: 56,
        width: 48,
        height: 36,
        paddedWidth: 48,
        paddedHeight: 36,
        area: 1728,
        parts: 1,
      },
      {
        index: 3,
        name: 'prop-003',
        x: 52,
        y: 104,
        width: 22,
        height: 22,
        paddedWidth: 22,
        paddedHeight: 22,
        area: 288,
        parts: 1,
      },
      {
        index: 4,
        name: 'prop-004',
        x: 210,
        y: 110,
        width: 10,
        height: 10,
        paddedWidth: 10,
        paddedHeight: 10,
        area: 100,
        parts: 1,
      },
      {
        index: 5,
        name: 'prop-005',
        x: 168,
        y: 108,
        width: 40,
        height: 40,
        paddedWidth: 40,
        paddedHeight: 40,
        area: 1600,
        parts: 1,
      },
    ]);

    // Without padding the cutout starts on the first opaque pixel.
    expect(getPixel(result.sprites[0]!.image, 0, 0)).toEqual(BLUE);
    expect(getPixel(result.sprites[3]!.image, 5, 5)).toEqual(ORANGE);
    expect(getPixel(result.sprites[4]!.image, 0, 0)).toEqual(PURPLE);
    expect(getPixel(result.sprites[2]!.image, 9, 9)).toEqual(CLEAR); // pocket center
  });

  it('keeps enclosed pockets when removePockets is false', () => {
    const result = extractSprites(makeAssetSheet(), { removePockets: false });
    expect(result.info.options.removePockets).toBe(false);
    expect(result.info.stats.pocketCount).toBe(0);
    expect(result.info.stats.pocketPixels).toBe(0);
    expect(result.info.stats.objectCount).toBe(4);

    const ring = result.sprites[2]!;
    expect(ring).toMatchObject({ width: 22, height: 22, area: 484, parts: 1 });
    expect(countOpaque(ring.image)).toBe(484);
    // Pocket pixels remain opaque background color.
    expect(getPixel(ring.image, 12, 12)).toEqual(BG);
    expect(getPixel(result.overlay, 60, 112)).toEqual(BG);
  });

  it('drops title components as frame chrome when removeText is false', () => {
    const result = extractSprites(makeAssetSheet(), { removeText: false });
    expect(result.info.options.removeText).toBe(false);
    expect(result.info.stats.textBands).toEqual([]);
    expect(result.info.stats.droppedByReason).toEqual({
      textBand: 0,
      rule: 1,
      small: 1,
      frame: 2,
      edge: 0,
    });
    expect(result.info.stats.keptComponents).toBe(5);
    expect(result.info.stats.objectCount).toBe(4);
    expect(getPixel(result.overlay, 50, 26)).toEqual(AMBER);
  });

  it('keeps the frame and separators as foreground when removeLines is false', () => {
    const result = extractSprites(makeAssetSheet(), { removeLines: false });
    const { stats } = result.info;
    expect(result.info.options.removeLines).toBe(false);
    expect(stats.backgroundPixels).toBe(51823);
    expect(stats.linePixels).toBe(0);
    expect(stats.rawComponents).toBe(11);
    expect(stats.keptComponents).toBe(5);
    expect(stats.droppedByReason).toEqual({
      textBand: 1,
      rule: 1,
      small: 1,
      frame: 3,
      edge: 0,
    });
    expect(stats.objectCount).toBe(4);
    expect(stats.verticalLineBands).toEqual(EXPECTED_SHEET_STATS.verticalLineBands);
    expect(stats.horizontalLineBands).toEqual(EXPECTED_SHEET_STATS.horizontalLineBands);
    expect(stats.textBands).toEqual(EXPECTED_SHEET_STATS.textBands);
    expect(summary(result).map((sprite) => [sprite.x, sprite.y, sprite.width, sprite.height])).toEqual(
      [
        [40, 58, 40, 32],
        [170, 56, 48, 36],
        [52, 104, 22, 22],
        [168, 108, 52, 40],
      ],
    );
    // Frame lines and divider become dropped chrome (amber); outer margin stays background.
    expect(getPixel(result.overlay, 0, 0)).toEqual(MAGENTA);
    expect(getPixel(result.overlay, 14, 20)).toEqual(AMBER);
    expect(getPixel(result.overlay, 148, 20)).toEqual(AMBER);
  });

  it('treats a flat sheet as one background when the color is explicit', () => {
    const result = extractSprites(makeAssetSheet(), { background: '#A9BAC2' });
    expect(result.info.background).toEqual({
      inner: { r: 169, g: 186, b: 194 },
      outer: { r: 169, g: 186, b: 194 },
      explicit: true,
    });
    expect(result.info.options.background).toEqual({ r: 169, g: 186, b: 194 });

    const { stats } = result.info;
    expect(stats.backgroundPixels).toBe(54179);
    expect(stats.linePixels).toBe(6096);
    expect(stats.rawComponents).toBe(9);
    expect(stats.keptComponents).toBe(5);
    expect(stats.droppedByReason).toEqual({
      textBand: 1,
      rule: 1,
      small: 1,
      frame: 1,
      edge: 0,
    });
    expect(stats.pocketCount).toBe(0);
    expect(stats.pocketPixels).toBe(0);
    expect(stats.objectCount).toBe(4);
    expect(stats.multiPartObjects).toBe(1);
    expect(summary(result).map((sprite) => [sprite.x, sprite.y, sprite.width, sprite.height, sprite.area])).toEqual(
      [
        [40, 58, 40, 32, 1280],
        [170, 56, 48, 36, 1728],
        [52, 104, 22, 22, 288],
        [168, 108, 52, 40, 1700],
      ],
    );
    // The pocket is classified as background directly, so it is magenta and clear.
    expect(getPixel(result.overlay, 60, 112)).toEqual(MAGENTA);
    expect(getPixel(result.sprites[2]!.image, 12, 12)).toEqual(CLEAR);
  });

  it('accepts an RGB background object', () => {
    const result = extractSprites(makeAssetSheet(), {
      background: { r: 169, g: 186, b: 194 },
    });
    expect(result.info.background.explicit).toBe(true);
    expect(result.info.stats.linePixels).toBe(6096);
    expect(result.info.stats.objectCount).toBe(4);
  });

  it('returns no sprites for a blank sheet', () => {
    const blank: RgbaImage = makeImage(60, 40, BG);
    const result = extractSprites(blank);

    expect(result.sprites).toEqual([]);
    expect(result.info.background).toEqual({
      inner: { r: 169, g: 186, b: 194 },
      outer: { r: 172, g: 188, b: 196 },
      explicit: false,
    });
    expect(result.info.stats).toEqual({
      backgroundPixels: 2400,
      linePixels: 0,
      rawComponents: 0,
      keptComponents: 0,
      droppedComponents: 0,
      droppedByReason: { textBand: 0, rule: 0, small: 0, frame: 0, edge: 0 },
      pocketCount: 0,
      pocketPixels: 0,
      objectCount: 0,
      multiPartObjects: 0,
      verticalLineBands: [],
      horizontalLineBands: [],
      textBands: [],
      backdropPixels: 0,
    });
    expect(result.overlay.width).toBe(60);
    expect(result.overlay.height).toBe(40);
    expect(getPixel(result.overlay, 0, 0)).toEqual(MAGENTA);
    expect(getPixel(result.overlay, 30, 20)).toEqual(MAGENTA);
  });

  it('treats a transparent border ring as background on an illustrated sheet', () => {
    const sheet = makeAssetSheet();
    fillRect(sheet, 0, 0, 300, 4, CLEAR);
    fillRect(sheet, 0, 196, 300, 4, CLEAR);
    fillRect(sheet, 0, 0, 4, 200, CLEAR);
    fillRect(sheet, 296, 0, 4, 200, CLEAR);

    const result = extractSprites(sheet);
    expect(result.info.mode).toBe('sheet');
    expect(result.info.background).toEqual({
      inner: { r: 169, g: 186, b: 194 },
      outer: { r: 169, g: 186, b: 194 },
      explicit: false,
    });
    expect(result.info.stats).toEqual(EXPECTED_SHEET_STATS);
    expect(summary(result).map((sprite) => [sprite.x, sprite.y, sprite.width, sprite.height])).toEqual(
      [
        [40, 58, 40, 32],
        [170, 56, 48, 36],
        [52, 104, 22, 22],
        [168, 108, 52, 40],
      ],
    );
    expect(getPixel(result.overlay, 0, 0)).toEqual(MAGENTA);
    expect(getPixel(result.overlay, 14, 8)).toEqual(MAGENTA);
    expect(getPixel(result.sprites[2]!.image, 12, 12)).toEqual(CLEAR);
    expect(countOpaque(result.sprites[0]!.image)).toBe(1280);
  });

  it('extracts sprites from a transparency-backed sheet without touching opaque pixels', () => {
    const sheet = makeImage(120, 80);
    fillRect(sheet, 10, 10, 30, 20, BLUE);
    fillRect(sheet, 60, 15, 20, 20, RED);
    fillRect(sheet, 80, 50, 10, 10, INK);

    const result = extractSprites(sheet);
    expect(result.info.mode).toBe('sheet');
    expect(result.info.background).toEqual({
      inner: { r: 0, g: 0, b: 0 },
      outer: { r: 0, g: 0, b: 0 },
      explicit: false,
    });
    expect(result.info.stats).toEqual({
      backgroundPixels: 8500,
      linePixels: 0,
      rawComponents: 3,
      keptComponents: 3,
      droppedComponents: 0,
      droppedByReason: { textBand: 0, rule: 0, small: 0, frame: 0, edge: 0 },
      pocketCount: 0,
      pocketPixels: 0,
      objectCount: 3,
      multiPartObjects: 0,
      verticalLineBands: [],
      horizontalLineBands: [],
      textBands: [],
      backdropPixels: 0,
    });
    expect(summary(result)).toEqual([
      {
        index: 1,
        name: 'sprite-001',
        x: 10,
        y: 10,
        width: 30,
        height: 20,
        paddedWidth: 34,
        paddedHeight: 24,
        area: 600,
        parts: 1,
      },
      {
        index: 2,
        name: 'sprite-002',
        x: 60,
        y: 15,
        width: 20,
        height: 20,
        paddedWidth: 24,
        paddedHeight: 24,
        area: 400,
        parts: 1,
      },
      {
        index: 3,
        name: 'sprite-003',
        x: 80,
        y: 50,
        width: 10,
        height: 10,
        paddedWidth: 14,
        paddedHeight: 14,
        area: 100,
        parts: 1,
      },
    ]);
    expect(getPixel(result.overlay, 0, 0)).toEqual(MAGENTA);
    expect(getPixel(result.overlay, 10, 10)).toEqual(BLUE);
    const first = result.sprites[0]!.image;
    expect(first.width).toBe(34);
    expect(first.height).toBe(24);
    expect(getPixel(first, 0, 0)).toEqual(CLEAR);
    expect(getPixel(first, 2, 2)).toEqual(BLUE);
    expect(countOpaque(first)).toBe(600);
  });

  it('keeps dark details inside a transparency-backed sprite intact', () => {
    const sheet = makeImage(120, 80);
    const nearBlack: [number, number, number, number] = [2, 2, 2, 255];
    fillRect(sheet, 10, 10, 30, 30, RED);
    fillRect(sheet, 20, 20, 8, 8, nearBlack);

    const result = extractSprites(sheet);
    expect(result.info.mode).toBe('sheet');
    const { stats } = result.info;
    expect(stats.backgroundPixels).toBe(8700);
    expect(stats.rawComponents).toBe(1);
    expect(stats.keptComponents).toBe(1);
    expect(stats.droppedComponents).toBe(0);
    expect(stats.pocketCount).toBe(0);
    expect(stats.pocketPixels).toBe(0);
    expect(stats.objectCount).toBe(1);
    expect(result.sprites).toHaveLength(1);
    expect(result.sprites[0]).toMatchObject({
      x: 10,
      y: 10,
      width: 30,
      height: 30,
      area: 900,
      parts: 1,
    });
    const cutout = result.sprites[0]!.image;
    expect(cutout.width).toBe(34);
    expect(cutout.height).toBe(34);
    // Source (20, 20) maps to cutout (20 - 10 + 2, 20 - 10 + 2).
    expect(getPixel(cutout, 12, 12)).toEqual(nearBlack);
    expect(countOpaque(cutout)).toBe(900);
    expect(getPixel(result.overlay, 22, 22)).toEqual(nearBlack);
  });

  it('validates the image and extraction options', () => {
    const sheet = makeAssetSheet();
    expect(() => extractSprites(null as never)).toThrow(TypeError);
    expect(() => extractSprites(sheet, null as never)).toThrow(TypeError);
    expect(() => extractSprites({ width: 2, height: 2, data: new Uint8ClampedArray(3) } as never)).toThrow();
    expect(() => extractSprites(sheet, { padding: -1 })).toThrow(RangeError);
    expect(() => extractSprites(sheet, { minArea: 1.5 })).toThrow(RangeError);
    expect(() => extractSprites(sheet, { group: 'bogus' as never })).toThrow(RangeError);
    expect(() => extractSprites(sheet, { scene: 'bogus' as never })).toThrow(RangeError);
    expect(() => extractSprites(sheet, { background: 'not-a-color' })).toThrow();
    expect(() => extractSprites(sheet, { namePrefix: 'bad prefix' })).toThrow(RangeError);
  });
});
