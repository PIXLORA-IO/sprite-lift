import { describe, expect, it } from 'vitest';
import { detectBackground, detectLines } from '../src/index';
import { BG, OUTER, fillRect, makeImage, type RGBA } from './helpers';

function countOnes(mask: Uint8Array): number {
  let count = 0;
  for (let i = 0; i < mask.length; i += 1) {
    if (mask[i] !== 0) count += 1;
  }
  return count;
}

describe('detectLines', () => {
  it('detects long vertical and horizontal slate lines', () => {
    const width = 120;
    const height = 80;
    const image = makeImage(width, height, BG);
    fillRect(image, 20, 0, 2, 80, OUTER);
    fillRect(image, 0, 40, 120, 2, OUTER);

    const background = detectBackground(image);
    const lines = detectLines(image, background);

    expect(lines.vBands).toEqual([{ start: 20, end: 21 }]);
    expect(lines.hBands).toEqual([{ start: 40, end: 41 }]);
    expect(lines.frameVBands).toEqual([]);
    expect(lines.frameHBands).toEqual([]);
    expect(lines.mask).toHaveLength(width * height);
    // 2 * 80 + 2 * 120 - 2 * 2 overlap = 396.
    expect(countOnes(lines.mask)).toBe(396);
    expect(lines.mask[10 * width + 20]).toBe(1);
    expect(lines.mask[40 * width + 60]).toBe(1);
    expect(lines.mask[10 * width + 10]).toBe(0);
    expect(lines.mask[60 * width + 60]).toBe(0);
  });

  it('classifies bands near the image edges as frame bands', () => {
    const image = makeImage(120, 80, BG);
    fillRect(image, 2, 2, 116, 2, OUTER);
    fillRect(image, 2, 76, 116, 2, OUTER);
    fillRect(image, 2, 2, 2, 76, OUTER);
    fillRect(image, 116, 2, 2, 76, OUTER);

    const background = detectBackground(image);
    const lines = detectLines(image, background);

    expect(lines.vBands).toEqual([
      { start: 2, end: 3 },
      { start: 116, end: 117 },
    ]);
    expect(lines.hBands).toEqual([
      { start: 2, end: 3 },
      { start: 76, end: 77 },
    ]);
    expect(lines.frameVBands).toEqual(lines.vBands);
    expect(lines.frameHBands).toEqual(lines.hBands);
    expect(lines.mask[0]).toBe(0);
    expect(lines.mask[2 * 120 + 2]).toBe(1);
  });

  it('respects lineLength and lineBandFraction', () => {
    const image = makeImage(120, 80, BG);
    fillRect(image, 20, 10, 2, 50, OUTER); // 50 px tall vertical line
    const background = detectBackground(image);

    const detected = detectLines(image, background, { lineLength: 41 });
    expect(detected.vBands).toEqual([{ start: 20, end: 21 }]);

    const tooLong = detectLines(image, background, { lineLength: 60 });
    expect(tooLong.vBands).toEqual([]);
    expect(countOnes(tooLong.mask)).toBe(0);

    const strictFraction = detectLines(image, background, { lineBandFraction: 0.9 });
    expect(strictFraction.vBands).toEqual([]);
    // Long-run cores are still removed even when no band qualifies.
    expect(countOnes(strictFraction.mask)).toBe(100);
  });

  it('ignores long lines that are not slate colored', () => {
    const image = makeImage(120, 80, BG);
    const red: RGBA = [220, 40, 40, 255];
    fillRect(image, 20, 0, 2, 80, red);
    fillRect(image, 0, 40, 120, 2, red);

    const background = detectBackground(image);
    const lines = detectLines(image, background);
    expect(lines.vBands).toEqual([]);
    expect(lines.hBands).toEqual([]);
    expect(countOnes(lines.mask)).toBe(0);
  });

  it('ignores slate bands that belong to the outer margin', () => {
    const image = makeImage(120, 80, BG);
    // A full slate border ring becomes border-connected outer background.
    fillRect(image, 0, 0, 120, 6, OUTER);
    fillRect(image, 0, 74, 120, 6, OUTER);
    fillRect(image, 0, 0, 6, 80, OUTER);
    fillRect(image, 114, 0, 6, 80, OUTER);
    const background = detectBackground(image);
    expect(background.outer).toEqual({ r: 124, g: 140, b: 156 });
    expect(background.mask[40 * 120 + 2]).toBe(1);
    const lines = detectLines(image, background);
    expect(lines.vBands).toEqual([]);
    expect(lines.hBands).toEqual([]);
    expect(countOnes(lines.mask)).toBe(0);
  });

  it('validates inputs and options', () => {
    const image = makeImage(120, 80, BG);
    const background = detectBackground(image);

    expect(() => detectLines(null as never, background)).toThrow(TypeError);
    expect(() => detectLines(image, null as never)).toThrow(TypeError);
    expect(() =>
      detectLines(image, { ...background, mask: new Uint8Array(3) }),
    ).toThrow(RangeError);
    expect(() => detectLines(image, background, { lineLength: 0 })).toThrow(RangeError);
    expect(() => detectLines(image, background, { lineLength: 2.5 })).toThrow(RangeError);
    expect(() => detectLines(image, background, { lineBandFraction: -0.1 })).toThrow(RangeError);
    expect(() => detectLines(image, background, { lineBandFraction: 1.1 })).toThrow(RangeError);
  });
});
