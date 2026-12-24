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
 * sheet is as wide as `wanted` (by default about square) and at most `maxWidth` wide.
 */
export function packShelves(
  sizes: readonly Size[],
  gap: number,
  maxWidth: number,
  wanted?: number,
): Sheet {
  let area = 0;
  let widest = 0;
  for (const s of sizes) {
    area += (Math.ceil(s.width) + gap) * (Math.ceil(s.height) + gap);
    widest = Math.max(widest, Math.ceil(s.width) + 2 * gap);
  }
  const width = Math.max(widest, Math.min(maxWidth, wanted ?? Math.ceil(Math.sqrt(area))));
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

export interface AtlasPlan {
  width: number;
  height: number;
  /** Scale of the figure sheets: the wanted one, or less if they would not fit otherwise. */
  sheetScale: number;
  /** The small pictures as one block in the top left corner. */
  block: Sheet;
  /** Top left corner of every figure sheet. */
  sheets: { x: number; y: number }[];
}

/** Steps in which the figures get smaller until everything fits. */
const SHRINK = 0.94;

/**
 * Places the small pictures (`parts`, fixed size) and whole sheets of figures (`sheets`, in their
 * original size) in one texture of at most `max` x `max` pixels. A sheet stays in one piece, so
 * 1500 pictures of figures cost no more than 20 rectangles. Tries several widths and takes the one
 * with the least area.
 */
export function planAtlas(
  parts: readonly Size[],
  sheets: readonly Size[],
  wantedScale: number,
  gap: number,
  max: number,
): AtlasPlan {
  for (let scale = wantedScale; ; scale *= SHRINK) {
    const scaled = sheets.map((s) => ({ width: s.width * scale, height: s.height * scale }));
    let best: AtlasPlan | null = null;
    for (let width = max / 8; width <= max; width += max / 8) {
      const block = packShelves(parts, gap, max, width);
      const rest = scaled.length === 0 ? null : packShelves(scaled, gap, max, width);
      const w = Math.max(block.width, rest?.width ?? 0);
      const h = block.height + (rest?.height ?? 0);
      if (w > max || h > max || (best !== null && w * h >= best.width * best.height)) continue;
      best = {
        width: w,
        height: h,
        sheetScale: scale,
        block,
        sheets: (rest?.places ?? []).map((p) => ({ x: p.x, y: p.y + block.height })),
      };
    }
    if (best !== null) return best;
    if (scale < 0.2) throw new Error('The pictures do not fit into the texture atlas');
  }
}
