import { describe, expect, it } from 'vitest';
import { dilateMask, labelComponents } from '../src/index';

function maskFrom(rows: string[]): { mask: Uint8Array; width: number; height: number } {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const row = rows[y] as string;
    for (let x = 0; x < width; x += 1) {
      if (row[x] !== '.' && row[x] !== '0') mask[y * width + x] = 1;
    }
  }
  return { mask, width, height };
}

describe('connected components and masks', () => {
  it('labels diagonal pixels with 8-connectivity and splits them with 4-connectivity', () => {
    const { mask, width, height } = maskFrom(['X..', '.X.', '..X']);

    const eight = labelComponents(mask, width, height);
    expect(eight.count).toBe(1);
    expect(eight.stats[1]).toEqual({ label: 1, x: 0, y: 0, width: 3, height: 3, area: 3 });
    expect(Array.from(eight.labels)).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);

    const explicitEight = labelComponents(mask, width, height, { connectivity: 8 });
    expect(explicitEight.count).toBe(1);

    const four = labelComponents(mask, width, height, { connectivity: 4 });
    expect(four.count).toBe(3);
    expect(four.stats.slice(1).map((stat) => stat.area)).toEqual([1, 1, 1]);
    expect(four.stats.slice(1).map((stat) => [stat.x, stat.y])).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
    ]);
    expect(Array.from(four.labels)).toEqual([1, 0, 0, 0, 2, 0, 0, 0, 3]);
  });

  it('merges preliminary labels through union-find and keeps scan-order labels', () => {
    const { mask, width, height } = maskFrom([
      'X.X..X',
      'X.X...',
      'XXX..X',
    ]);
    const labeling = labelComponents(mask, width, height, { connectivity: 4 });
    // The U-shape is one component; the two pixels on the right are separate.
    expect(labeling.count).toBe(3);
    expect(labeling.stats[1]).toEqual({ label: 1, x: 0, y: 0, width: 3, height: 3, area: 7 });
    expect(labeling.stats[2]).toEqual({ label: 2, x: 5, y: 0, width: 1, height: 1, area: 1 });
    expect(labeling.stats[3]).toEqual({ label: 3, x: 5, y: 2, width: 1, height: 1, area: 1 });
    expect(labeling.stats[0]).toEqual({ label: 0, x: 0, y: 0, width: 0, height: 0, area: 0 });
    expect(labeling.labels[0]).toBe(1);
    expect(labeling.labels[1]).toBe(0);
    expect(labeling.labels[2]).toBe(1);
    expect(labeling.labels[5]).toBe(2);
    expect(labeling.labels[17]).toBe(3);
  });

  it('handles empty masks and many components', () => {
    const empty = labelComponents(new Uint8Array(12), 4, 3);
    expect(empty.count).toBe(0);
    expect(empty.stats).toHaveLength(1);
    expect(Array.from(empty.labels).every((label) => label === 0)).toBe(true);

    const width = 40;
    const height = 40;
    const mask = new Uint8Array(width * height);
    for (let y = 0; y < height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        mask[y * width + x] = 1;
      }
    }
    const many = labelComponents(mask, width, height, { connectivity: 4 });
    expect(many.count).toBe(400);
    expect(many.stats[400]?.area).toBe(1);
  });

  it('rejects invalid labeling inputs', () => {
    expect(() => labelComponents(new Uint8Array(4), 0, 2)).toThrow(RangeError);
    expect(() => labelComponents(new Uint8Array(4), 2, 2, { connectivity: 6 as never })).toThrow(
      RangeError,
    );
    expect(() => labelComponents([0, 0, 0, 0] as never, 2, 2)).toThrow(TypeError);
    expect(() => labelComponents(new Uint8Array(3), 2, 2)).toThrow(RangeError);
  });

  it('dilates masks with a 3x3 neighborhood clipped to the image', () => {
    const width = 5;
    const height = 4;
    const mask = new Uint8Array(width * height);
    mask[2 * width + 2] = 1;
    const dilated = dilateMask(mask, width, height);
    const filled: string[] = [];
    for (let y = 0; y < height; y += 1) {
      let row = '';
      for (let x = 0; x < width; x += 1) row += dilated[y * width + x] ? 'X' : '.';
      filled.push(row);
    }
    expect(filled).toEqual(['.....', '.XXX.', '.XXX.', '.XXX.']);

    const corner = new Uint8Array(width * height);
    corner[0] = 1;
    const cornerDilated = dilateMask(corner, width, height);
    const setPixels: Array<[number, number]> = [];
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (cornerDilated[y * width + x]) setPixels.push([x, y]);
      }
    }
    expect(setPixels).toEqual([
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]);
    expect(mask[2 * width + 2]).toBe(1);
    expect(dilateMask(new Uint8Array(width * height), width, height).every((v) => v === 0)).toBe(
      true,
    );
  });

  it('rejects invalid dilation inputs', () => {
    expect(() => dilateMask(new Uint8Array(4), 0, 2)).toThrow(RangeError);
    expect(() => dilateMask(new Uint8Array(4), 2, 2.5)).toThrow(RangeError);
    expect(() => dilateMask([0, 0, 0, 0] as never, 2, 2)).toThrow(TypeError);
    expect(() => dilateMask(new Uint8Array(3), 2, 2)).toThrow(RangeError);
  });
});
