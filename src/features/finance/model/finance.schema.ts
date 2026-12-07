import { z } from "zod";

import type { Camelized } from "@/shared/lib/camelize";
import {
  aliases,
  balance,
  flattenRef,
  list,
  num,
  optNum,
  str,
  toNumber,
  withDefaults,
  withFilialCode,
} from "@/shared/lib/lenient";
import { chiefDebtSchema, logisticsDebtList } from "@/shared/lib/logistics-debt";

/**
 * «Moliya» — `GET /api/owner/finance/v2/` (B-12, B-18 / N-7). Jonli javob (2026-10-31): `totals`
 * (`with_couriers`, `with_chiefs`, `handed_over`), `by_filial[{filial:{id,name}, …}]`,
 * `chiefs[{seat_id, full_name, by_filial}]`, `handovers[{chief, filial, status, …}]`,
 * `regions[{region, otkaz, revenue}]`, `address_rate` (bir manzil narxi). `with_chiefs` — qoldiq
 * (butun tarix bo'yicha qabul − topshirilgan), manfiy bo'lmaydi. Manzil soni va haq — faqat
 * `chiefs[].by_filial[]` da (filial va jami shulardan yig'iladi). Haq «to'landi» tizimda
 * kuzatilmaydi (`fee_paid: null`, `fee_paid_tracked: false`). `?source=` pul zanjiriga
 * qo'llanmaydi (backend qoidasi).
 *
 * Kassa zanjiri (197 B4; eski `handed_over` ma'nosi o'zgarmadi): `kassa_handed_over` — bosh kuryer
 * logist Kassasiga topshirgan pul (logist «Oldim»), filial va jami darajasida; bosh kuryer
 * darajasida yana `sheet_cash_accepted` — sotuv jadvalida kuryerlardan qabul qilingan pul. Eski
 * backend bermaydi — `null` (0 EMAS), ekran o'sha raqamni chizmaydi.
 */
const MONEY_ALIASES = {
  at_couriers: ["with_couriers"],
  at_chiefs: ["with_chiefs"],
  handed: ["handed_over", "handed_to_filials"],
} as const;

const moneySplit = { at_couriers: balance, at_chiefs: balance, handed: balance };

/**
 * Viloyat narxi (TZ 32 §R): narxi belgilanmagan viloyatdagi haq `null` + `missing_rate: true`; agregat
 * qatorda `missing_rate` — haq faqat narxi bor viloyatlar yig'indisi, ya'ni TO'LIQ EMAS.
 */
const missingRate = { missing_rate: z.boolean().default(false) };

const totalsSchema = aliases(
  MONEY_ALIASES,
  z.object({
    revenue: num,
    ...moneySplit,
    addresses: num,
    chief_fee: num,
    chief_fee_paid: optNum,
    kassa_handed_over: optNum,
    ...missingRate,
  }),
);

const filialSchema = flattenRef(
  "filial",
  withFilialCode(
    aliases(
      { ...MONEY_ALIASES, id: ["filial_id"], name: ["filial_name"], orders_delivered: ["delivered"] },
      z.object({
        id: num,
        code: str,
        name: str,
        is_main: z.boolean().default(false),
        orders_delivered: num,
        revenue: num,
        ...moneySplit,
        addresses: num,
        chief_fee: num,
        /** To'langan haq — jonli javobda yo'q (`null` → «—»). */
        chief_fee_paid: optNum,
        kassa_handed_over: optNum,
        ...missingRate,
      }),
    ),
  ),
);

const chiefFilialSchema = flattenRef(
  "filial",
  withFilialCode(
    aliases(
      {
        fee: ["chief_fee"],
        fee_paid: ["chief_fee_paid"],
        collected: ["cash_accepted", "revenue"],
        handed: ["handed_over"],
        pending: ["outstanding"],
      },
      z.object({
        filial_id: num,
        filial_code: str,
        addresses: num,
        /** Narxsiz viloyat bo'lsa `null` (TZ 32 §R, `0` EMAS) — ekranda «—». */
        fee: optNum,
        ...missingRate,
        /** Narxi belgilanmagan viloyat kodlari — haq shular hisobiga to'liq emas. */
        missing_rates: list(z.string()),
        /** To'langan haq — jonli javobda yo'q. */
        fee_paid: optNum,
        /** Bosh kuryer kuryerlardan qabul qilgan pul (`cash_accepted`). */
        collected: num,
        handed: num,
        /** Hali filialga yetmagan pul (kuryerda + bosh kuryerda). */
        pending: num,
      }),
    ),
    "filial_code",
    "filial_name",
  ),
);

/** Jonli javobda bosh kuryer `seat_id` bilan keladi — u kalit sifatida `sklad_id` o'rnida. */
const chiefSchema = aliases(
  { sklad_id: ["seat_id"], chief_name: ["full_name"] },
  z.object({
    sklad_id: num,
    sklad_name: str,
    chief_name: str,
    regions: list(z.string()),
    by_filial: list(chiefFilialSchema),
    /** Bosh kuryer darajasida — filialga bo'linmaydi (197 B4). */
    sheet_cash_accepted: optNum,
    kassa_handed_over: optNum,
    /** Qoldiq qarz — logist Kassasi bilan bir manbadan (javob 208 F6); eski backend — `null`. */
    outstanding: optNum,
    /** O'sha qarz logistikalar bo'yicha; server bermasa — bo'sh. */
    by_logistics: logisticsDebtList,
  }),
);

/** Topshiriq holati (B-18): kutilmoqda · tasdiqlandi · bahsli. */
export const HANDOVER_STATUSES = ["pending", "confirmed", "disputed"] as const;
export type HandoverStatus = (typeof HANDOVER_STATUSES)[number];

/**
 * Topshiriq — pul hodisasi: manzil soni unda yo'q (B-18, taxmin yozilmaydi). Notanish holat
 * «kutilmoqda» deb o'qiladi — tasdiqlanmagan pul tasdiqlangan bo'lib ko'rinmasin.
 */
const handoverSchema = flattenRef(
  "chief",
  flattenRef(
    "filial",
    withFilialCode(
      withDefaults(
        (raw) => ({ sklad_id: raw.chief_seat_id, chief_name: raw.chief_full_name }),
        z.object({
          id: num,
          date: str,
          sklad_id: num,
          chief_name: str,
          filial_id: num,
          filial_code: str,
          amount: num,
          status: z.enum(HANDOVER_STATUSES).catch("pending"),
        }),
      ),
      "filial_code",
      "filial_name",
    ),
  ),
);

const regionSchema = aliases(
  { code: ["region"], money: ["revenue"], cancelled: ["otkaz"] },
  z.object({ code: str, sold: num, delivered: num, cancelled: num, money: num }),
);

/**
 * Jonli javobda filial va jami darajasida manzil soni va haq yo'q — ular `chiefs[].by_filial[]`
 * (bosh kuryer × filial) dan yig'iladi. Manzil narxi esa faqat backenddan (`address_rate`).
 */
const deriveFromChiefs = (raw: unknown): unknown => {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return raw;
  const body = raw as Record<string, unknown>;
  const cells = (Array.isArray(body.chiefs) ? body.chiefs : []).flatMap((chief: unknown) => {
    const rows =
      typeof chief === "object" && chief !== null ? (chief as { by_filial?: unknown }).by_filial : [];
    return Array.isArray(rows) ? (rows as unknown[]) : [];
  });
  if (cells.length === 0) return raw;
  const cellFilial = (cell: unknown): number | null => {
    if (typeof cell !== "object" || cell === null) return null;
    const row = cell as { filial?: unknown; filial_id?: unknown };
    const ref =
      typeof row.filial === "object" && row.filial !== null
        ? (row.filial as { id?: unknown }).id
        : row.filial_id;
    return toNumber(ref);
  };
  const sum = (key: "addresses" | "fee", filialId?: number) =>
    cells.reduce<number>((total, cell) => {
      if (filialId !== undefined && cellFilial(cell) !== filialId) return total;
      return total + (toNumber((cell as Record<string, unknown>)[key]) ?? 0);
    }, 0);
  /** Biror katakda narx yo'q (`missing_rate` yoki `fee: null`) — yig'indi to'liq emas. */
  const missing = (filialId?: number) =>
    cells.some((cell) => {
      if (filialId !== undefined && cellFilial(cell) !== filialId) return false;
      const row = cell as Record<string, unknown>;
      return row.missing_rate === true || (row.fee === null && "fee" in row);
    });
  const filialRows = Array.isArray(body.by_filial ?? body.filials)
    ? ((body.by_filial ?? body.filials) as unknown[])
    : [];
  const totals = (typeof body.totals === "object" && body.totals !== null ? body.totals : {}) as Record<
    string,
    unknown
  >;
  return {
    ...body,
    totals: { addresses: sum("addresses"), chief_fee: sum("fee"), missing_rate: missing(), ...totals },
    [body.by_filial ? "by_filial" : "filials"]: filialRows.map((row) => {
      const id = cellFilial({
        filial: (row as { filial?: unknown }).filial,
        filial_id: (row as { id?: unknown }).id,
      });
      return id === null
        ? row
        : {
            addresses: sum("addresses", id),
            chief_fee: sum("fee", id),
            missing_rate: missing(id),
            ...(row as object),
          };
    }),
  };
};

/**
 * `address_rates` (TZ 32 §R): `{viloyat_kodi: "narx" | null}` — joriy viloyat narxlari. Kalitlari
 * viloyat KODI, shuning uchun lug'at qatorlar ro'yxatiga aylantiriladi (`camelize` kodni buzmasin).
 * Kelmasa (eski backend) — `null`, ekran eski bitta narxni (`address_rate`) ko'rsatadi.
 */
const addressRatesSchema = z.preprocess(
  (raw) =>
    typeof raw === "object" && raw !== null && !Array.isArray(raw)
      ? Object.entries(raw).map(([region, rate]) => ({ region, rate }))
      : null,
  z.array(z.object({ region: z.string(), rate: optNum })).nullable(),
);

export const financeSchema = z.preprocess(
  deriveFromChiefs,
  aliases(
    { filials: ["by_filial"] },
    z.object({
      /** Eski bitta manzil narxi (B-18) — haqni bermaydi, faqat `address_rates` kelmasa ko'rsatiladi. */
      address_rate: optNum,
      address_rates: addressRatesSchema,
      /**
       * Haq «to'landi» deb yopiladimi (B-18). `false` — to'langani tizimda yo'q: ekranda
       * «to'landi / qarz» o'rniga halol izoh. Maydon kelmasa ham `false` (taxmin qilinmaydi).
       */
      fee_paid_tracked: z.boolean().default(false),
      totals: z.preprocess((raw) => raw ?? {}, totalsSchema),
      /** Bosh kuryerlar qarzi logistikalar bo'yicha (javob 208 F6); kesimdan oldingi davr — `null`. */
      chief_debt: chiefDebtSchema,
      filials: list(filialSchema),
      chiefs: list(chiefSchema),
      handovers: list(handoverSchema),
      regions: list(regionSchema),
    }),
  ),
);

export type Finance = Camelized<z.infer<typeof financeSchema>>;
export type FinanceFilial = Finance["filials"][number];
export type ChiefAccount = Finance["chiefs"][number];
export type Handover = Finance["handovers"][number];
export type ChiefDebt = NonNullable<Finance["chiefDebt"]>;
export type RegionMoney = Finance["regions"][number];
