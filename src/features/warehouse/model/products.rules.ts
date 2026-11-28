import type { Product, TrackingOnFormValues, TrackingOnRequest } from "./products.schema";
import type { Sklad } from "./warehouse.schema";

/* ---------- filtrlar ---------- */

/** Holat filtri: hammasi · nazoratda · nazoratsiz · egasiz (nazoratda, lekin hech kimga berilmagan). */
export const PRODUCT_VIEWS = ["all", "tracked", "untracked", "unassigned"] as const;
export type ProductView = (typeof PRODUCT_VIEWS)[number];

export type ProductFilters = { view: ProductView; filial: number | null; q: string | null };

export const NO_PRODUCT_FILTERS: ProductFilters = { view: "all", filial: null, q: null };

/** Filial tanlovi ma'noli emas: nazoratsiz mahsulot hech kimda emas, egasiz — ta'rifi bo'yicha. */
export const isFilialFilterOff = (view: ProductView): boolean =>
  view === "untracked" || view === "unassigned";

/**
 * Filtr → `GET structure/products/` parametrlari (§2.1). «Egasiz» = `tracked=true&filial=none`
 * (`filial=none` yolg'iz nazoratsizlarni ham qaytaradi).
 */
export const productQuery = (filters: ProductFilters): Record<string, string | undefined> => {
  const tracked =
    filters.view === "tracked" || filters.view === "unassigned"
      ? "true"
      : filters.view === "untracked"
        ? "false"
        : undefined;
  const filial =
    filters.view === "unassigned"
      ? "none"
      : isFilialFilterOff(filters.view) || filters.filial === null
        ? undefined
        : String(filters.filial);
  const q = filters.q?.trim();
  return { tracked, filial, q: q ? q : undefined };
};

export const isProductFiltered = (filters: ProductFilters): boolean =>
  Object.values(productQuery(filters)).some((value) => value !== undefined);

/* ---------- filial almashtirish ---------- */

/** Filial tanlovi o'zgarishi: berish (egasizdan), o'tkazish yoki bo'shatish (`filial_id: null`). */
export type FilialChangeKind = "assign" | "move" | "release";

export const filialChangeKind = (from: number | null, to: number | null): FilialChangeKind | null => {
  if (from === to) return null;
  if (to === null) return "release";
  return from === null ? "assign" : "move";
};

/* ---------- nazoratni yoqish ---------- */

/** Boshlang'ich qoldiq uchun omborlar: faol sklad — bitta ombor (`location_id`, hujjat 48 javobi). */
export type OpeningLocation = { locationId: number; skladName: string };

export const openingLocations = (sklads: readonly Sklad[]): OpeningLocation[] => {
  const seen = new Set<number>();
  return sklads.flatMap((sklad) => {
    const id = sklad.locationId;
    if (!sklad.isActive || id === null || seen.has(id)) return [];
    seen.add(id);
    return [{ locationId: id, skladName: sklad.name }];
  });
};

/** Bo'sh maydon — 0 (forma sxemasi faqat raqamlarni o'tkazadi). */
const toQuantity = (value: string): number => (value.trim() === "" ? 0 : Number(value));

/** Forma → so'rov: nol qatorlar tashlanadi, bo'sh izoh — `null`. */
export const toTrackingOnRequest = (values: TrackingOnFormValues): TrackingOnRequest => ({
  filialId: Number(values.filialId),
  minQuantity: toQuantity(values.minQuantity),
  note: values.note.trim() === "" ? null : values.note.trim(),
  opening: values.opening
    .map((row) => ({ locationId: row.locationId, quantity: toQuantity(row.quantity) }))
    .filter((row) => row.quantity > 0),
});

/* ---------- xatolar (hujjat 142 §2.2–§2.4) ---------- */

/**
 * Toast bilan aytiladigan kodlar — maydonga bog'lanmaydi. Holat to'qnashuvlari (`tracking_on`,
 * `tracking_off`, `product_not_found` …) ro'yxat eskirganini bildiradi — mutatsiya baribir yangilaydi.
 */
const TOAST_CODES = [
  "tracking_on",
  "tracking_off",
  "item_inactive",
  "product_not_found",
  "filial_not_found",
  "tracking_required_for_grant",
  "section_forbidden",
  "owner_only",
] as const;
export type ProductToastCode = (typeof TOAST_CODES)[number];

export const productToastCode = (code: string | undefined): ProductToastCode | null =>
  TOAST_CODES.find((known) => known === code) ?? null;

/** Forma maydonlari (ikki formaning birlashmasi) — server `fields` kalitlari shularga tushadi. */
export type ProductFormField = "filialId" | "minQuantity" | "opening" | "note" | "reason";

const FIELD_OF: Readonly<Record<string, ProductFormField>> = {
  filial_id: "filialId",
  min_quantity: "minQuantity",
  opening: "opening",
  note: "note",
  reason: "reason",
};

/** `fields` qiymatidagi birinchi matn: `"…"`, `["…"]` yoki ichki (`opening[0].quantity`). */
export const firstText = (value: unknown): string | null => {
  if (typeof value === "string") return value.trim() === "" ? null : value;
  const nested: unknown[] = Array.isArray(value)
    ? value
    : typeof value === "object" && value !== null
      ? Object.values(value)
      : [];
  for (const item of nested) {
    const text = firstText(item);
    if (text !== null) return text;
  }
  return null;
};

/** `validation_error` `fields` → forma maydonlari (matn — serverniki). Notanish kalitlar tashlanadi. */
export const fieldErrors = (
  fields: Readonly<Record<string, unknown>>,
): Partial<Record<ProductFormField, string>> =>
  Object.fromEntries(
    Object.entries(fields).flatMap(([key, value]) => {
      const field = FIELD_OF[key];
      const text = firstText(value);
      return field && text ? [[field, text]] : [];
    }),
  );

/**
 * `409 grant_conflict` (§2.2): mahsulot boshqa filialda. `fields.filial_id` — o'sha filial id si
 * yoki DRF matni; id bo'lsa — nomi bilan aytamiz.
 */
export const conflictHolder = (fields: Readonly<Record<string, unknown>>): number | null => {
  const value = fields.filial_id;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

/** Qator holati — belgilar shu bitta qoidadan. */
export const productState = (product: Pick<Product, "tracking" | "unassigned" | "filial">) =>
  !product.tracking ? "untracked" : product.unassigned || product.filial === null ? "unassigned" : "assigned";
