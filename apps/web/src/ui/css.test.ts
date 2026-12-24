/** Layout rules that no render test can see: checked in the style sheets themselves. */
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (name: string): string => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');
const battleCss = read('battle.css');
const titleCss = read('title.css');

/** The body of the first rule whose selector is exactly `selector`. */
function rule(sheet: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(sheet);
  if (m === null) throw new Error(`no rule ${selector}`);
  return m[1] as string;
}

describe('style sheets', () => {
  const battle = battleCss;

  it('result screen: scrolls when it is too tall, centred while it fits', () => {
    expect(rule(battle, '.modal--result')).toMatch(/overflow-y:\s*auto/);
    expect(rule(battle, '.modal--result')).toMatch(/align-items:\s*flex-start/);
    expect(rule(battle, '.result')).toMatch(/margin-block:\s*auto/);
    expect(battle).toMatch(/@media \(max-height: 720px\)[\s\S]*\.result \{/);
  });

  it('the "plays" hint is not cut to a flash by reduced motion', () => {
    expect(battle).toMatch(
      /prefers-reduced-motion: reduce\)\s*\{\s*\.pick-hint\s*\{[^}]*animation-duration:\s*3\.6s\s*!important/,
    );
    // The animation that stays must not end invisible at its first frame.
    expect(battle).toMatch(/@keyframes hint-still\s*\{\s*0%,\s*85%\s*\{\s*opacity:\s*1/);
  });

  it('active upgrades: 44 px touch target around a 22 px strip, scrolling inside', () => {
    expect(rule(battle, '.upg-strip')).toMatch(/height:\s*44px/);
    expect(rule(battle, '.upg-strip')).not.toMatch(/overflow/);
    expect(rule(battle, '.upg-strip__bar')).toMatch(/height:\s*22px/);
    expect(rule(battle, '.upg-strip__bar')).toMatch(/overflow-x:\s*auto/);
  });

  it('upgrade list: the close button sticks inside the scrolling dialog', () => {
    expect(rule(battle, '.upg-list .dialog__close')).toMatch(/position:\s*sticky/);
    expect(rule(battle, '.upg-list')).toMatch(/overflow-x:\s*hidden/);
  });

  it('title screen: the drawn backdrop sits under a scrim, the gradient stays as a fallback', () => {
    const title = titleCss;
    expect(title).toMatch(
      /\.title-screen\.title-screen--art\[data-arena\]\s*\{[^}]*var\(--title-art\)/,
    );
    expect(title).toMatch(/\.title-screen\[data-arena='1'\]/);
  });
});
