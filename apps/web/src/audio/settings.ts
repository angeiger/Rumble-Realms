/** Sound settings of the player (SPEC 10 "Profil / Einstellungen"), saved in the browser. */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { safeStorage } from '../game/safeStorage.ts';

export const AUDIO_STORAGE_KEY = 'rr.audio.v1';

export interface AudioSettings {
  sfxOn: boolean;
  /** 0..1, as the slider shows it (the engine turns it into a gain curve). */
  sfxVolume: number;
  musicOn: boolean;
  musicVolume: number;
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  sfxOn: true,
  sfxVolume: 0.8,
  musicOn: true,
  musicVolume: 0.5,
};

export interface AudioSettingsStore extends AudioSettings {
  setSfxOn: (on: boolean) => void;
  setSfxVolume: (volume: number) => void;
  setMusicOn: (on: boolean) => void;
  setMusicVolume: (volume: number) => void;
}

/** A volume from storage or a slider: a number between 0 and 1, anything else falls back. */
export function clampVolume(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** Reads the saved settings defensively: a damaged entry never breaks the app. */
export function parseAudioSettings(raw: unknown): AudioSettings {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_AUDIO_SETTINGS;
  return {
    sfxOn: flag(o['sfxOn'], d.sfxOn),
    sfxVolume: clampVolume(o['sfxVolume'], d.sfxVolume),
    musicOn: flag(o['musicOn'], d.musicOn),
    musicVolume: clampVolume(o['musicVolume'], d.musicVolume),
  };
}

export const useAudioSettings = create<AudioSettingsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_AUDIO_SETTINGS,
      setSfxOn: (sfxOn) => set({ sfxOn }),
      setSfxVolume: (v) => set({ sfxVolume: clampVolume(v, DEFAULT_AUDIO_SETTINGS.sfxVolume) }),
      setMusicOn: (musicOn) => set({ musicOn }),
      setMusicVolume: (v) =>
        set({ musicVolume: clampVolume(v, DEFAULT_AUDIO_SETTINGS.musicVolume) }),
    }),
    {
      name: AUDIO_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => ({
        sfxOn: s.sfxOn,
        sfxVolume: s.sfxVolume,
        musicOn: s.musicOn,
        musicVolume: s.musicVolume,
      }),
      merge: (persisted, current) => ({ ...current, ...parseAudioSettings(persisted) }),
    },
  ),
);

/** Slider position (0..100) to volume and back. */
export const toPercent = (volume: number): number => Math.round(volume * 100);
export const fromPercent = (percent: number): number => clampVolume(percent / 100, 0);
