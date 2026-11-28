import { z } from "zod";

import type { Camelized } from "@/shared/lib/camelize";

/**
 * Mahsulot nazorati — endi faqat Owner (hujjat 142 §2): nazoratni yoqish/o'chirish va mahsulotni
 * filialga berish. `GET owner/structure/products/` — yagona manba: nazoratdami, kim yuritadi,
 * egasizmi. Bitta mahsulot — bitta filial; asosiy filialga ham beriladi (142 dan).
 */

const filialRefSchema = z.object({ id: z.number(), name: z.string() });

/** Ro'yxat qatori (§2.1) — `tracking/on|off/` va `filial/` javoblari ham shu shaklda. */
export const productSchema = z.object({
  id: z.number(),
  name: z.string(),
  sku: z.string().default(""),
  is_active: z.boolean().default(true),
  tracking: z.boolean(),
  tracking_since: z.string().nullable().default(null),
  min_quantity: z.number().default(0),
  filial: filialRefSchema.nullable().default(null),
  grant_id: z.number().nullable().default(null),
  /** Nazoratda, lekin hech bir filialga berilmagan — uni hech bir logist ko'rmaydi. */
  unassigned: z.boolean().default(false),
});
export type Product = Camelized<z.infer<typeof productSchema>>;

/** `GET owner/structure/products/` (§2.1) — sahifalashsiz; nazoratdagilar oldin, keyin nom bo'yicha. */
export const productsSchema = z.object({
  items: z.array(productSchema),
  summary: z.object({
    tracked: z.number(),
    unassigned: z.number(),
    by_filial: z.array(z.object({ filial_id: z.number(), name: z.string(), items: z.number() })),
  }),
  unassigned_item_ids: z.array(z.number()).default([]),
});
export type ProductList = Camelized<z.infer<typeof productsSchema>>;
export type ProductSummary = ProductList["summary"];

/** `POST …/tracking/on/` javobi (§2.2): qator + boshlang'ich qoldiq hujjati (kelmasa `null`). */
export const trackingOnResultSchema = productSchema.extend({
  document: z.object({ id: z.number(), number: z.string() }).nullable().default(null),
});
export type TrackingOnResult = Camelized<z.infer<typeof trackingOnResultSchema>>;

/* ---------- formalar ---------- */

/** Son maydoni satr bo'lib keladi: bo'sh — 0, faqat butun musbat son. */
const quantityField = z.string().trim().regex(/^\d*$/, "quantityInvalid");

/**
 * «Nazoratni yoqish» (§2.2): filial UI da majburiy — aks holda mahsulot egasiz qoladi.
 * Boshlang'ich qoldiq — skladlar ombori bo'yicha (`sklad.location_id`), ixtiyoriy.
 */
export const trackingOnFormSchema = z.object({
  filialId: z.string().min(1, "filialRequired"),
  minQuantity: quantityField,
  note: z.string(),
  opening: z.array(z.object({ locationId: z.number(), quantity: quantityField })),
});
export type TrackingOnFormValues = z.infer<typeof trackingOnFormSchema>;

/** «Nazoratni o'chirish» (§2.3): sabab majburiy. */
export const trackingOffFormSchema = z.object({
  reason: z.string().trim().min(1, "reasonRequired"),
});
export type TrackingOffFormValues = z.infer<typeof trackingOffFormSchema>;

/** `tracking/on/` so'rovi (domen shakli) — api uni sim shakliga o'giradi. */
export type TrackingOnRequest = {
  filialId: number;
  minQuantity: number;
  note: string | null;
  /** Faqat musbat sonlar; bo'sh bo'lsa `opening` yuborilmaydi (server hammasini 0 dan boshlaydi). */
  opening: { locationId: number; quantity: number }[];
};
