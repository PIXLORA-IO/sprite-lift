import { describe, expect, it } from 'vitest';
import { centerY, readingOrder } from '../src/index';
import type { OrderableItem } from '../src/index';

interface NamedItem extends OrderableItem {
  name: string;
}

describe('reading order', () => {
  it('computes vertical centers', () => {
    expect(centerY({ y: 10, height: 4 })).toBe(12);
    expect(centerY({ y: 0, height: 5 })).toBe(2.5);
  });

  it('sorts objects in rows from top to bottom and left to right', () => {
    const items: NamedItem[] = [
      { name: 'bottom-right', x: 80, y: 80, height: 10 },
      { name: 'top-right', x: 70, y: 10, height: 10 },
      { name: 'bottom-left', x: 5, y: 82, height: 10 },
      { name: 'top-left', x: 3, y: 12, height: 10 },
      { name: 'middle', x: 40, y: 46, height: 20 },
    ];
    const snapshot = items.map((item) => ({ ...item }));

    const ordered = readingOrder(items);
    expect(ordered.map((item) => item.name)).toEqual([
      'top-left',
      'top-right',
      'middle',
      'bottom-left',
      'bottom-right',
    ]);
    // The input array itself is never reordered.
    expect(items).toEqual(snapshot);
  });

  it('clusters rows within 0.55 of the smaller height around the row anchor', () => {
    const anchor: NamedItem = { name: 'anchor', x: 20, y: 5, height: 10 }; // center 10

    // 5.5 px below the anchor center joins the row and sorts left to right.
    const within = readingOrder([anchor, { name: 'within', x: 0, y: 10.5, height: 10 }]);
    expect(within.map((item) => item.name)).toEqual(['within', 'anchor']);

    // 5.6 px below starts a new row, so the anchor keeps its row's lead.
    const beyond = readingOrder([anchor, { name: 'beyond', x: 0, y: 10.6, height: 10 }]);
    expect(beyond.map((item) => item.name)).toEqual(['anchor', 'beyond']);
  });

  it('returns an empty list for no items', () => {
    expect(readingOrder([])).toEqual([]);
  });
});
