import { describe, expect, it } from 'vitest';
import { detectBackground } from '../src/index';
import { BG, INK, OUTER, RED, fillRect, makeImage, setPixel } from './helpers';

function makeMarginedSheet(): ReturnType<typeof makeImage> {
  const image = makeImage(60, 40, BG);
  fillRect(image, 0, 0, 60, 3, OUTER);
  fillRect(image, 0, 37, 60, 3, OUTER);
  fillRect(image, 0, 0, 3, 40, OUTER);
  fillRect(image, 57, 0, 3, 40, OUTER);
  setPixel(image, 30, 20, [255, 0, 0, 255]);
  return image;
}

describe('detectBackground', () => {
  it('detects the flat inner background and the border-connected outer margin', () => {
    const image = makeMarginedSheet();
    const detection = detectBackground(image);

    expect(detection.explicit).toBe(false);
    expect(detection.inner).toEqual({ r: 169, g: 186, b: 194 });
    expect(detection.outer).toEqual({ r: 124, g: 140, b: 156 });
    expect(detection.mask).toHaveLength(60 * 40);
    expect(detection.mask[0]).toBe(1); // outer margin corner
    expect(detection.mask[10 * 60 + 59]).toBe(1); // outer margin right side
    expect(detection.mask[3 * 60 + 3]).toBe(1); // inner background adjacent to the margin
    expect(detection.mask[20 * 60 + 30]).toBe(0); // red sprite pixel
    expect(detection.mask[10 * 60 + 10]).toBe(1);

    // The background mask is binary.
    expect(Array.from(detection.mask).every((value) => value === 0 || value === 1)).toBe(true);
  });

  it('includes near-background color variations in the background mask', () => {
    const image = makeImage(60, 40, BG);
    // Two slight variations, both within the default inner tolerance of 26.
    fillRect(image, 5, 5, 10, 10, [161, 180, 196, 255]);
    fillRect(image, 45, 25, 10, 10, [175, 190, 190, 255]);

    const detection = detectBackground(image);
    expect(detection.explicit).toBe(false);
    expect(detection.inner).toEqual({ r: 169, g: 186, b: 194 });
    expect(detection.mask[5 * 60 + 5]).toBe(1);
    expect(detection.mask[25 * 60 + 45]).toBe(1);
  });

  it('ignores enclosed background-colored pockets smaller than minBackgroundArea', () => {
    const image = makeImage(60, 40, BG);
    fillRect(image, 24, 14, 12, 12, INK);
    fillRect(image, 28, 18, 4, 4, BG); // 16 px enclosed pocket

    const byDefault = detectBackground(image);
    expect(byDefault.mask[18 * 60 + 28]).toBe(0);
    expect(byDefault.mask[14 * 60 + 24]).toBe(0);
    expect(byDefault.mask[0]).toBe(1);
    expect(byDefault.inner).toEqual({ r: 169, g: 186, b: 194 });
    // The outer center is the quantized center of the dominant border bucket.
    expect(byDefault.outer).toEqual({ r: 172, g: 188, b: 196 });

    const lowered = detectBackground(image, { minBackgroundArea: 10 });
    expect(lowered.mask[18 * 60 + 28]).toBe(1);
    expect(lowered.mask[21 * 60 + 31]).toBe(1);
  });

  it('supports an explicit background color', () => {
    const image = makeImage(40, 30, BG);
    fillRect(image, 10, 8, 8, 8, RED);
    setPixel(image, 5, 5, [179, 186, 194, 255]); // distance 10 from BG
    setPixel(image, 6, 5, [199, 186, 194, 255]); // distance 30 from BG

    const detection = detectBackground(image, { background: '#a9bac2' });
    expect(detection.explicit).toBe(true);
    expect(detection.inner).toEqual({ r: 169, g: 186, b: 194 });
    expect(detection.outer).toEqual(detection.inner);
    expect(detection.mask[0]).toBe(1);
    expect(detection.mask[5 * 40 + 5]).toBe(1);
    expect(detection.mask[5 * 40 + 6]).toBe(0);
    expect(detection.mask[10 * 40 + 10]).toBe(0);

    const tuned = detectBackground(image, { background: '#a9bac2', innerTolerance: 20 });
    expect(tuned.mask[5 * 40 + 6]).toBe(0);
    const wide = detectBackground(image, { background: '#a9bac2', innerTolerance: 40 });
    expect(wide.mask[5 * 40 + 6]).toBe(1);
  });

  it('validates the image and options', () => {
    const image = makeMarginedSheet();
    expect(() => detectBackground(null as never)).toThrow(TypeError);
    expect(() => detectBackground({ width: 2, height: 2, data: new Uint8ClampedArray(2) })).toThrow(
      RangeError,
    );
    expect(() => detectBackground(image, { innerTolerance: -1 })).toThrow(RangeError);
    expect(() => detectBackground(image, { outerTolerance: Number.NaN })).toThrow(RangeError);
    expect(() => detectBackground(image, { minBackgroundArea: 1.5 })).toThrow(RangeError);
    expect(() => detectBackground(image, { background: 'nope' })).toThrow(/Invalid hex color/);
  });
});
