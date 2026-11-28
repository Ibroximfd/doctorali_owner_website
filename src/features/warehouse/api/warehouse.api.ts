import { parseJson } from "@/shared/lib/envelope";
import { apiGet, apiSend, skladGet, type QueryParams } from "@/shared/lib/http";

import {
  productSchema,
  productsSchema,
  trackingOnResultSchema,
  type Product,
  type ProductList,
  type TrackingOnRequest,
  type TrackingOnResult,
} from "../model/products.schema";
import {
  documentSchema,
  itemsSchema,
  ledgerSchema,
  ledgerSummarySchema,
  overviewSchema,
  skladSchema,
  skladsSchema,
  ACTOR_NAME_MIN,
  actorKindParam,
  stockSchema,
  type Ledger,
  type SkladDocument,
} from "../model/warehouse.schema";

/** Sklad API — logist saytidagi bilan bir xil (`/api/sklad/*`, v2 §2.10); Owner faqat o'qiydi. */

export const loadSklads = async () => parseJson(skladsSchema, await skladGet("sklads/"));
/** Bitta sklad (§S-3.2) — `404 not_found` bo'lsa detal «topilmadi». */
export const loadSklad = async (id: number) => parseJson(skladSchema, await skladGet(`sklads/${id}/`));
export const loadItems = async () => parseJson(itemsSchema, await skladGet("items/", { pagination: false }));
/** Qoldiq to'liq kerak (xarita, yig'indi): `pagination=false` butun ro'yxatni massiv qaytaradi (B-23). */
export const loadStock = async () => parseJson(stockSchema, await skladGet("stock/", { pagination: false }));
export const loadOverview = async () => parseJson(overviewSchema, await skladGet("overview/"));

export type Range = { dateFrom: string; dateTo: string };

export const loadLedgerSummary = async (range: Range) =>
  parseJson(
    ledgerSummarySchema,
    await skladGet("ledger/summary/", { date_from: range.dateFrom, date_to: range.dateTo }),
  );

export type LedgerFilters = {
  from: string | null;
  to: string | null;
  region: string | null;
  /** Sklad (B-8b `?sklad=`) — uning viloyatlaridagi harakatlar. */
  sklad: number | null;
  item: number | null;
  /** Kim (B-23 `?actor_kind=`): `logist | courier | system`, vergul bilan bir nechtasi. */
  actor: string | null;
  type: string | null;
  /** Erkin matn (§S-8.1 `q`): izoh, hujjat/zakaz raqami, mahsulot nomi, odam ismi. */
  q: string | null;
  /** Kim yozgani — ism bo'yicha (`actor_name`, kamida 3 belgi). */
  actorName: string | null;
  /** Zakaz raqami (to'liq) yoki id (`order`). */
  order: string | null;
  page: number;
};

const longEnough = (value: string | null, min: number) =>
  value !== null && value.trim().length >= min ? value.trim() : undefined;

export const LEDGER_PAGE_SIZE = 20;

export const loadLedger = async (filters: LedgerFilters): Promise<Ledger> =>
  parseJson(
    ledgerSchema,
    await skladGet("ledger/", {
      date_from: filters.from ?? undefined,
      date_to: filters.to ?? undefined,
      region: filters.region ?? undefined,
      sklad: filters.sklad ?? undefined,
      item: filters.item ?? undefined,
      actor_kind: actorKindParam(filters.actor) ?? undefined,
      movement_type: filters.type ?? undefined,
      q: longEnough(filters.q, 1),
      actor_name: longEnough(filters.actorName, ACTOR_NAME_MIN),
      order: longEnough(filters.order, 1),
      page: filters.page,
      page_size: LEDGER_PAGE_SIZE,
    }),
  );

export const loadDocument = async (id: number): Promise<SkladDocument> =>
  parseJson(documentSchema, await skladGet(`documents/${id}/`));

/* ---------- mahsulot nazorati (owner, hujjat 142 §2) ---------- */

/** Ro'yxat (§2.1): `tracked`, `filial` (`id` | `none`), `q` — nom, `M-<id>` yoki shtrix-kod. */
export const loadProducts = async (query: QueryParams): Promise<ProductList> =>
  parseJson(productsSchema, await apiGet("structure/products/", query));

/** Nazoratni yoqish va filialga berish — bitta tranzaksiya (§2.2). `opening` bo'sh — yuborilmaydi. */
export const turnTrackingOn = async ({
  productId,
  request,
}: {
  productId: number;
  request: TrackingOnRequest;
}): Promise<TrackingOnResult> =>
  parseJson(
    trackingOnResultSchema,
    await apiSend("post", `structure/products/${productId}/tracking/on/`, {
      filial_id: request.filialId,
      min_quantity: request.minQuantity,
      ...(request.opening.length > 0
        ? { opening: request.opening.map((row) => ({ location_id: row.locationId, quantity: row.quantity })) }
        : {}),
      ...(request.note === null ? {} : { note: request.note }),
    }),
  );

/** Nazoratni o'chirish (§2.3) — sabab majburiy; qoldiq va daftar saqlanadi, dopusk bekor bo'ladi. */
export const turnTrackingOff = async ({ productId, reason }: { productId: number; reason: string }) =>
  parseJson(
    productSchema,
    await apiSend("post", `structure/products/${productId}/tracking/off/`, { reason: reason.trim() }),
  );

/** Filialga berish, o'tkazish yoki bo'shatish (`null`, §2.4) — mol qimirlamaydi, faqat kim yuritishi. */
export const changeProductFilial = async ({
  productId,
  filialId,
}: {
  productId: number;
  filialId: number | null;
}): Promise<Product> =>
  parseJson(
    productSchema,
    await apiSend("put", `structure/products/${productId}/filial/`, { filial_id: filialId }),
  );
