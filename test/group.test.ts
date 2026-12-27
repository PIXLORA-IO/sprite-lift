import { describe, expect, it } from 'vitest';
import { groupComponents, type GroupComponent, type GroupOptions } from '../src/index';

function rect(
  id: number,
  x: number,
  y: number,
  width: number,
  height: number,
  imageWidth = 100,
): GroupComponent {
  const pixels = new Int32Array(width * height);
  let cursor = 0;
  for (let py = y; py < y + height; py += 1) {
    for (let px = x; px < x + width; px += 1) {
      pixels[cursor] = py * imageWidth + px;
      cursor += 1;
    }
  }
  return { id, x, y, width, height, area: width * height, pixels };
}

const BASE_OPTIONS: GroupOptions = {
  mode: 'satellite',
  groupGap: 0,
  satelliteRatio: 0.25,
  satelliteBboxGap: 2,
  satellitePixelDistance: 5,
  imageWidth: 100,
  imageHeight: 100,
};

describe('groupComponents', () => {
  it('keeps every component separate in none mode', () => {
    const components = [rect(1, 0, 0, 10, 10), rect(2, 5, 5, 4, 4), rect(3, 50, 50, 6, 6)];
    const groups = groupComponents(components, { ...BASE_OPTIONS, mode: 'none' });
    expect(groups).toHaveLength(3);
    expect(groups.map((group) => group.members)).toEqual([[1], [2], [3]]);
    expect(groups.map((group) => [group.x, group.y, group.width, group.height, group.area])).toEqual(
      [
        [0, 0, 10, 10, 100],
        [5, 5, 4, 4, 16],
        [50, 50, 6, 6, 36],
      ],
    );
  });

  it('merges strictly overlapping boxes in bbox mode', () => {
    const components = [
      rect(1, 0, 0, 10, 10),
      rect(2, 5, 5, 5, 4), // overlaps 1 only
      rect(3, 10, 0, 10, 10), // touches 1 at x = 10 (not overlapping)
    ];
    const groups = groupComponents(components, { ...BASE_OPTIONS, mode: 'bbox' });
    expect(groups).toHaveLength(2);
    const merged = groups.find((group) => group.members.length > 1);
    expect(merged?.members).toEqual([1, 2]);
    expect(merged).toMatchObject({ x: 0, y: 0, width: 10, height: 10, area: 120 });
    const single = groups.find((group) => group.members.length === 1);
    expect(single?.members).toEqual([3]);
  });

  it('merges transitive overlaps into a single bbox cluster', () => {
    const components = [rect(1, 0, 0, 10, 4), rect(2, 0, 3, 10, 4), rect(3, 0, 6, 10, 4)];
    const groups = groupComponents(components, { ...BASE_OPTIONS, mode: 'bbox' });
    expect(groups).toEqual([
      { members: [1, 2, 3], x: 0, y: 0, width: 10, height: 10, area: 120 },
    ]);
  });

  it('merges boxes within the gap threshold in gap mode', () => {
    const components = [
      rect(1, 0, 0, 10, 10),
      rect(2, 12, 3, 4, 4), // x gap 2, y overlap
      rect(3, 18, 0, 10, 10), // x gap 2 from 2
      rect(4, 0, 14, 10, 10), // y gap 4 from 1
    ];

    const gapTwo = groupComponents(components, { ...BASE_OPTIONS, mode: 'gap', groupGap: 2 });
    const chained = gapTwo.find((group) => group.members.length === 3);
    // Members are sorted by descending area (ties keep ascending id): 1, 3, then 2.
    expect(chained?.members).toEqual([1, 3, 2]);
    expect(chained).toMatchObject({ x: 0, y: 0, width: 28, height: 10, area: 100 + 16 + 100 });
    expect(gapTwo.some((group) => group.members.length === 1 && group.members[0] === 4)).toBe(true);

    const gapOne = groupComponents(components, { ...BASE_OPTIONS, mode: 'gap', groupGap: 1 });
    // Single-member groups are ordered by their dominant member id, descending.
    expect(gapOne.map((group) => group.members)).toEqual([[4], [3], [2], [1]]);
  });

  it('merges touching boxes in gap mode with gap 0', () => {
    const components = [rect(1, 0, 0, 10, 10), rect(2, 10, 0, 10, 10)];
    const touching = groupComponents(components, { ...BASE_OPTIONS, mode: 'gap', groupGap: 0 });
    expect(touching).toHaveLength(1);
    expect(touching[0]).toMatchObject({ members: [1, 2], x: 0, y: 0, width: 20, height: 10 });
  });

  it('attaches a small nearby satellite in satellite mode', () => {
    const components = [rect(1, 0, 0, 10, 10), rect(2, 12, 2, 4, 4)];
    const merged = groupComponents(components, BASE_OPTIONS);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({
      members: [1, 2],
      x: 0,
      y: 0,
      width: 16,
      height: 10,
      area: 116,
    });

    const noGap = groupComponents(components, { ...BASE_OPTIONS, satelliteBboxGap: 1 });
    expect(noGap).toHaveLength(2);

    // Bbox gap 2 but nearest pixel distance 3: pixel distance gate rejects.
    const tooClose = groupComponents(components, { ...BASE_OPTIONS, satellitePixelDistance: 2 });
    expect(tooClose).toHaveLength(2);

    const ratioTooLow = groupComponents(components, { ...BASE_OPTIONS, satelliteRatio: 0.1 });
    expect(ratioTooLow).toHaveLength(2);
  });

  it('repeats satellite passes until fragments join through merged clusters', () => {
    const components = [
      rect(1, 0, 0, 20, 20), // big: 400 px
      rect(2, 22, 0, 8, 8), // mid: 64 px, 2 px gap from big
      rect(3, 24, 9, 6, 6), // small: 36 px, too large vs mid (0.5625) and 4 px from big
    ];

    // First pass merges big + mid; the second pass absorbs small into the cluster.
    const groups = groupComponents(components, BASE_OPTIONS);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toEqual({
      members: [1, 2, 3],
      x: 0,
      y: 0,
      width: 30,
      height: 20,
      area: 500,
    });

    const restricted = groupComponents(components, { ...BASE_OPTIONS, satelliteRatio: 0.1 });
    expect(restricted).toHaveLength(3);
  });

  it('sorts group members by descending area and orders groups by dominant member id', () => {
    const components = [
      rect(7, 30, 0, 6, 6), // 36 px
      rect(4, 0, 0, 10, 10), // 100 px
      rect(9, 10, 0, 4, 4), // 16 px, adjacent to id 4
    ];
    const groups = groupComponents(components, BASE_OPTIONS);
    expect(groups).toHaveLength(2);
    // Groups are ordered by the id of their dominant (largest-area) member, descending: 7 before 4.
    expect(groups[0]?.members).toEqual([7]);
    expect(groups[1]?.members).toEqual([4, 9]);
  });

  it('returns an empty list for empty input', () => {
    expect(groupComponents([], BASE_OPTIONS)).toEqual([]);
    expect(groupComponents([], { ...BASE_OPTIONS, mode: 'none' })).toEqual([]);
  });

  it('validates options even for empty input', () => {
    expect(() => groupComponents([], null as never)).toThrow(TypeError);
    expect(() =>
      groupComponents([], { ...BASE_OPTIONS, mode: 'bogus' as never }),
    ).toThrow(RangeError);
    expect(() =>
      groupComponents([], { ...BASE_OPTIONS, satelliteRatio: 1.5 }),
    ).toThrow(RangeError);
    expect(() =>
      groupComponents([], { ...BASE_OPTIONS, mode: 'gap', groupGap: -1 }),
    ).toThrow(RangeError);
  });

  it('validates component ids, mode, and options', () => {
    const components = [rect(1, 0, 0, 5, 5), rect(1, 10, 10, 5, 5)];
    expect(() => groupComponents(components, BASE_OPTIONS)).toThrow(/Duplicate component id/);
    expect(() =>
      groupComponents([rect(1, 0, 0, 5, 5)], { ...BASE_OPTIONS, mode: 'bogus' as never }),
    ).toThrow(RangeError);
    expect(() =>
      groupComponents([rect(1, 0, 0, 5, 5)], { ...BASE_OPTIONS, imageWidth: 0 }),
    ).toThrow(RangeError);
    expect(() =>
      groupComponents([rect(1, 0, 0, 5, 5)], { ...BASE_OPTIONS, satelliteRatio: 1.5 }),
    ).toThrow(RangeError);
    expect(() =>
      groupComponents([rect(1, 0, 0, 5, 5)], { ...BASE_OPTIONS, mode: 'gap', groupGap: -1 }),
    ).toThrow(RangeError);
  });
});
