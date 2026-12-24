/** All colours of the renderer as 0xRRGGBB numbers (SPEC 11). Keep them in sync with styles.css. */
export const PALETTE = {
  outline: 0x14172e,

  /** Team colours: [main, dark, light]. */
  teamOwn: { main: 0x3b78f0, dark: 0x1d3f9c, light: 0x8fb8ff },
  teamEnemy: { main: 0xff6a2b, dark: 0xb23a0c, light: 0xffb27a },

  gold: 0xffc83a,
  stoneLight: 0xc2bcad,
  zombie: 0x8dbf63,
} as const;

export type TeamColors = { main: number; dark: number; light: number };
