import { z } from "zod";

import { aliases, list, num, optStr, str } from "@/shared/lib/lenient";

/**
 * Bosh kuryerlar qarzi logistikalar bo'yicha (javob 208 F6, egasi 2026-12-07): qarz endi logist
 * Kassasi bilan BIR manbadan, har logistika bilan alohida zanjir. «Moliya» (`chief_debt`,
 * `chiefs[].by_logistics`) va «Umumiy» (`money_chain.by_logistics`) shu shakllardan o'qiydi.
 * Pul satr bo'lib keladi; panel qo'shmaydi va manfiyni 0 ga aylantirmaydi — server soni.
 */
const logisticsRef = z.preprocess((raw) => raw ?? {}, z.object({ id: num, name: str }));

/** Bir logistikadagi qoldiq qarz. `money_chain.by_logistics` aniq shakli hujjatda yo'q — `with_chiefs` ham o'qiladi. */
export const logisticsDebtSchema = aliases(
  { closing_debt: ["with_chiefs", "amount"] },
  z.object({ logistics: logisticsRef, closing_debt: num }),
);

/** `chief_debt.by_logistics[]` — davr bo'yicha to'liq zanjir (logist Kassasidagi ustunlar). */
const logisticsChainSchema = z.object({
  logistics: logisticsRef,
  opening_debt: num,
  due_amount: num,
  due_total: num,
  handed_over: num,
  closing_debt: num,
});

/** `chief_debt` — davr kesimdan (07.12) oldin tugasa `null`: blok chizilmaydi. */
export const chiefDebtSchema = z.preprocess(
  (raw) => (typeof raw === "object" && raw !== null && !Array.isArray(raw) ? raw : null),
  z
    .object({
      date: str,
      multi_logistics_from: optStr,
      closing_debt: num,
      by_logistics: list(logisticsChainSchema),
    })
    .nullable(),
);

export const logisticsDebtList = list(logisticsDebtSchema);
