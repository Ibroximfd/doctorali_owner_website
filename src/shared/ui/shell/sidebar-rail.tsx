"use client";

import { Tooltip } from "radix-ui";
import type { ReactNode } from "react";

/*
 * Rels — yon panelning ikonlar ustuni: foydalanuvchi yig'ganda (`isCollapsed`) yoki ekran
 * 1280px dan tor bo'lganda (`max-xl`). Joylashuv quyidagi ikki klass bilan CSS da hal
 * bo'ladi — server chizgan HTML har kenglikda darhol to'g'ri, gidratsiyani kutmaydi.
 */

/** Relsda butunlay yashirin (nomi boshqa joydan keladigan yoki bezak element). */
export const hiddenInRail = (isCollapsed: boolean): string => (isCollapsed ? "hidden" : "max-xl:hidden");

/** Relsda ko'zdan yashirin, lekin ekran o'quvchisi uchun qoladi (havola yoki tugma nomi). */
export const srOnlyInRail = (isCollapsed: boolean): string => (isCollapsed ? "sr-only" : "max-xl:sr-only");

/** Relsda menyu bandidagi son ikonning burchagiga chiqadi (yorliq yashirin bo'lganda ham ko'rinsin). */
export const cornerInRail = (isCollapsed: boolean): string =>
  isCollapsed
    ? "absolute top-0.5 right-0.5 h-4 min-w-4 px-1"
    : "max-xl:absolute max-xl:top-0.5 max-xl:right-0.5 max-xl:h-4 max-xl:min-w-4 max-xl:px-1";

/** Relsdan yon tomonga ochiladigan maslahat va oyna panel chegarasidan tashqarida tursin (px). */
export const RAIL_FLYOUT_OFFSET = 16;

type RailTipProps = {
  label: string;
  /** Ekranda hozir rels turibdi — to'liq holatda yorliq o'zi ko'rinadi, maslahat kerak emas. */
  isEnabled: boolean;
  children: ReactNode;
};

/**
 * Relsda yorliq o'rnini bosadi: hover yoki fokusda bo'lim nomi o'ng tomonda chiqadi.
 * `Root` va `Trigger` doim chiziladi — holat almashganda havola qayta o'rnatilmaydi
 * (klaviatura fokusi joyida qoladi); o'chiq holatda faqat mazmun chizilmaydi.
 */
export const RailTip = ({ label, isEnabled, children }: RailTipProps) => (
  <Tooltip.Root>
    <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
    {isEnabled ? (
      <Tooltip.Portal>
        <Tooltip.Content
          side="right"
          sideOffset={RAIL_FLYOUT_OFFSET}
          className="bg-ink text-bg shadow-pop data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in z-50 rounded-md px-2.5 py-1.5 text-sm font-semibold"
        >
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    ) : null}
  </Tooltip.Root>
);
