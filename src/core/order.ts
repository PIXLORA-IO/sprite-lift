export interface OrderableItem {
  x: number;
  y: number;
  height: number;
}

export function centerY(item: { y: number; height: number }): number {
  return item.y + item.height / 2;
}

/**
 * Sorts objects in reading order: cluster objects into visual rows by vertical
 * center (using the first object's center and height as the row anchor), then
 * order each row left to right.
 */
export function readingOrder<T extends OrderableItem>(items: T[]): T[] {
  const sorted = [...items].sort((a, b) => centerY(a) - centerY(b) || a.x - b.x);
  const rows: Array<{ cy: number; height: number; items: T[] }> = [];
  for (const item of sorted) {
    const cy = centerY(item);
    const last = rows[rows.length - 1];
    if (
      last !== undefined &&
      Math.abs(cy - last.cy) <= 0.55 * Math.min(item.height, last.height)
    ) {
      last.items.push(item);
    } else {
      rows.push({ cy, height: item.height, items: [item] });
    }
  }
  const ordered: T[] = [];
  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
    ordered.push(...row.items);
  }
  return ordered;
}
