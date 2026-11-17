import { beforeEach, describe, expect, it } from 'vitest';
import { BOT_PROFILES } from '@rumble-realms/engine';
import {
  BOT_LEVEL_IDS,
  BOT_STORAGE_KEY,
  DEFAULT_BOT_LEVEL,
  isBotLevel,
  useBotStore,
} from './botStore.ts';
import de from '../i18n/de.json';
import en from '../i18n/en.json';

describe('bot store', () => {
  beforeEach(() => useBotStore.setState({ level: DEFAULT_BOT_LEVEL }));

  it('defaults to easy and accepts only levels of the engine', () => {
    expect(DEFAULT_BOT_LEVEL).toBe('easy');
    useBotStore.getState().setLevel('hard');
    expect(useBotStore.getState().level).toBe('hard');
    useBotStore.getState().setLevel('expert' as never);
    expect(useBotStore.getState().level).toBe('hard');
    expect(isBotLevel('medium')).toBe(true);
    expect(isBotLevel('x')).toBe(false);
    expect(BOT_STORAGE_KEY).toContain('rr.');
  });

  it('every selectable level has bot profiles', () => {
    for (const level of BOT_LEVEL_IDS) {
      expect(BOT_PROFILES.some((p) => p.level === level)).toBe(true);
    }
  });

  it('every level has texts in both languages', () => {
    for (const level of BOT_LEVEL_IDS) {
      expect(de).toHaveProperty([`botLevel.${level}`]);
      expect(en).toHaveProperty([`botLevel.${level}`]);
    }
  });
});
