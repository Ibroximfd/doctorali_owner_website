"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * CSS media so'rovi hozir mos keladimi (`"(min-width: 80rem)"`). Serverda va gidratsiyada
 * har doim `false` — brauzerdagi haqiqiy qiymat undan keyin keladi, shuning uchun joylashuvni
 * bunga emas, CSS ga (`xl:` …) tayantiring; bu faqat xatti-harakat uchun (maslahat, tezkor tugma).
 */
export const useMediaQuery = (query: string): boolean => {
  const subscribe = useCallback(
    (onChange: () => void): (() => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    [query],
  );

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
};
