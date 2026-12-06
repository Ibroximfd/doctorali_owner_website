import { PLAYBACK_RATES } from "./player-logic";

/**
 * Pleyer tanlovlari qurilmada eslab qolinadi (184 §4): sifat, tezlik, ovoz, subtitr va «kino»
 * rejimi. CRM bilan bir xil kalit — bitta brauzerda ikki panel bir xil sozlamada.
 */
export type PlayerPrefs = {
  /** `"auto"` yoki pog'ona `id` si. */
  quality: string;
  rate: number;
  volume: number;
  muted: boolean;
  captions: boolean;
  theater: boolean;
};

export const PLAYER_PREFS_KEY = "mehrigiyo-academy-player.v1";

export const DEFAULT_PLAYER_PREFS: PlayerPrefs = {
  quality: "auto",
  rate: 1,
  volume: 1,
  muted: false,
  captions: false,
  theater: false,
};

/** Xom satr → tanlovlar; buzuq yoki notanish qiymat — sukutga. */
export const parsePlayerPrefs = (raw: string | null): PlayerPrefs => {
  if (!raw) return DEFAULT_PLAYER_PREFS;
  try {
    const value = JSON.parse(raw) as Partial<Record<keyof PlayerPrefs, unknown>> | null;
    if (typeof value !== "object" || value === null) return DEFAULT_PLAYER_PREFS;
    const rate =
      typeof value.rate === "number" && (PLAYBACK_RATES as readonly number[]).includes(value.rate) ? value.rate : 1;
    const volume = typeof value.volume === "number" ? Math.min(1, Math.max(0, value.volume)) : 1;
    return {
      quality: typeof value.quality === "string" && value.quality ? value.quality : "auto",
      rate,
      volume,
      muted: value.muted === true,
      captions: value.captions === true,
      theater: value.theater === true,
    };
  } catch {
    return DEFAULT_PLAYER_PREFS;
  }
};
