/**
 * The moving part of the battle scene as a tiny scene graph of its own (SPEC 15).
 *
 * Pixi's containers are made for scenes that change little: every change of depth or
 * visibility rebuilds the whole draw list, and every transform goes through observers. In a
 * battle almost everything changes in every frame. `Group` and `Sprite` therefore only hold
 * plain numbers (with the few names of Pixi's `Container` and `Sprite` that the battle uses),
 * and `flatten` turns the tree once per frame into a flat list of quads in drawing order. All
 * quads use one texture atlas, so the list is drawn with a single draw call.
 *
 * No Pixi in here: a quad has the fields of Pixi's `IParticle`.
 */

/** What a sprite needs to know of its texture (an `AtlasTexture`, see atlas.ts). */
export interface QuadTexture {
  /** Size in the units of the sprite, without any scale. */
  readonly orig: { readonly width: number; readonly height: number };
  /** Same picture without opacity: drawn normally it only adds light. */
  readonly additive: QuadTexture | null;
}

export class Vec {
  x: number;
  y: number;

  constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
  }

  set(x: number, y: number = x): void {
    this.x = x;
    this.y = y;
  }
}

/** A node with children: position, scale, rotation and opacity apply to all of them. */
export class Group {
  readonly position = new Vec(0, 0);
  readonly scale = new Vec(1, 1);
  rotation = 0;
  alpha = 1;
  visible = true;
  parent: Group | null = null;
  readonly children: Group[] = [];
  /** Children are drawn by ascending `zIndex` (equal ones in their present order). */
  sortableChildren = false;
  zIndex = 0;

  get y(): number {
    return this.position.y;
  }

  set y(value: number) {
    this.position.y = value;
  }

  /** Appends children; one that is already in a group moves (to the end). */
  addChild(...added: Group[]): void {
    for (const child of added) this.addChildAt(child, -1);
  }

  /** Inserts a child before the one at `index` (-1: at the end). */
  addChildAt(child: Group, index: number): void {
    child.removeFromParent();
    child.parent = this;
    if (index < 0 || index >= this.children.length) this.children.push(child);
    else this.children.splice(index, 0, child);
  }

  getChildIndex(child: Group): number {
    return this.children.indexOf(child);
  }

  removeFromParent(): void {
    const parent = this.parent;
    if (parent === null) return;
    this.parent = null;
    parent.children.splice(parent.children.indexOf(this), 1);
  }

  /** Nothing to free here; the name keeps the calls the same as with Pixi. */
  destroy(): void {
    this.removeFromParent();
  }
}

/** A textured quad. `tint` applies to itself only. */
export class Sprite extends Group {
  readonly anchor = new Vec(0, 0);
  tint = 0xffffff;
  blendMode: 'normal' | 'add' = 'normal';
  texture: QuadTexture | null;

  constructor(texture: QuadTexture | null = null) {
    super();
    this.texture = texture;
  }

  /** Displayed size; setting it changes the scale, so set the texture first. */
  get width(): number {
    return this.scale.x * (this.texture?.orig.width ?? 0);
  }

  set width(value: number) {
    const w = this.texture?.orig.width ?? 0;
    this.scale.x = w === 0 ? 1 : value / w;
  }

  get height(): number {
    return this.scale.y * (this.texture?.orig.height ?? 0);
  }

  set height(value: number) {
    const h = this.texture?.orig.height ?? 0;
    this.scale.y = h === 0 ? 1 : value / h;
  }
}

/** One quad of the flat list; the fields are those of Pixi's `IParticle`. */
export class Quad<T extends QuadTexture = QuadTexture> {
  x = 0;
  y = 0;
  scaleX = 0;
  scaleY = 0;
  anchorX = 0;
  anchorY = 0;
  rotation = 0;
  /** Opacity in the top 8 bits, then blue, green, red. */
  color = 0;
  texture: T;

  constructor(texture: T) {
    this.texture = texture;
  }
}

/** `0xrrggbb` and an opacity as the packed colour of a quad. */
export function packColor(tint: number, alpha: number): number {
  const a = alpha <= 0 ? 0 : alpha >= 1 ? 255 : (alpha * 255) | 0;
  return ((a << 24) | ((tint & 0xff) << 16) | (tint & 0xff00) | ((tint >> 16) & 0xff)) >>> 0;
}

/**
 * Sorts by `zIndex` in place, keeping the order of equal ones. An insertion sort: from one
 * frame to the next the order hardly changes, and it needs no memory.
 */
export function sortByDepth(nodes: Group[]): void {
  for (let i = 1; i < nodes.length; i++) {
    const node = nodes[i] as Group;
    const z = node.zIndex;
    let j = i - 1;
    while (j >= 0 && (nodes[j] as Group).zIndex > z) {
      nodes[j + 1] = nodes[j] as Group;
      j--;
    }
    nodes[j + 1] = node;
  }
}

/** Layout of one entry of `QuadList.places`. */
const X = 0;
const Y = 1;
const SCALE_X = 2;
const SCALE_Y = 3;
const ROTATION = 4;
const ALPHA = 5;
const PLACE_SIZE = 6;
const MAX_DEPTH = 32;

/** Turns a tree of groups into a flat list of quads. Reuses its quads from frame to frame. */
export class QuadList<T extends QuadTexture = QuadTexture> {
  /** The quads of the last `flatten`, in drawing order. The array itself never changes. */
  readonly quads: Quad<T>[] = [];
  private readonly pool: Quad<T>[] = [];
  private count = 0;
  /**
   * Place in the picture of the node being visited and of its ancestors. Kept here and not in
   * arguments, because JavaScript engines allocate memory for fractional arguments.
   */
  private readonly places = new Float64Array(PLACE_SIZE * MAX_DEPTH);

  /** Creates `n` quads in advance, so that a growing battle does not have to. */
  reserve(n: number, texture: T): void {
    while (this.pool.length < n) this.pool.push(new Quad(texture));
  }

  flatten(root: Group): void {
    this.count = 0;
    if (root.visible) {
      const at = this.places;
      at[X] = root.position.x;
      at[Y] = root.position.y;
      at[SCALE_X] = root.scale.x;
      at[SCALE_Y] = root.scale.y;
      at[ROTATION] = root.rotation;
      at[ALPHA] = root.alpha;
      this.visit(root, 0);
    }
    const quads = this.quads;
    // Quad i of the list is always quad i of the pool, so only the end changes.
    if (quads.length > this.count) quads.length = this.count;
    else for (let i = quads.length; i < this.count; i++) quads.push(this.pool[i] as Quad<T>);
  }

  /** Emits `node` and its children; `o` is where its place in the picture lies in `places`. */
  private visit(node: Group, o: number): void {
    const at = this.places;
    if ((at[o + ALPHA] as number) <= 0) return;
    if (node instanceof Sprite) this.emit(node, o);
    const children = node.children;
    const n = children.length;
    if (n === 0) return;
    const c = o + PLACE_SIZE;
    if (c >= at.length) throw new Error('Scene nested too deeply');
    if (node.sortableChildren) sortByDepth(children);
    const x = at[o + X] as number;
    const y = at[o + Y] as number;
    const sx = at[o + SCALE_X] as number;
    const sy = at[o + SCALE_Y] as number;
    const rotation = at[o + ROTATION] as number;
    const alpha = at[o + ALPHA] as number;
    const cos = rotation === 0 ? 1 : Math.cos(rotation);
    const sin = rotation === 0 ? 0 : Math.sin(rotation);
    for (let i = 0; i < n; i++) {
      const child = children[i] as Group;
      if (!child.visible) continue;
      const px = child.position.x * sx;
      const py = child.position.y * sy;
      at[c + X] = x + px * cos - py * sin;
      at[c + Y] = y + px * sin + py * cos;
      at[c + SCALE_X] = sx * child.scale.x;
      at[c + SCALE_Y] = sy * child.scale.y;
      at[c + ROTATION] = rotation + child.rotation;
      at[c + ALPHA] = alpha * child.alpha;
      this.visit(child, c);
    }
  }

  private emit(s: Sprite, o: number): void {
    const own = s.texture as T | null;
    if (own === null) return;
    const at = this.places;
    const texture = s.blendMode === 'add' ? ((own.additive as T | null) ?? own) : own;
    let q = this.pool[this.count];
    if (q === undefined) {
      q = new Quad(texture);
      this.pool.push(q);
    }
    this.count++;
    q.x = at[o + X] as number;
    q.y = at[o + Y] as number;
    q.scaleX = at[o + SCALE_X] as number;
    q.scaleY = at[o + SCALE_Y] as number;
    q.anchorX = s.anchor.x;
    q.anchorY = s.anchor.y;
    q.rotation = at[o + ROTATION] as number;
    q.color = packColor(s.tint, at[o + ALPHA] as number);
    q.texture = texture;
  }
}
