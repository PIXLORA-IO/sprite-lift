import { describe, expect, it } from 'vitest';
import {
  colorDistance,
  computeHsvPlanes,
  rgbToHsv,
  squaredDistanceToColor,
} from '../src/index';
import { makeImage, setPixel } from './helpers';

describe('color helpers', () => {
  it('converts RGB to OpenCV-style 8-bit HSV values', () => {
    expect(rgbToHsv(255, 0, 0)).toEqual({ h: 0, s: 255, v: 255 });
    expect(rgbToHsv(255, 255, 0)).toEqual({ h: 30, s: 255, v: 255 });
    expect(rgbToHsv(0, 255, 0)).toEqual({ h: 60, s: 255, v: 255 });
    expect(rgbToHsv(0, 255, 255)).toEqual({ h: 90, s: 255, v: 255 });
    expect(rgbToHsv(0, 0, 255)).toEqual({ h: 120, s: 255, v: 255 });
    expect(rgbToHsv(255, 0, 255)).toEqual({ h: 150, s: 255, v: 255 });
    expect(rgbToHsv(255, 255, 255)).toEqual({ h: 0, s: 0, v: 255 });
    expect(rgbToHsv(0, 0, 0)).toEqual({ h: 0, s: 0, v: 0 });
    expect(rgbToHsv(128, 128, 128)).toEqual({ h: 0, s: 0, v: 128 });
    // Slate line color used by the extractor's candidate window.
    expect(rgbToHsv(124, 140, 156)).toEqual({ h: 105, s: 52, v: 156 });
  });

  it('computes HSV planes for every pixel of an image', () => {
    const image = makeImage(2, 1);
    setPixel(image, 0, 0, [255, 0, 0, 255]);
    setPixel(image, 1, 0, [0, 0, 255, 255]);

    const planes = computeHsvPlanes(image);
    expect(Array.from(planes.h)).toEqual([0, 120]);
    expect(Array.from(planes.s)).toEqual([255, 255]);
    expect(Array.from(planes.v)).toEqual([255, 255]);
  });

  it('measures RGB distances', () => {
    expect(colorDistance({ r: 0, g: 0, b: 0 }, { r: 0, g: 0, b: 0 })).toBe(0);
    expect(colorDistance({ r: 0, g: 0, b: 0 }, { r: 3, g: 4, b: 0 })).toBe(5);
    expect(
      colorDistance({ r: 10, g: 20, b: 30 }, { r: 12, g: 18, b: 34 }),
    ).toBeCloseTo(Math.sqrt(4 + 4 + 16), 12);

    const data = new Uint8ClampedArray([10, 20, 30, 255]);
    expect(squaredDistanceToColor(data, 0, { r: 12, g: 18, b: 34 })).toBe(24);
    expect(squaredDistanceToColor(data, 0, { r: 10, g: 20, b: 30 })).toBe(0);
  });

  it('validates the image input', () => {
    expect(() => computeHsvPlanes(null as never)).toThrow(TypeError);
    expect(() =>
      computeHsvPlanes({ width: 2, height: 1, data: new Uint8ClampedArray(4) }),
    ).toThrow(RangeError);
    expect(() =>
      computeHsvPlanes({ width: 1, height: 1, data: [1, 2, 3, 255] as never }),
    ).toThrow(TypeError);
  });
});
