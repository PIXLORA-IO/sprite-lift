import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EXTRACT_OPTIONS,
  GROUP_MODES,
  assertRgbaImage,
  cloneImage,
  createImage,
  formatHexColor,
  isHexColor,
  normalizeColor,
  normalizeColorValue,
  parseColorOption,
  parseHexColor,
  resolveExtractOptions,
} from '../src/index';
import { makeImage, setPixel } from './helpers';

describe('shared helpers and options', () => {
  it('parses and formats hex colors', () => {
    expect(parseHexColor('#a9bac2')).toEqual({ r: 169, g: 186, b: 194 });
    expect(parseHexColor('A9BAC2')).toEqual({ r: 169, g: 186, b: 194 });
    expect(parseHexColor('#abc')).toEqual({ r: 170, g: 187, b: 204 });
    expect(parseHexColor('#abcd')).toEqual({ r: 170, g: 187, b: 204 });
    expect(parseHexColor('#11223380')).toEqual({ r: 17, g: 34, b: 51 });
    expect(parseHexColor('  #7c8c9c  ')).toEqual({ r: 124, g: 140, b: 156 });

    expect(formatHexColor({ r: 169, g: 186, b: 194 })).toBe('#a9bac2');
    expect(formatHexColor({ r: -5, g: 300, b: 127.6 })).toBe('#00ff80');
    expect(parseColorOption('#a9bac2')).toEqual({ r: 169, g: 186, b: 194 });

    expect(isHexColor('#abc')).toBe(true);
    expect(isHexColor('a9bac2')).toBe(true);
    expect(isHexColor('#12345')).toBe(false);
    expect(isHexColor('nope')).toBe(false);

    expect(() => parseHexColor('#12')).toThrow(/Invalid hex color/);
    expect(() => parseHexColor('xyz')).toThrow(/Invalid hex color/);
    expect(() => parseHexColor(123 as never)).toThrow(TypeError);
  });

  it('normalizes color values and validates channels', () => {
    expect(normalizeColor({ r: 10.4, g: 20.6, b: 30 })).toEqual({ r: 10, g: 21, b: 30 });
    expect(normalizeColorValue('#abc')).toEqual({ r: 170, g: 187, b: 204 });
    expect(normalizeColorValue({ r: 1, g: 2, b: 3 })).toEqual({ r: 1, g: 2, b: 3 });

    expect(() => normalizeColor(null as never)).toThrow(TypeError);
    expect(() => normalizeColor({ r: Number.NaN, g: 0, b: 0 })).toThrow(TypeError);
    expect(() => normalizeColor({ r: 0, g: 256, b: 0 })).toThrow(RangeError);
    expect(() => normalizeColor({ r: -1, g: 0, b: 0 })).toThrow(RangeError);
  });

  it('creates and validates RGBA images', () => {
    const image = createImage(3, 2);
    expect(image.width).toBe(3);
    expect(image.height).toBe(2);
    expect(image.data.length).toBe(24);
    expect(image.data.every((value) => value === 0)).toBe(true);

    const copy = cloneImage(image);
    setPixel(copy, 1, 1, [1, 2, 3, 4]);
    expect(image.data[(1 * 3 + 1) * 4]).toBe(0);
    expect(copy.data[(1 * 3 + 1) * 4]).toBe(1);

    expect(assertRgbaImage(image)).toBe(image);
    expect(() => assertRgbaImage(null as never)).toThrow(TypeError);
    expect(() => assertRgbaImage({ width: 0, height: 1, data: new Uint8ClampedArray(0) })).toThrow(
      RangeError,
    );
    expect(() =>
      assertRgbaImage({ width: 2, height: 2, data: new Uint8Array(16) as never }),
    ).toThrow(TypeError);
    expect(() =>
      assertRgbaImage({ width: 2, height: 2, data: new Uint8ClampedArray(4) }),
    ).toThrow(RangeError);
  });

  it('resolves default and custom extraction options', () => {
    expect(GROUP_MODES).toEqual(['satellite', 'bbox', 'gap', 'none']);
    expect(Object.isFrozen(DEFAULT_EXTRACT_OPTIONS)).toBe(true);
    expect(resolveExtractOptions()).toEqual(DEFAULT_EXTRACT_OPTIONS);

    const resolved = resolveExtractOptions({
      background: '#a9bac2',
      innerTolerance: 10,
      outerTolerance: 12,
      minArea: 40,
      group: 'gap',
      groupGap: 3,
      padding: 0,
      removeLines: false,
      removeText: false,
      removePockets: false,
      namePrefix: '  hero_1 ',
    });
    expect(resolved.background).toEqual({ r: 169, g: 186, b: 194 });
    expect(resolved.innerTolerance).toBe(10);
    expect(resolved.outerTolerance).toBe(12);
    expect(resolved.minArea).toBe(40);
    expect(resolved.group).toBe('gap');
    expect(resolved.groupGap).toBe(3);
    expect(resolved.padding).toBe(0);
    expect(resolved.removeLines).toBe(false);
    expect(resolved.removeText).toBe(false);
    expect(resolved.removePockets).toBe(false);
    expect(resolved.namePrefix).toBe('hero_1');

    expect(resolveExtractOptions({ background: { r: 1, g: 2, b: 3 } }).background).toEqual({
      r: 1,
      g: 2,
      b: 3,
    });
  });

  it('rejects invalid extraction options', () => {
    expect(() => resolveExtractOptions(null as never)).toThrow(TypeError);
    expect(() => resolveExtractOptions({ group: 'bogus' as never })).toThrow(RangeError);
    expect(() => resolveExtractOptions({ namePrefix: 'bad prefix' })).toThrow(RangeError);
    expect(() => resolveExtractOptions({ namePrefix: '' })).toThrow(RangeError);
    expect(() => resolveExtractOptions({ innerTolerance: -1 })).toThrow(RangeError);
    expect(() => resolveExtractOptions({ innerTolerance: Number.NaN })).toThrow(RangeError);
    expect(() => resolveExtractOptions({ minArea: 1.5 })).toThrow(RangeError);
    expect(() => resolveExtractOptions({ padding: -1 })).toThrow(RangeError);
    expect(() => resolveExtractOptions({ lineBandFraction: 2 })).toThrow(RangeError);
    expect(() => resolveExtractOptions({ removeLines: 'yes' as never })).toThrow(TypeError);
    expect(() => resolveExtractOptions({ minArea: '80' as never })).toThrow(RangeError);
    expect(() => resolveExtractOptions({ background: 'nope' })).toThrow(/Invalid hex color/);
  });

  it('does not leak default background objects into results', () => {
    const resolved = resolveExtractOptions({ background: { r: 10, g: 20, b: 30 } });
    resolved.background!.r = 99;
    expect(resolveExtractOptions().background).toBeNull();
    expect(DEFAULT_EXTRACT_OPTIONS.background).toBeNull();
    expect(makeImage(1, 1).width).toBe(1);
  });
});
