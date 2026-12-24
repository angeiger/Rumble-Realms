/**
 * The digits of the floating numbers (SPEC 11): drawn once into the texture atlas and put
 * together from sprites, so that a new number costs nothing. All sizes are in font pixels of a
 * 36 px font.
 */
import { PALETTE } from './palette.ts';

export const NUMBER_FONT = 'Lilita One';
export const NUMBER_CHARS = '0123456789+';

const SIZE = 36;
const STROKE = 7;
/** Free space around a glyph for its outline. */
const PAD = 6;

export interface NumberFont {
  /** Distance to the next character. */
  advance: Readonly<Record<string, number>>;
  /** Correction of the distance for a pair of characters, by the two characters. */
  kerning: Readonly<Record<string, number>>;
  /** Height of the letters above and below the base line. */
  ascent: number;
  descent: number;
}

export interface GlyphBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

function context(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d');
  if (c === null) throw new Error('2D canvas is not available');
  return c;
}

/** Measures the font (which should be loaded by now, else a system font is used). */
export function measureNumberFont(): NumberFont {
  const c = context(1, 1);
  // Measured large for exact values.
  const k = 10;
  c.font = `${SIZE * k}px "${NUMBER_FONT}"`;
  const width = (s: string): number => c.measureText(s).width / k;
  const advance: Record<string, number> = {};
  const kerning: Record<string, number> = {};
  for (const a of NUMBER_CHARS) advance[a] = width(a);
  for (const a of NUMBER_CHARS) {
    for (const b of NUMBER_CHARS) {
      const d = width(a + b) - (advance[a] as number) - (advance[b] as number);
      if (Math.abs(d) > 1e-3) kerning[a + b] = d;
    }
  }
  // Tall letters with accents and descenders, so that the line is as high as text needs it.
  const m = c.measureText('|ÉqÅM');
  return {
    advance,
    kerning,
    ascent: m.actualBoundingBoxAscent / k,
    descent: m.actualBoundingBoxDescent / k,
  };
}

/** Area of a glyph relative to its place: left edge of the character, middle of the line. */
export function glyphBox(font: NumberFont, char: string): GlyphBox {
  const height = font.ascent + font.descent + 2 * PAD;
  return {
    x: -PAD,
    y: -height / 2,
    width: (font.advance[char] ?? 0) + 2 * PAD,
    height,
  };
}

/** Draws a white glyph with its dark outline, `scale` pixels per font pixel. */
export function drawGlyph(font: NumberFont, char: string, scale: number): HTMLCanvasElement {
  const box = glyphBox(font, char);
  const c = context(Math.ceil(box.width * scale), Math.ceil(box.height * scale));
  c.scale(scale, scale);
  c.font = `${SIZE}px "${NUMBER_FONT}"`;
  c.lineWidth = STROKE;
  c.lineJoin = 'round';
  c.strokeStyle = `#${PALETTE.outline.toString(16).padStart(6, '0')}`;
  c.fillStyle = '#ffffff';
  c.strokeText(char, PAD, PAD + font.ascent);
  c.fillText(char, PAD, PAD + font.ascent);
  return c.canvas;
}

/**
 * Horizontal places of the characters of `text`, centred around 0. Writes into `out` (which must
 * be long enough) and returns the width.
 */
export function layoutNumber(font: NumberFont, text: string, out: number[]): number {
  let x = 0;
  for (let i = 0; i < text.length; i++) {
    if (i > 0) x += font.kerning[text.charAt(i - 1) + text.charAt(i)] ?? 0;
    out[i] = x;
    x += font.advance[text.charAt(i)] ?? 0;
  }
  for (let i = 0; i < text.length; i++) out[i] = (out[i] as number) - x / 2;
  return x;
}
