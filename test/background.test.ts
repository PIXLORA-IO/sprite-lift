import { describe, expect, it } from 'vitest';
import {
  TRANSPARENT_ALPHA_THRESHOLD,
  detectBackground,
  isTransparencyBackedBackground,
  isTransparentCanvas,
} from '../src/index';
import { BG, BLUE, INK, OUTER, RED, fillRect, makeImage, setPixel } from './helpers';
import type { RGBA } from './helpers';

const CLEAR: RGBA = [0, 0, 0, 0];
const TRANSLUCENT: RGBA = [178, 64, 74, 127];
const OPAQUE_128: RGBA = [178, 64, 74, 128];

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

  it('treats mostly transparent canvases as transparency-backed', () => {
    // Entirely transparent canvas keeps the stored RGB for the color report.
    const ghost = makeImage(4, 4, [12, 34, 56, 0]);
    const ghostDetection = detectBackground(ghost);
    expect(ghostDetection.inner).toEqual({ r: 12, g: 34, b: 56 });
    expect(ghostDetection.outer).toEqual({ r: 12, g: 34, b: 56 });
    expect(ghostDetection.explicit).toBe(false);
    expect(Array.from(ghostDetection.mask)).toEqual(new Array(16).fill(1));
    expect(isTransparentCanvas(ghost)).toBe(true);
    expect(isTransparencyBackedBackground(ghost, ghostDetection.mask)).toBe(true);

    // Exactly half transparent: canvas is the background, pixels are untouched.
    const half = makeImage(10, 10);
    fillRect(half, 0, 5, 10, 5, BLUE);
    const halfDetection = detectBackground(half);
    expect(halfDetection.inner).toEqual({ r: 0, g: 0, b: 0 });
    expect(halfDetection.outer).toEqual({ r: 0, g: 0, b: 0 });
    expect(halfDetection.mask[0]).toBe(1);
    expect(halfDetection.mask[50]).toBe(0);
    expect(Array.from(halfDetection.mask).reduce((sum, value) => sum + value, 0)).toBe(50);
    expect(isTransparentCanvas(half)).toBe(true);
    expect(isTransparencyBackedBackground(half, halfDetection.mask)).toBe(true);

    // Sparse transparency with no dominant opaque color still uses the canvas.
    const quadrants = makeImage(40, 40);
    const paints = [
      [200, 30, 30, 255],
      [30, 200, 30, 255],
      [30, 30, 200, 255],
      [200, 200, 30, 255],
    ] as const;
    for (let y = 1; y < 39; y += 1) {
      for (let x = 1; x < 39; x += 1) {
        const index = (y < 20 ? 0 : 2) + (x < 20 ? 0 : 1);
        setPixel(quadrants, x, y, paints[index] as [number, number, number, number]);
      }
    }
    const quadrantDetection = detectBackground(quadrants);
    expect(quadrantDetection.inner).toEqual({ r: 0, g: 0, b: 0 });
    expect(quadrantDetection.outer).toEqual({ r: 0, g: 0, b: 0 });
    expect(quadrantDetection.mask[0]).toBe(1);
    expect(quadrantDetection.mask[20 * 40 + 20]).toBe(0);
    expect(Array.from(quadrantDetection.mask).reduce((sum, value) => sum + value, 0)).toBe(156);
    expect(isTransparentCanvas(quadrants)).toBe(false);
    expect(isTransparencyBackedBackground(quadrants, quadrantDetection.mask)).toBe(true);
  });

  it('treats alpha below 128 as transparent everywhere', () => {
    expect(TRANSPARENT_ALPHA_THRESHOLD).toBe(128);

    // Auto detection: alpha 128 is opaque, alpha 127 is transparent.
    const canvas = makeImage(6, 6);
    setPixel(canvas, 0, 0, OPAQUE_128);
    setPixel(canvas, 1, 0, TRANSLUCENT);
    const detection = detectBackground(canvas);
    expect(detection.inner).toEqual({ r: 0, g: 0, b: 0 });
    expect(detection.mask[0]).toBe(0);
    expect(detection.mask[1]).toBe(1);
    expect(detection.mask[35]).toBe(1);

    // Explicit background still masks transparent pixels.
    const explicit = makeImage(10, 4, BG);
    setPixel(explicit, 2, 1, TRANSLUCENT);
    setPixel(explicit, 4, 1, OPAQUE_128);
    const explicitDetection = detectBackground(explicit, { background: '#a9bac2' });
    expect(explicitDetection.inner).toEqual({ r: 169, g: 186, b: 194 });
    expect(explicitDetection.mask[12]).toBe(1);
    expect(explicitDetection.mask[14]).toBe(0);

    // isTransparentCanvas flips at exactly 50% transparent pixels.
    const boundary = makeImage(10, 10, BLUE);
    for (let count = 1; count <= 50; count += 1) {
      const index = (count - 1) * 4;
      boundary.data[index] = 0;
      boundary.data[index + 1] = 0;
      boundary.data[index + 2] = 0;
      boundary.data[index + 3] = 0;
      if (count === 40 || count === 41 || count === 49) {
        expect(isTransparentCanvas(boundary), `count ${count}`).toBe(false);
      }
      if (count === 50) expect(isTransparentCanvas(boundary), 'count 50').toBe(true);
    }
  });

  it('detects the inner background of a flat sheet with a transparent margin', () => {
    const image = makeImage(60, 40, BG);
    fillRect(image, 0, 0, 60, 2, CLEAR);
    fillRect(image, 0, 38, 60, 2, CLEAR);
    fillRect(image, 0, 0, 2, 40, CLEAR);
    fillRect(image, 58, 0, 2, 40, CLEAR);
    fillRect(image, 25, 15, 10, 10, RED);

    const detection = detectBackground(image);
    expect(detection.explicit).toBe(false);
    expect(detection.inner).toEqual({ r: 169, g: 186, b: 194 });
    // The border ring is entirely transparent, so outer mirrors the inner color.
    expect(detection.outer).toEqual({ r: 169, g: 186, b: 194 });
    expect(detection.mask[0]).toBe(1);
    expect(detection.mask[3 * 60 + 3]).toBe(1);
    expect(detection.mask[20 * 60 + 30]).toBe(0);
    expect(isTransparentCanvas(image)).toBe(false);
    expect(isTransparencyBackedBackground(image, detection.mask)).toBe(false);

    const opaque = makeMarginedSheet();
    const opaqueDetection = detectBackground(opaque);
    expect(isTransparentCanvas(opaque)).toBe(false);
    expect(isTransparencyBackedBackground(opaque, opaqueDetection.mask)).toBe(false);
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
