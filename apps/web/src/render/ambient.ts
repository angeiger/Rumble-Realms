/**
 * The ambient life around the field in the picture: one sprite per smoke puff, firefly, flake ...
 * in the texture atlas of the battle, so it costs no extra draw call. The motion itself is in
 * ambientMotion.ts. It lies under all units and never touches the battle.
 */
import { ambientPose, LIFE, type AmbientPicture, type AmbientPose } from './ambientMotion.ts';
import type { ArenaPlate, LifeSpot } from './artManifest.ts';
import type { FieldLayout } from './layout.ts';
import { Sprite, type Group, type QuadTexture } from './quads.ts';
import type { EffectTextures } from './textures.ts';

/** Below this share of particles only the light stays. */
const FEW = 0.5;

interface Item {
  sprite: Sprite;
  spot: LifeSpot;
  /** Number of the place and of the picture there. */
  n: number;
  i: number;
  frames: readonly QuadTexture[];
}

function pictures(tex: EffectTextures, name: AmbientPicture): readonly QuadTexture[] {
  switch (name) {
    case 'smoke':
      return [tex.lifeSmoke];
    case 'pennant':
      return [
        tex.lifePennant0,
        tex.lifePennant1,
        tex.lifePennant2,
        tex.lifePennant3,
        tex.lifePennant4,
        tex.lifePennant5,
      ];
    case 'butterfly':
      return [tex.lifeButterfly];
    case 'bubble':
      return [tex.lifeBubble];
    case 'mist':
      return [tex.lifeMist];
    case 'glow':
      return [tex.lifeGlow];
    case 'twinkle':
      return [tex.lifeTwinkle];
    case 'flake':
      return [tex.lifeFlake];
    case 'aurora':
      return [tex.lifeAurora];
  }
}

export class Ambient {
  /** Reduced motion: lights and pennants stand still, everything else is gone. */
  calm = false;
  private readonly group: Group;
  private readonly tex: EffectTextures;
  private readonly items: Item[] = [];
  private plate: ArenaPlate | null = null;
  private share = 1;
  private readonly pose: AmbientPose = {
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    rotation: 0,
    alpha: 0,
    tint: 0,
    step: 0,
  };

  constructor(group: Group, tex: EffectTextures) {
    this.group = group;
    this.tex = tex;
  }

  /** Without a plate there is no life either: the drawn backdrop has other places. */
  show(plate: ArenaPlate | null): void {
    if (plate === this.plate) return;
    this.plate = plate;
    this.rebuild();
  }

  /** Share of the particles of the economy mode. */
  setShare(share: number): void {
    if (share === this.share) return;
    this.share = share;
    this.rebuild();
  }

  private rebuild(): void {
    for (const item of this.items) item.sprite.destroy();
    this.items.length = 0;
    const spots = this.plate?.life ?? [];
    spots.forEach((spot, n) => {
      const kind = LIFE[spot[0]];
      if (!kind.still && (this.calm || this.share < FEW)) return;
      const frames = pictures(this.tex, kind.picture);
      const count = Math.max(1, Math.round(kind.count * this.share));
      for (let i = 0; i < count; i++) {
        const sprite = new Sprite(frames[0]);
        // The pennant hangs on its pole, all others turn around their middle.
        if (kind.picture === 'pennant') sprite.anchor.set(0.2, 0.96);
        else sprite.anchor.set(0.5);
        sprite.blendMode = kind.light ? 'add' : 'normal';
        this.group.addChild(sprite);
        this.items.push({ sprite, spot, n, i, frames });
      }
    });
  }

  update(layout: FieldLayout, now: number): void {
    const { plate, pose, items } = this;
    if (plate === null) return;
    const time = this.calm ? 0 : now;
    const { left, top, cell } = layout;
    for (let k = 0; k < items.length; k++) {
      const { sprite, spot, n, i, frames } = items[k] as Item;
      ambientPose(pose, spot, n, i, time, plate.cols, plate.rows);
      sprite.visible = pose.alpha > 0.01;
      if (!sprite.visible) continue;
      sprite.texture = frames[pose.step] ?? null;
      sprite.position.set(left + pose.x * cell, top + pose.y * cell);
      sprite.width = pose.w * cell;
      sprite.height = pose.h * cell;
      sprite.rotation = pose.rotation;
      sprite.alpha = pose.alpha;
      sprite.tint = pose.tint;
    }
  }
}
