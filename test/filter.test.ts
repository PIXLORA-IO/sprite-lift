import { describe, expect, it } from 'vitest';
import {
  computeBrightFractions,
  dropReasonKey,
  filterComponents,
  type RawComponent,
} from '../src/index';

function component(
  label: number,
  x: number,
  y: number,
  width: number,
  height: number,
  bf: number,
  area = width * height,
): RawComponent {
  return { label, x, y, width, height, area, bf };
}

const BASE_OPTIONS = {
  width: 300,
  height: 200,
  removeText: true,
  minArea: 80,
  frameVBands: [{ start: 1, end: 2 }],
  frameHBands: [{ start: 190, end: 191 }],
};

describe('filterComponents', () => {
  it('classifies text bands, rules, tiny fragments, frame ornaments, and edge artifacts', () => {
    const components: RawComponent[] = [
      component(1, 30, 24, 80, 8, 1), // word -> text band
      component(2, 36, 26, 10, 4, 0.8), // sits inside the expanded band
      component(3, 40, 60, 10, 10, 0.1), // kept
      component(4, 150, 60, 20, 3, 0.5), // thin bright rule
      component(5, 200, 60, 5, 5, 0), // tiny fragment
      component(6, 5, 100, 10, 10, 0), // near the vertical frame band
      component(7, 0, 130, 10, 10, 0), // touches the edge -> edge wins over frame
      component(8, 5, 120, 60, 60, 0), // near frame but large -> kept
      component(9, 100, 176, 10, 10, 0), // near the horizontal frame band
    ];

    const result = filterComponents(components, BASE_OPTIONS);

    expect(result.textBands).toEqual([{ x: 2, y: 16, width: 136, height: 24 }]);
    expect(result.drops).toEqual([
      null,
      'text-band',
      'text-band',
      null,
      'rule',
      'small',
      'frame',
      'edge',
      null,
      'frame',
    ]);
  });

  it('keeps text components when removeText is false', () => {
    const components: RawComponent[] = [
      component(1, 30, 24, 80, 8, 1),
      component(2, 36, 26, 10, 4, 0.8),
      component(3, 40, 60, 10, 10, 0.1),
    ];
    const result = filterComponents(components, { ...BASE_OPTIONS, removeText: false });
    expect(result.textBands).toEqual([]);
    expect(result.drops).toEqual([null, null, 'small', null]);
  });

  it('requires word-like bright components to start a text band', () => {
    const components: RawComponent[] = [
      component(1, 30, 24, 80, 8, 0.1, 640), // wide but not bright
      component(2, 40, 60, 10, 10, 1, 100), // bright but square and small
      component(3, 170, 20, 40, 20, 1, 800), // bright but too tall (height > 5.5% of sheet)
      component(4, 200, 100, 30, 10, 0.2, 300), // bright-ish but below the word fraction
    ];
    const result = filterComponents(components, {
      ...BASE_OPTIONS,
      frameVBands: [],
      frameHBands: [],
    });
    expect(result.textBands).toEqual([]);
    expect(result.drops).toEqual([null, null, null, null, null]);
  });

  it('drops components touching any image edge', () => {
    const components: RawComponent[] = [
      component(1, 290, 10, 10, 10, 0), // right edge
      component(2, 100, 190, 10, 10, 0), // bottom edge
      component(3, 100, 50, 10, 10, 0), // interior
    ];
    const result = filterComponents(components, {
      ...BASE_OPTIONS,
      frameVBands: [],
      frameHBands: [],
    });
    expect(result.drops).toEqual([null, 'edge', 'edge', null]);
  });

  it('handles empty component lists', () => {
    const result = filterComponents([], BASE_OPTIONS);
    expect(result.drops).toEqual([null]);
    expect(result.textBands).toEqual([]);
  });

  it('maps drop reasons to stats keys', () => {
    expect(dropReasonKey('text-band')).toBe('textBand');
    expect(dropReasonKey('rule')).toBe('rule');
    expect(dropReasonKey('small')).toBe('small');
    expect(dropReasonKey('frame')).toBe('frame');
    expect(dropReasonKey('edge')).toBe('edge');
  });
});

describe('computeBrightFractions', () => {
  it('computes the V >= 185 && S <= 85 fraction per component', () => {
    const planes = {
      h: new Uint8Array(5),
      s: Uint8Array.from([0, 85, 86, 20, 20]),
      v: Uint8Array.from([185, 184, 255, 200, 200]),
    };
    const labels = Int32Array.from([1, 1, 1, 2, 0]);
    const stats = [
      { label: 0, x: 0, y: 0, width: 0, height: 0, area: 0 },
      { label: 1, x: 0, y: 0, width: 3, height: 1, area: 3 },
      { label: 2, x: 3, y: 0, width: 1, height: 2, area: 2 },
    ];
    const fractions = computeBrightFractions(planes, labels, stats);
    expect(fractions[0]).toBe(0);
    expect(fractions[1]).toBeCloseTo(1 / 3, 12);
    expect(fractions[2]).toBeCloseTo(1 / 2, 12);
  });
});
