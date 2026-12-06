"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

import { PLAYER_PREFS_KEY, parsePlayerPrefs, type PlayerPrefs } from "../model/player-prefs";

/** Shu tab ichidagi yozuv — boshqa o'quvchilar darhol yangilansin (boshqa tablarda — `storage`). */
const LOCAL_EVENT = "mehrigiyo:academy-player-prefs";

const read = (): string | null => {
  try {
    return window.localStorage.getItem(PLAYER_PREFS_KEY);
  } catch {
    return null;
  }
};

const subscribe = (onChange: () => void): (() => void) => {
  const onStorage = (event: StorageEvent) => {
    if (event.key === PLAYER_PREFS_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(LOCAL_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(LOCAL_EVENT, onChange);
  };
};

/**
 * Pleyer tanlovlari `localStorage` da (`useSyncExternalStore`): pleyer va dars sahifasi («kino»
 * rejimi joylashuvni o'zgartiradi) bir qiymatni o'qiydi. Serverda va xususiy rejimda — sukut.
 */
export const usePlayerPrefs = (): [PlayerPrefs, (patch: Partial<PlayerPrefs>) => void] => {
  // xom satr solishtiriladi — har renderda yangi obyekt qaytmasin
  const raw = useSyncExternalStore(subscribe, read, () => null);
  const prefs = useMemo(() => parsePlayerPrefs(raw), [raw]);

  const update = useCallback(
    (patch: Partial<PlayerPrefs>) => {
      try {
        window.localStorage.setItem(PLAYER_PREFS_KEY, JSON.stringify({ ...prefs, ...patch }));
      } catch {
        // xususiy rejim yoki to'lgan xotira — tanlov saqlanmaydi
      }
      window.dispatchEvent(new Event(LOCAL_EVENT));
    },
    [prefs],
  );

  return [prefs, update];
};
