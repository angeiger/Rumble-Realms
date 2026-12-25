/**
 * The few things around the figures that are drawn and not rendered (docs/GRAFIK.md): the team
 * ring, the crown of a champion, and the simple figure that stands in until the pictures of a unit
 * are loaded (or if they cannot be). Only Graphics calls, no state.
 */
import type { CardId } from '@rumble-realms/engine';
import type { Graphics } from 'pixi.js';
import { PALETTE as P, type TeamColors } from './palette.ts';

export type Team = 'own' | 'enemy';

/**
 * Drawing area in design units. (0, 0) is the centre of the unit's cell, where the
 * figure stands; the figure extends upwards (negative y).
 */
export const FIGURE_BOX = { left: -50, right: 50, top: -95, bottom: 15 } as const;

/** Outline width in design units. */
const OW = 6;

function teamColors(team: Team): TeamColors {
  return team === 'own' ? P.teamOwn : P.teamEnemy;
}

/** Fills and outlines the path that was just built. */
function done(g: Graphics, color: number, width: number = OW): void {
  g.fill(color).stroke({ color: P.outline, width, join: 'round', cap: 'round' });
}

/** Keys of all figures; the last ones are for units the engine may not know yet. */
export type FigureId =
  | CardId
  | 'pyromancer'
  | 'necromancer'
  | 'beetle'
  | 'golem'
  | 'frost_shaman'
  | 'whelp'
  | 'zombie'
  | 'ghost'
  | 'mini_golem'
  | 'summoned_skeleton';

export const FIGURE_IDS: readonly FigureId[] = [
  'archer',
  'knight',
  'tnt',
  'skeleton',
  'healer',
  'musketeer',
  'bat',
  'assassin',
  'berserker',
  'shroomling',
  'pyromancer',
  'necromancer',
  'beetle',
  'golem',
  'frost_shaman',
  'whelp',
  'zombie',
  'ghost',
  'mini_golem',
  'summoned_skeleton',
];

/** Draws the figure that stands in for a missing one: a plain pawn in the colours of its team. */
export function drawStandIn(g: Graphics, team: Team): void {
  const t = teamColors(team);
  g.poly([-20, -4, 20, -4, 11, -42, -11, -42]);
  done(g, t.main);
  g.roundRect(-24, -12, 48, 12, 6);
  done(g, t.dark);
  g.circle(0, -56, 20);
  done(g, t.light);
  for (const x of [-7, 7]) g.ellipse(x, -55, 3.2, 5).fill(P.outline);
}

/** Draws the team ring with its flag symbol that lies on the ground under a figure. */
export function drawTeamRing(g: Graphics, team: Team, champion = false): void {
  const t = teamColors(team);
  if (champion) {
    // A second, golden ring around the team ring marks the champion (SPEC 4.5).
    g.ellipse(0, 0, 47, 15).stroke({ color: P.outline, width: 9 });
    g.ellipse(0, 0, 47, 15).stroke({ color: P.gold, width: 5 });
  }
  g.ellipse(0, 0, 38, 11).fill({ color: t.main, alpha: 0.3 });
  g.ellipse(0, 0, 38, 11).stroke({ color: P.outline, width: 9 });
  g.ellipse(0, 0, 38, 11).stroke({ color: t.main, width: 4 });
  // Symbol at the front of the ring: pennant (own) or diamond (enemy).
  if (team === 'own') {
    g.poly([-9, 14, 9, 14, 0, -1]);
  } else {
    g.poly([0, -1, 10, 6.5, 0, 14, -10, 6.5]);
  }
  done(g, t.light, 4);
}

/** Small crown that floats over a champion; its base centre is the origin. */
export function drawCrown(g: Graphics): void {
  g.poly([-15, 0, -17, -17, -8, -9, 0, -22, 8, -9, 17, -17, 15, 0]);
  done(g, P.gold, 3);
  g.circle(0, -7, 2.6).fill(0xff5a5a);
}
