/** Places rectangles on a sheet for the texture atlas. Pure, no Pixi. */

export interface Size {
  width: number;
  height: number;
}

export interface Sheet {
  width: number;
  height: number;
  /** Top left corner of every rectangle, in the order of the input. Whole numbers. */
  places: { x: number; y: number }[];
}

/**
 * Packs `sizes` in shelves, the tallest first, with at least `gap` free pixels around each. The
 * sheet is about as wide as twice its height (it is used twice, one above the other) and at most
 * `maxWidth` wide.
 */
export function packShelves(sizes: readonly Size[], gap: number, maxWidth: number): Sheet {
  let area = 0;
  let widest = 0;
  for (const s of sizes) {
    area += (Math.ceil(s.width) + gap) * (Math.ceil(s.height) + gap);
    widest = Math.max(widest, Math.ceil(s.width) + 2 * gap);
  }
  const width = Math.max(widest, Math.min(maxWidth, Math.ceil(Math.sqrt(area * 2))));
  const order = sizes.map((_, i) => i);
  order.sort((a, b) => (sizes[b] as Size).height - (sizes[a] as Size).height || a - b);
  const places = sizes.map(() => ({ x: 0, y: 0 }));
  let x = gap;
  let y = gap;
  let shelf = 0;
  for (const i of order) {
    const w = Math.ceil((sizes[i] as Size).width);
    const h = Math.ceil((sizes[i] as Size).height);
    if (x + w + gap > width && x > gap) {
      x = gap;
      y += shelf + gap;
      shelf = 0;
    }
    places[i] = { x, y };
    x += w + gap;
    shelf = Math.max(shelf, h);
  }
  return { width, height: y + shelf + gap, places };
}
