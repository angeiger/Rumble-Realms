import { describe, expect, it } from 'vitest';
import { glyphBox, layoutNumber, type NumberFont } from './numberFont.ts';

const font: NumberFont = {
  advance: { '+': 12, '1': 10, '7': 20 },
  kerning: { '17': -2 },
  ascent: 30,
  descent: 10,
};

describe('layoutNumber', () => {
  it('centres the characters and applies the kerning', () => {
    const x: number[] = [];
    expect(layoutNumber(font, '+17', x)).toBe(40);
    expect(x).toEqual([-20, -8, 0]);
  });

  it('writes only as many places as there are characters', () => {
    const x = [9, 9, 9];
    layoutNumber(font, '7', x);
    expect(x).toEqual([-10, 9, 9]);
  });
});

describe('glyphBox', () => {
  it('lies around the middle of the line with room for the outline', () => {
    const box = glyphBox(font, '1');
    expect(box.x).toBeLessThan(0);
    expect(box.x + box.width).toBeGreaterThan(10);
    expect(box.y).toBeLessThan(-20);
    expect(box.y + box.height).toBeGreaterThan(20);
    expect(box.height).toBeGreaterThan(40);
  });
});
