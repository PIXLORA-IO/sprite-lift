import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONTACT_CELL_SIZE,
  DEFAULT_CONTACT_GAP,
  buildContactSheet,
  renderOverlay,
  renderSceneOverlay,
} from '../src/index';
import type { DropReason } from '../src/types';
import { getPixel, makeImage, setPixel } from './helpers';

describe('renderOverlay', () => {
  it('colors background, dropped chrome, pockets, and kept sprites', () => {
    const image = makeImage(5, 1);
    setPixel(image, 0, 0, [10, 20, 30, 255]);
    setPixel(image, 1, 0, [40, 50, 60, 255]);
    setPixel(image, 2, 0, [70, 80, 90, 255]);
    setPixel(image, 3, 0, [100, 110, 120, 255]);
    setPixel(image, 4, 0, [130, 140, 150, 255]);

    const bg2 = Uint8Array.from([1, 0, 0, 0, 0]);
    const labels = Int32Array.from([1, 1, 2, 2, 3]);
    const drops: Array<DropReason | null> = [null, null, 'small', null];
    const pocketMask = Uint8Array.from([0, 1, 1, 0, 0]);

    const overlay = renderOverlay(image, bg2, labels, drops, pocketMask);
    expect(overlay.width).toBe(5);
    expect(overlay.height).toBe(1);
    expect(getPixel(overlay, 0, 0)).toEqual([255, 0, 255, 255]); // background
    expect(getPixel(overlay, 1, 0)).toEqual([0, 200, 255, 255]); // pocket
    expect(getPixel(overlay, 2, 0)).toEqual([255, 220, 0, 255]); // dropped wins over pocket
    expect(getPixel(overlay, 3, 0)).toEqual([255, 220, 0, 255]); // dropped
    expect(getPixel(overlay, 4, 0)).toEqual([130, 140, 150, 255]); // kept source pixel

    const withoutPockets = renderOverlay(image, bg2, labels, drops, null);
    expect(getPixel(withoutPockets, 1, 0)).toEqual([40, 50, 60, 255]);
    expect(getPixel(withoutPockets, 2, 0)).toEqual([255, 220, 0, 255]);

    // The overlay is always opaque.
    for (let x = 0; x < 5; x += 1) {
      expect(getPixel(overlay, x, 0)[3]).toBe(255);
    }
  });

  it('validates overlay inputs', () => {
    const image = makeImage(2, 2);
    const bg2 = new Uint8Array(4);
    const labels = new Int32Array(4);
    const drops: Array<DropReason | null> = [null];
    expect(() => renderOverlay(null as never, bg2, labels, drops, null)).toThrow(TypeError);
    expect(() => renderOverlay(image, [0, 0, 0, 0] as never, labels, drops, null)).toThrow(TypeError);
    expect(() => renderOverlay(image, new Uint8Array(3), labels, drops, null)).toThrow(RangeError);
    expect(() => renderOverlay(image, bg2, [0, 0, 0, 0] as never, drops, null)).toThrow(TypeError);
    expect(() => renderOverlay(image, bg2, new Int32Array(3), drops, null)).toThrow(RangeError);
    expect(() => renderOverlay(image, bg2, labels, {} as never, null)).toThrow(TypeError);
    expect(() => renderOverlay(image, bg2, labels, drops, new Uint8Array(3))).toThrow(RangeError);
  });
});

describe('renderSceneOverlay', () => {
  it('colors flood background magenta, backdrop amber, and keeps object pixels', () => {
    const image = makeImage(4, 1);
    setPixel(image, 0, 0, [10, 20, 30, 255]);
    setPixel(image, 1, 0, [40, 50, 60, 255]);
    setPixel(image, 2, 0, [70, 80, 90, 255]);
    setPixel(image, 3, 0, [100, 110, 120, 255]);

    const backgroundMask = Uint8Array.from([1, 0, 0, 0]);
    const keepMask = Uint8Array.from([0, 0, 1, 0]);
    const overlay = renderSceneOverlay(image, backgroundMask, keepMask);
    expect(overlay.width).toBe(4);
    expect(overlay.height).toBe(1);
    expect(getPixel(overlay, 0, 0)).toEqual([255, 0, 255, 255]);
    expect(getPixel(overlay, 1, 0)).toEqual([255, 220, 0, 255]);
    expect(getPixel(overlay, 2, 0)).toEqual([70, 80, 90, 255]);
    expect(getPixel(overlay, 3, 0)).toEqual([255, 220, 0, 255]);
    for (let x = 0; x < 4; x += 1) {
      expect(getPixel(overlay, x, 0)[3]).toBe(255);
    }
  });

  it('validates scene overlay inputs', () => {
    const image = makeImage(2, 2);
    const mask = new Uint8Array(4);
    expect(() => renderSceneOverlay(null as never, mask, mask)).toThrow(TypeError);
    expect(() => renderSceneOverlay(image, [0, 0, 0, 0] as never, mask)).toThrow(TypeError);
    expect(() => renderSceneOverlay(image, new Uint8Array(3), mask)).toThrow(RangeError);
    expect(() => renderSceneOverlay(image, mask, [0, 0, 0, 0] as never)).toThrow(TypeError);
    expect(() => renderSceneOverlay(image, mask, new Uint8Array(3))).toThrow(RangeError);
  });
});

describe('buildContactSheet', () => {
  it('returns a 1x1 sheet in the gutter color when there are no sprites', () => {
    const sheet = buildContactSheet([], { background: '#000000' });
    expect(sheet.width).toBe(1);
    expect(sheet.height).toBe(1);
    expect(getPixel(sheet, 0, 0)).toEqual([0, 0, 0, 255]);
  });

  it('places native-size sprites centered on dark cells', () => {
    const sprite = makeImage(4, 4);
    setPixel(sprite, 0, 0, [255, 0, 0, 255]);
    setPixel(sprite, 3, 3, [0, 255, 0, 255]);

    const sheet = buildContactSheet([{ image: sprite }], {
      columns: 1,
      cellSize: 20,
      gap: 4,
      background: '#000000',
      cellBackground: '#101010',
    });

    expect(sheet.width).toBe(28);
    expect(sheet.height).toBe(28);
    expect(getPixel(sheet, 0, 0)).toEqual([0, 0, 0, 255]); // gutter
    expect(getPixel(sheet, 4, 4)).toEqual([16, 16, 16, 255]); // cell top-left
    // Cell starts at (4, 4); dest = 4 + floor((20 - 4) / 2) = 12.
    expect(getPixel(sheet, 12, 12)).toEqual([255, 0, 0, 255]);
    expect(getPixel(sheet, 15, 15)).toEqual([0, 255, 0, 255]);
    // Transparent sprite pixel leaves the cell background visible.
    expect(getPixel(sheet, 13, 13)).toEqual([16, 16, 16, 255]);
    expect(getPixel(sheet, 12 + 4, 12 + 4)).toEqual([16, 16, 16, 255]);
  });

  it('lays out multiple sprites in rows and downscales oversized sprites', () => {
    const big = makeImage(40, 40, [200, 40, 40, 255]);
    const small = makeImage(2, 2, [40, 200, 40, 255]);
    const sheet = buildContactSheet(
      [{ image: big }, { image: small }, { image: big }],
      {
        cellSize: 20,
        gap: 4,
        background: '#000000',
        cellBackground: '#101010',
      },
    );

    // Default columns = ceil(sqrt(3)) = 2, rows = 2.
    expect(sheet.width).toBe(4 + 2 * (20 + 4));
    expect(sheet.height).toBe(4 + 2 * (20 + 4));
    expect(getPixel(sheet, 0, 0)).toEqual([0, 0, 0, 255]);

    // Big sprite is downscaled to fitSize = 20 - 2 * 4 = 12, centered in cell 0.
    // Cell 0 starts at (4, 4); dest at 4 + floor((20 - 12) / 2) = 8.
    expect(getPixel(sheet, 8, 8)).toEqual([200, 40, 40, 255]);
    expect(getPixel(sheet, 19, 19)).toEqual([200, 40, 40, 255]);
    expect(getPixel(sheet, 7, 8)).toEqual([16, 16, 16, 255]);
    // Small sprite stays native size and centered in cell 1 (x = 4 + 24 = 28).
    // dest = (28 + 9, 4 + 9) = (37, 13).
    expect(getPixel(sheet, 37, 13)).toEqual([40, 200, 40, 255]);
    expect(getPixel(sheet, 38, 14)).toEqual([40, 200, 40, 255]);
  });

  it('defaults to 200 px cells with 8 px gaps', () => {
    expect(DEFAULT_CONTACT_CELL_SIZE).toBe(200);
    expect(DEFAULT_CONTACT_GAP).toBe(8);
    const one = buildContactSheet([{ image: makeImage(4, 4, [1, 2, 3, 255]) }]);
    expect(one.width).toBe(8 + 200 + 8);
    expect(one.height).toBe(8 + 200 + 8);
    expect(getPixel(one, 0, 0)).toEqual([18, 22, 29, 255]); // #12161d

    const five = buildContactSheet(
      Array.from({ length: 5 }, () => ({ image: makeImage(4, 4, [1, 2, 3, 255]) })),
    );
    expect(five.width).toBe(8 + 3 * (200 + 8));
    expect(five.height).toBe(8 + 2 * (200 + 8));
  });

  it('composites semi-transparent sprite pixels over the cell', () => {
    const sprite = makeImage(1, 1, [255, 255, 255, 128]);
    const sheet = buildContactSheet([{ image: sprite }], {
      columns: 1,
      cellSize: 10,
      gap: 0,
      cellBackground: '#000000',
    });
    expect(getPixel(sheet, 4, 4)).toEqual([128, 128, 128, 255]);
  });

  it('validates contact sheet options and sprites', () => {
    const sprite = makeImage(2, 2, [1, 2, 3, 255]);
    expect(() => buildContactSheet([{ image: sprite }], { cellSize: 2 })).toThrow(RangeError);
    expect(() => buildContactSheet([{ image: sprite }], { gap: -1 })).toThrow(RangeError);
    expect(() => buildContactSheet([{ image: sprite }], { columns: 0 })).toThrow(RangeError);
    expect(() => buildContactSheet([{ image: sprite }], { background: 'nope' })).toThrow(
      /Invalid hex color/,
    );
    expect(() =>
      buildContactSheet([{ image: null as never }]),
    ).toThrow(TypeError);
  });
});
