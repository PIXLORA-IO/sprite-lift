import type { ColorValue, RGB, RgbaImage } from '../types';

/**
 * Pixels with alpha below this threshold are treated as transparent
 * background by the flat-sheet and scene pipelines.
 */
export const TRANSPARENT_ALPHA_THRESHOLD = 128;

export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createImage(width: number, height: number): RgbaImage {
  return {
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4),
  };
}

export function cloneImage(image: RgbaImage): RgbaImage {
  return {
    width: image.width,
    height: image.height,
    data: new Uint8ClampedArray(image.data),
  };
}

export function assertRgbaImage(image: RgbaImage, label = 'image'): RgbaImage {
  if (image === null || typeof image !== 'object') {
    throw new TypeError(`${label} must be an RgbaImage object.`);
  }
  const { width, height, data } = image;
  if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1) {
    throw new RangeError(
      `${label} width and height must be positive integers (received ${String(width)}x${String(height)}).`,
    );
  }
  if (!(data instanceof Uint8ClampedArray)) {
    throw new TypeError(`${label}.data must be a Uint8ClampedArray.`);
  }
  if (data.length !== width * height * 4) {
    throw new RangeError(
      `${label}.data has length ${data.length}, expected ${width * height * 4} for a ${width}x${height} image.`,
    );
  }
  return image;
}

export function assertMask(mask: Uint8Array, width: number, height: number, label = 'mask'): void {
  if (!(mask instanceof Uint8Array)) {
    throw new TypeError(`${label} must be a Uint8Array.`);
  }
  if (mask.length !== width * height) {
    throw new RangeError(
      `${label} has length ${mask.length}, expected ${width * height} for a ${width}x${height} mask.`,
    );
  }
}

export function assertNumber(
  value: number,
  name: string,
  min: number,
  max = Number.POSITIVE_INFINITY,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    const range = Number.isFinite(max) ? `between ${min} and ${max}` : `>= ${min}`;
    throw new RangeError(`${name} must be a finite number ${range} (received ${String(value)}).`);
  }
  return value;
}

export function assertInteger(
  value: number,
  name: string,
  min: number,
  max = Number.MAX_SAFE_INTEGER,
): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    const range = max === Number.MAX_SAFE_INTEGER ? `>= ${min}` : `between ${min} and ${max}`;
    throw new RangeError(`${name} must be an integer ${range} (received ${String(value)}).`);
  }
  return value;
}

export function assertBoolean(value: boolean, name: string): boolean {
  if (typeof value !== 'boolean') {
    throw new TypeError(`${name} must be a boolean (received ${typeof value}).`);
  }
  return value;
}

const HEX_COLOR_PATTERN = /^(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

export function isHexColor(value: string): boolean {
  return HEX_COLOR_PATTERN.test(value.trim().replace(/^#/, ''));
}

/**
 * Parses #rgb, #rgba, #rrggbb or #rrggbbaa (the leading # is optional).
 * Any alpha component is ignored; background colors are treated as opaque.
 */
export function parseHexColor(value: string): RGB {
  if (typeof value !== 'string') {
    throw new TypeError(`Color must be a hex string or { r, g, b } object (received ${typeof value}).`);
  }
  const hex = value.trim().replace(/^#/, '');
  if (!HEX_COLOR_PATTERN.test(hex)) {
    throw new Error(
      `Invalid hex color "${value}": expected #rgb, #rgba, #rrggbb, or #rrggbbaa.`,
    );
  }
  if (hex.length === 3 || hex.length === 4) {
    const r = Number.parseInt(hex[0] as string, 16);
    const g = Number.parseInt(hex[1] as string, 16);
    const b = Number.parseInt(hex[2] as string, 16);
    return { r: r * 17, g: g * 17, b: b * 17 };
  }
  return {
    r: Number.parseInt(hex.slice(0, 2), 16),
    g: Number.parseInt(hex.slice(2, 4), 16),
    b: Number.parseInt(hex.slice(4, 6), 16),
  };
}

export function formatHexColor(color: RGB): string {
  const channel = (value: number): string => {
    const rounded = Math.max(0, Math.min(255, Math.round(value)));
    return rounded.toString(16).padStart(2, '0');
  };
  return `#${channel(color.r)}${channel(color.g)}${channel(color.b)}`;
}

export function normalizeColor(color: RGB, label = 'color'): RGB {
  if (color === null || typeof color !== 'object') {
    throw new TypeError(`${label} must be { r, g, b } with channels in 0..255.`);
  }
  const r = channel(color.r, `${label}.r`);
  const g = channel(color.g, `${label}.g`);
  const b = channel(color.b, `${label}.b`);
  return { r, g, b };
}

function channel(value: number, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${name} must be a finite number in 0..255.`);
  }
  const rounded = Math.round(value);
  if (rounded < 0 || rounded > 255) {
    throw new RangeError(`${name} must be in 0..255 (received ${String(value)}).`);
  }
  return rounded;
}

export function normalizeColorValue(value: ColorValue, label = 'color'): RGB {
  if (typeof value === 'string') return parseHexColor(value);
  return normalizeColor(value, label);
}

export function roundColor(color: RGB): RGB {
  return {
    r: Math.round(color.r),
    g: Math.round(color.g),
    b: Math.round(color.b),
  };
}

/** Parses a user-facing color string ("#a9bac2") into a rounded RGB triple. */
export function parseColorOption(value: string): RGB {
  return normalizeColor(parseHexColor(value), 'background');
}
