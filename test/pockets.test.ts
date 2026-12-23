import { describe, expect, it } from 'vitest';
import { findPockets, type PocketOptions } from '../src/index';
import type { DropReason, RGB, RgbaImage } from '../src/types';
import { BG, INK, fillRect, makeImage } from './helpers';

const DEFAULT_OPTIONS: PocketOptions = {
  tolerance: 22,
  averageTolerance: 14.5,
  minArea: 24,
  minSide: 5,
  minFill: 0.4,
  maxAspect: 4,
};

const INNER: RGB = { r: BG[0], g: BG[1], b: BG[2] };

interface RingFixture {
  image: RgbaImage;
  labels: Int32Array;
  drops: Array<DropReason | null>;
  bg2: Uint8Array;
  innerWidth: number;
  innerHeight: number;
  outerWidth: number;
  outerHeight: number;
}

/**
 * A bordered square/rectangle component (label 1) on a background canvas.
 * The component owns the border plus an enclosed background-colored pocket.
 */
function makeRingFixture(innerWidth: number, innerHeight: number, border = 4): RingFixture {
  const outerWidth = innerWidth + border * 2;
  const outerHeight = innerHeight + border * 2;
  const width = outerWidth + 16;
  const height = outerHeight + 16;
  const image = makeImage(width, height, BG);
  fillRect(image, 8, 8, outerWidth, outerHeight, INK);
  fillRect(image, 8 + border, 8 + border, innerWidth, innerHeight, BG);

  const labels = new Int32Array(width * height);
  const bg2 = new Uint8Array(width * height).fill(1);
  for (let y = 8; y < 8 + outerHeight; y += 1) {
    for (let x = 8; x < 8 + outerWidth; x += 1) {
      const idx = y * width + x;
      labels[idx] = 1;
      bg2[idx] = 0;
    }
  }
  return {
    image,
    labels,
    drops: [null, null],
    bg2,
    innerWidth,
    innerHeight,
    outerWidth,
    outerHeight,
  };
}

function sum(mask: Uint8Array): number {
  let total = 0;
  for (let i = 0; i < mask.length; i += 1) {
    if (mask[i] !== 0) total += 1;
  }
  return total;
}

describe('findPockets', () => {
  it('removes an enclosed background-colored pocket', () => {
    const fixture = makeRingFixture(14, 14);
    const result = findPockets(
      fixture.image,
      fixture.labels,
      fixture.drops,
      fixture.bg2,
      INNER,
      DEFAULT_OPTIONS,
    );

    expect(result.count).toBe(1);
    expect(result.pixels).toBe(196);
    expect(sum(result.mask)).toBe(196);
    expect(result.mask[12 * fixture.image.width + 12]).toBe(1); // inner top-left pixel
    expect(result.mask[11 * fixture.image.width + 11]).toBe(0); // ring border
    expect(result.mask[0]).toBe(0); // outside background
  });

  it('ignores dropped components', () => {
    const fixture = makeRingFixture(14, 14);
    fixture.drops[1] = 'small';
    const result = findPockets(
      fixture.image,
      fixture.labels,
      fixture.drops,
      fixture.bg2,
      INNER,
      DEFAULT_OPTIONS,
    );
    expect(result.count).toBe(0);
    expect(result.pixels).toBe(0);
    expect(sum(result.mask)).toBe(0);
  });

  it('enforces area, side, and aspect-ratio limits', () => {
    const run = (innerWidth: number, innerHeight: number, overrides: Partial<PocketOptions> = {}) => {
      const fixture = makeRingFixture(innerWidth, innerHeight);
      return findPockets(
        fixture.image,
        fixture.labels,
        fixture.drops,
        fixture.bg2,
        INNER,
        { ...DEFAULT_OPTIONS, ...overrides },
      );
    };

    expect(run(5, 5).count).toBe(1);
    expect(run(4, 4).count).toBe(0); // area 16 < 24 and side 4 < 5
    expect(run(4, 10).count).toBe(0); // min side 4 < 5
    expect(run(26, 5).count).toBe(0); // aspect 5.2 > 4
    const wide = run(26, 5, { maxAspect: 6 });
    expect(wide.count).toBe(1);
    expect(wide.pixels).toBe(130);
    expect(run(14, 14, { minArea: 200 }).count).toBe(0);
    expect(run(14, 14, { minSide: 15 }).count).toBe(0);
    expect(run(14, 14, { minFill: 1.01 }).count).toBe(0);
  });

  it('rejects pale highlights by mean distance', () => {
    const fixture = makeRingFixture(14, 14);
    // BG shifted by +16 on red: inside tolerance 22 but mean distance 16 > 14.5.
    fillRect(fixture.image, 12, 12, 14, 14, [185, 186, 194, 255]);

    const rejected = findPockets(
      fixture.image,
      fixture.labels,
      fixture.drops,
      fixture.bg2,
      INNER,
      DEFAULT_OPTIONS,
    );
    expect(rejected.count).toBe(0);

    const relaxed = findPockets(
      fixture.image,
      fixture.labels,
      fixture.drops,
      fixture.bg2,
      INNER,
      { ...DEFAULT_OPTIONS, averageTolerance: 16 },
    );
    expect(relaxed.count).toBe(1);
    expect(relaxed.pixels).toBe(196);
  });

  it('ignores background-colored areas touching the dilated background', () => {
    const width = 20;
    const height = 20;
    const image = makeImage(width, height, BG);
    const labels = new Int32Array(width * height);
    const surrounded = new Uint8Array(width * height).fill(1);
    for (let y = 8; y < 14; y += 1) {
      for (let x = 8; x < 14; x += 1) {
        const idx = y * width + x;
        labels[idx] = 1;
        surrounded[idx] = 0;
      }
    }
    const drops: Array<DropReason | null> = [null, null];

    const guarded = findPockets(image, labels, drops, surrounded, INNER, DEFAULT_OPTIONS);
    expect(guarded.count).toBe(0);

    // Without adjacent background the same 6x6 block is a valid pocket.
    const open = findPockets(
      image,
      labels,
      drops,
      new Uint8Array(width * height),
      INNER,
      DEFAULT_OPTIONS,
    );
    expect(open.count).toBe(1);
    expect(open.pixels).toBe(36);
  });

  it('returns an empty result when there are no candidates', () => {
    const image = makeImage(20, 20, INK);
    const labels = new Int32Array(400).fill(1);
    const drops: Array<DropReason | null> = [null, null];
    const bg2 = new Uint8Array(400);
    const result = findPockets(image, labels, drops, bg2, INNER, DEFAULT_OPTIONS);
    expect(result.count).toBe(0);
    expect(result.pixels).toBe(0);
    expect(sum(result.mask)).toBe(0);
  });
});
