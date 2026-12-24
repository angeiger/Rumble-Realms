import { describe, expect, it } from 'vitest';
import { Group, QuadList, Sprite, packColor, sortByDepth, type QuadTexture } from './quads.ts';

const light: QuadTexture = { orig: { width: 10, height: 20 }, additive: null };
const tex: QuadTexture = { orig: { width: 10, height: 20 }, additive: light };

function sprite(z = 0, name = tex): Sprite {
  const s = new Sprite(name);
  s.zIndex = z;
  return s;
}

describe('Group', () => {
  it('moves a child from one parent to another', () => {
    const a = new Group();
    const b = new Group();
    const c = new Group();
    a.addChild(c);
    b.addChild(c);
    expect(a.children).toEqual([]);
    expect(b.children).toEqual([c]);
    expect(c.parent).toBe(b);
    c.removeFromParent();
    expect(b.children).toEqual([]);
    expect(c.parent).toBeNull();
    c.removeFromParent();
  });

  it('moves a child that is added again to the end', () => {
    const g = new Group();
    const [a, b] = [new Group(), new Group()];
    g.addChild(a, b);
    g.addChild(a);
    expect(g.children).toEqual([b, a]);
  });

  it('inserts at an index', () => {
    const g = new Group();
    const [a, b, c] = [new Group(), new Group(), new Group()];
    g.addChild(a, b);
    g.addChildAt(c, g.getChildIndex(b));
    expect(g.children).toEqual([a, c, b]);
  });
});

describe('Sprite', () => {
  it('turns a wanted size into a scale', () => {
    const s = sprite();
    s.width = 5;
    s.height = 40;
    expect(s.scale.x).toBe(0.5);
    expect(s.scale.y).toBe(2);
    expect(s.width).toBe(5);
    expect(s.height).toBe(40);
  });
});

describe('packColor', () => {
  it('packs opacity, blue, green and red', () => {
    expect(packColor(0x112233, 1)).toBe(0xff332211);
    expect(packColor(0xffffff, 0.5)).toBe(0x7fffffff);
  });

  it('limits the opacity', () => {
    expect(packColor(0, 1.7)).toBe(0xff000000);
    expect(packColor(0xffffff, -1)).toBe(0x00ffffff);
  });
});

describe('sortByDepth', () => {
  it('sorts by zIndex and keeps the order of equal ones', () => {
    const nodes = [3, 1, 2, 1, 3].map((z) => sprite(z));
    const [a, b, c, d, e] = nodes;
    sortByDepth(nodes);
    expect(nodes).toEqual([b, d, c, a, e]);
    expect(nodes[0]).toBe(b);
    expect(nodes[1]).toBe(d);
    expect(nodes[3]).toBe(a);
  });
});

describe('QuadList', () => {
  it('lists the sprites in drawing order with their place on the screen', () => {
    const root = new Group();
    const unit = new Group();
    unit.position.set(100, 50);
    const body = new Group();
    body.position.set(3, -4);
    body.scale.set(2, 3);
    body.rotation = 0.5;
    body.alpha = 0.5;
    const fig = sprite();
    fig.anchor.set(0.5, 1);
    fig.alpha = 0.5;
    fig.tint = 0xff0000;
    const bar = sprite();
    bar.position.set(1, 2);
    unit.addChild(body, bar);
    body.addChild(fig);
    root.addChild(unit);

    const list = new QuadList();
    list.flatten(root);
    expect(list.quads).toHaveLength(2);
    expect(list.quads[0]).toEqual({
      x: 103,
      y: 46,
      scaleX: 2,
      scaleY: 3,
      anchorX: 0.5,
      anchorY: 1,
      rotation: 0.5,
      color: packColor(0xff0000, 0.25),
      texture: tex,
    });
    expect(list.quads[1]).toMatchObject({ x: 101, y: 52, scaleX: 1, rotation: 0 });
  });

  it('turns the place of a child with its rotated and scaled parent', () => {
    const root = new Group();
    root.rotation = Math.PI / 2;
    root.scale.set(2);
    const s = sprite();
    s.position.set(10, 0);
    s.rotation = 0.25;
    root.addChild(s);
    const list = new QuadList();
    list.flatten(root);
    expect(list.quads[0]?.x).toBeCloseTo(0);
    expect(list.quads[0]?.y).toBeCloseTo(20);
    expect(list.quads[0]?.rotation).toBeCloseTo(Math.PI / 2 + 0.25);
  });

  it('leaves out what is hidden, transparent or without a texture', () => {
    const root = new Group();
    const hidden = new Group();
    hidden.visible = false;
    hidden.addChild(sprite());
    const clear = sprite();
    clear.alpha = 0;
    root.addChild(hidden, clear, new Sprite(), sprite());
    const list = new QuadList();
    list.flatten(root);
    expect(list.quads).toHaveLength(1);
    root.visible = false;
    list.flatten(root);
    expect(list.quads).toHaveLength(0);
  });

  it('draws glowing sprites with the texture that only adds light', () => {
    const root = new Group();
    const glow = sprite();
    glow.blendMode = 'add';
    const plain = new Sprite(light);
    plain.blendMode = 'add';
    root.addChild(glow, plain, sprite());
    const list = new QuadList();
    list.flatten(root);
    expect(list.quads.map((q) => q.texture)).toEqual([light, light, tex]);
  });

  it('sorts only groups that ask for it', () => {
    const root = new Group();
    const [a, b] = [sprite(2), sprite(1)];
    a.position.x = 1;
    b.position.x = 2;
    root.addChild(a, b);
    const list = new QuadList();
    list.flatten(root);
    expect(list.quads.map((q) => q.x)).toEqual([1, 2]);
    root.sortableChildren = true;
    list.flatten(root);
    expect(list.quads.map((q) => q.x)).toEqual([2, 1]);
  });

  it('reuses its quads and its array', () => {
    const root = new Group();
    for (let i = 0; i < 5; i++) root.addChild(sprite());
    const list = new QuadList();
    list.reserve(3, tex);
    list.flatten(root);
    const { quads } = list;
    const before = [...quads];
    (root.children[0] as Group).visible = false;
    list.flatten(root);
    expect(quads).toHaveLength(4);
    (root.children[0] as Group).visible = true;
    list.flatten(root);
    expect(list.quads).toBe(quads);
    expect(quads.every((q, i) => q === before[i])).toBe(true);
  });
});

describe('QuadList with nested groups', () => {
  it('keeps the place of a parent for the siblings that follow a deep branch', () => {
    const texture = { orig: { width: 10, height: 10 }, additive: null };
    const root = new Group();
    root.position.set(100, 50);
    root.scale.set(2);
    const deep = new Group();
    deep.position.set(5, 5);
    deep.alpha = 0.5;
    const inner = new Sprite(texture);
    inner.position.set(1, 1);
    deep.addChild(inner);
    const after = new Sprite(texture);
    after.position.set(3, 4);
    root.addChild(deep, after);
    const list = new QuadList();
    list.flatten(root);
    expect(list.quads.map((q) => [q.x, q.y, q.scaleX])).toEqual([
      [112, 62, 2],
      [106, 58, 2],
    ]);
    expect(list.quads.map((q) => q.color >>> 24)).toEqual([127, 255]);
  });

  it('refuses a scene that is nested too deeply instead of drawing nonsense', () => {
    const root = new Group();
    let node = root;
    for (let i = 0; i < 40; i++) {
      const child = new Group();
      node.addChild(child);
      node = child;
    }
    expect(() => new QuadList().flatten(root)).toThrow('nested');
  });
});
